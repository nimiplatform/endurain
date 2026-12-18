import type {
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
  NimiLocalAppTextTurnInput,
} from '@nimiplatform/sdk/app';
import {
  computeGearUsage,
  computeTrainingLoadSummary,
  computeWeeklySeries,
  createId,
  displayToKm,
  estimateCalories,
  estimateHrZonesFromAvgHr,
  formatDistance,
  formatDuration,
  formatPaceOrSpeed,
  generateElevationProfile,
  getTodayIso,
  isValidIsoDate,
  roundTo,
  SPORT_LIST,
  SPORT_META,
} from '../endurain/metrics';
import { mapRawSportLabel } from '../endurain/gpxParser';
import type {
  ActivityRecord,
  DistanceUnit,
  GearItem,
  SportType,
} from '../endurain/types';
import {
  guardNimiRuntime,
  isNimiConnectionRequiredResult,
  registerActiveNimiOperation,
  type NimiRequireRuntimeBlockedResult,
} from './runtime';

export const COACH_SLOT_ID = 'coach';

const VALID_SPORTS = new Set<string>(SPORT_LIST);

export type EndurancePlanGoal =
  | 'Base Building'
  | '5K Speed'
  | '10K PR'
  | 'Half Marathon'
  | 'Cycling Endurance'
  | 'Multisport / Triathlon'
  | 'Recovery / Deload Week';

export interface CoachingInsightsReport {
  readonly riskLevel: 'safe' | 'caution' | 'high-risk';
  readonly headline: string;
  readonly rampSummary: string;
  readonly paceAndHrTrend: string;
  readonly keyInsights: readonly string[];
  readonly recoveryTips: readonly string[];
}

export interface PlannedWorkoutSession {
  readonly day: string;
  readonly title: string;
  readonly sport: SportType;
  readonly targetDistanceKm: number;
  readonly durationMin: number;
  readonly targetHrZone: string;
  readonly cue: string;
}

export interface NextWeekTrainingPlan {
  readonly title: string;
  readonly focusSummary: string;
  readonly weeklyTargetKm: number;
  readonly sessions: readonly PlannedWorkoutSession[];
}

export interface ParsedQuickLogDraft {
  readonly title: string;
  readonly sport: SportType;
  readonly date: string;
  readonly startTime: string;
  readonly location: string;
  readonly distanceKm: number;
  readonly durationSec: number;
  readonly elevationGainM: number;
  readonly avgHr: number;
  readonly maxHr: number;
  readonly calories: number;
  readonly gearId?: string;
  readonly notes: string;
}

export type InsightsOutcome =
  | { readonly status: 'completed'; readonly report: CoachingInsightsReport; readonly rawText: string }
  | { readonly status: 'cancelled'; readonly partialText: string }
  | { readonly status: 'connection-required'; readonly blocked: NimiRequireRuntimeBlockedResult }
  | { readonly status: 'failed'; readonly message: string; readonly partialText: string };

export type PlanOutcome =
  | { readonly status: 'completed'; readonly plan: NextWeekTrainingPlan; readonly rawText: string }
  | { readonly status: 'cancelled'; readonly partialText: string }
  | { readonly status: 'connection-required'; readonly blocked: NimiRequireRuntimeBlockedResult }
  | { readonly status: 'failed'; readonly message: string; readonly partialText: string };

export type QuickLogParseOutcome =
  | { readonly status: 'completed'; readonly draft: ParsedQuickLogDraft; readonly rawText: string }
  | { readonly status: 'cancelled'; readonly partialText: string }
  | { readonly status: 'connection-required'; readonly blocked: NimiRequireRuntimeBlockedResult }
  | { readonly status: 'failed'; readonly message: string; readonly partialText: string };

type RawStreamOutcome =
  | { readonly status: 'completed'; readonly text: string }
  | { readonly status: 'cancelled'; readonly partialText: string }
  | { readonly status: 'connection-required'; readonly blocked: NimiRequireRuntimeBlockedResult }
  | { readonly status: 'failed'; readonly message: string; readonly partialText: string };

async function runCoachTextStream(input: {
  readonly feature: string;
  readonly messages: NimiLocalAppTextMessage[];
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
}): Promise<RawStreamOutcome> {
  const guard = await guardNimiRuntime({
    feature: input.feature,
    action: 'ai',
    slotId: COACH_SLOT_ID,
  });
  if (!guard.ok) {
    return { status: 'connection-required', blocked: guard };
  }

  const scope = guard.scope;
  if (scope.signal.aborted || input.signal?.aborted) {
    return { status: 'cancelled', partialText: '' };
  }

  let cancelled = false;
  let streamCancel: (() => Promise<void>) | null = null;
  const triggerCancel = () => {
    if (cancelled) return;
    cancelled = true;
    void streamCancel?.().catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(triggerCancel);
  const onCallerAbort = () => triggerCancel();
  const onScopeAbort = () => triggerCancel();
  input.signal?.addEventListener('abort', onCallerAbort, { once: true });
  scope.signal.addEventListener('abort', onScopeAbort, { once: true });

  let accumulated = '';
  let sawTerminal = false;

  try {
    const turnInput: NimiLocalAppTextTurnInput = {
      selection: { slotId: COACH_SLOT_ID },
      messages: input.messages,
      ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
      ...(input.maxTokens !== undefined ? { maxTokens: input.maxTokens } : {}),
    };

    const stream = await scope.client.ai.text.streamTurn(turnInput);
    streamCancel = () => stream.cancel();

    if (cancelled || scope.signal.aborted || input.signal?.aborted) {
      await stream.cancel().catch(() => undefined);
      return { status: 'cancelled', partialText: accumulated };
    }

    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (cancelled || scope.signal.aborted || input.signal?.aborted) {
        await stream.cancel().catch(() => undefined);
        return { status: 'cancelled', partialText: accumulated };
      }
      if (event.type === 'delta') {
        accumulated += event.text;
        input.onDelta?.(event.text, accumulated);
      } else if (event.type === 'completed') {
        sawTerminal = true;
        return { status: 'completed', text: accumulated };
      } else if (event.type === 'failed') {
        sawTerminal = true;
        const message = event.actionHint
          ? `${event.reasonCode}: ${event.actionHint}`
          : `AI generation failed (${event.reasonCode})`;
        return { status: 'failed', message, partialText: accumulated };
      }
    }

    if (!sawTerminal) {
      if (cancelled) {
        return { status: 'cancelled', partialText: accumulated };
      }
      if (accumulated.trim().length > 0) {
        return { status: 'completed', text: accumulated };
      }
      return {
        status: 'failed',
        message: 'Stream ended before returning coaching text.',
        partialText: accumulated,
      };
    }

    return { status: 'completed', text: accumulated };
  } catch (error) {
    if (cancelled || scope.signal.aborted || input.signal?.aborted) {
      return { status: 'cancelled', partialText: accumulated };
    }
    if (isNimiConnectionRequiredResult(error)) {
      return { status: 'connection-required', blocked: error };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
      partialText: accumulated,
    };
  } finally {
    unregister();
    input.signal?.removeEventListener('abort', onCallerAbort);
    scope.signal.removeEventListener('abort', onScopeAbort);
  }
}

export function extractJsonValue(rawText: string): unknown {
  const fencedMatches = [...rawText.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  for (const match of fencedMatches) {
    const body = match[1]?.trim();
    if (!body) continue;
    try {
      return JSON.parse(body);
    } catch {
      // Try next code fence.
    }
  }

  const trimmed = rawText.trim();
  const objStart = trimmed.indexOf('{');
  const arrStart = trimmed.indexOf('[');
  const candidates: string[] = [];
  if (objStart >= 0 && trimmed.lastIndexOf('}') > objStart) {
    candidates.push(trimmed.slice(objStart, trimmed.lastIndexOf('}') + 1));
  }
  if (arrStart >= 0 && trimmed.lastIndexOf(']') > arrStart) {
    candidates.push(trimmed.slice(arrStart, trimmed.lastIndexOf(']') + 1));
  }
  candidates.sort((a, b) => b.length - a.length);

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Continue trying fallback candidates.
    }
  }
  return null;
}

export function buildTrainingInsightsMessages(input: {
  readonly activities: readonly ActivityRecord[];
  readonly gear: readonly GearItem[];
  readonly unit: DistanceUnit;
  readonly question?: string;
  readonly todayIso?: string;
}): NimiLocalAppTextMessage[] {
  const todayIso = input.todayIso ?? getTodayIso();
  const weekly = computeWeeklySeries(input.activities, todayIso, 6);
  const load = computeTrainingLoadSummary(input.activities, todayIso);
  const wearAlerts = input.gear
    .filter((g) => !g.retired)
    .map((g) => computeGearUsage(g, input.activities))
    .filter((u) => u.status !== 'good')
    .map(
      (u) =>
        `- ${u.gear.name}: ${formatDistance(u.totalDistanceKm, input.unit, 0)} / ${formatDistance(u.gear.maxDistanceKm, input.unit, 0)} (${u.wearPct}%, ${u.status})`,
    );

  const recentLines = [...input.activities]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 10)
    .map(
      (a) =>
        `- ${a.date} | ${SPORT_META[a.sport].label} | ${a.title} | ${formatDistance(a.distanceKm, input.unit)} | ${formatDuration(a.durationSec)} | ${formatPaceOrSpeed(a.sport, a.distanceKm, a.durationSec, input.unit).fullText} | +${a.elevationGainM}m | AvgHR ${a.avgHr} | Z1-Z5: ${a.hrZones.join('/')}%`,
    );

  const weeklyLines = weekly.map(
    (w) =>
      `- Week of ${w.weekLabel}: ${formatDistance(w.distanceKm, input.unit, 1)} (${w.activityCount} workouts, load ${w.trainingLoad}${w.rampPct !== null ? `, ramp ${w.rampPct > 0 ? '+' : ''}${w.rampPct}%` : ''})`,
  );

  const systemPrompt = [
    'You are Endurain AI Endurance Coach, an evidence-based running, cycling, and triathlon coach.',
    'Analyze the athlete’s weekly mileage ramp rate against the 10% injury-prevention rule, ACWR load ratio, pace/speed trends, and 5-zone heart rate polarization (80/20 aerobic base vs high-intensity work).',
    'Respond ONLY with a single JSON object matching this exact schema:',
    '{',
    '  "riskLevel": "safe" | "caution" | "high-risk",',
    '  "headline": "Concise 5-9 word coaching verdict",',
    '  "rampSummary": "2 sentences evaluating weekly mileage ramp (10% rule) and ACWR load balance.",',
    '  "paceAndHrTrend": "2 sentences evaluating pace efficiency and HR zone distribution.",',
    '  "keyInsights": ["Actionable bullet 1", "Actionable bullet 2", "Actionable bullet 3"],',
    '  "recoveryTips": ["Concrete recovery or footwear/equipment tip 1", "Tip 2"]',
    '}',
  ].join('\n');

  const userLines = [
    `Date: ${todayIso}`,
    `Preferred Unit: ${input.unit}`,
    `Current Week Volume: ${formatDistance(load.currentWeekKm, input.unit, 1)} vs Previous Week: ${formatDistance(load.previousWeekKm, input.unit, 1)} (Ramp: ${load.rampRatePct > 0 ? '+' : ''}${load.rampRatePct}%, Status: ${load.rampStatus})`,
    `Acute Load (7d): ${load.acuteLoad7d} | Chronic Weekly Avg (28d): ${load.chronicWeeklyLoad28d} | ACWR: ${load.acwr}`,
    `30-Day HR Zone Minutes [Z1..Z5]: ${load.hrZoneMinutes30d.join(', ')} min`,
    input.question?.trim() ? `Athlete Question: ${input.question.trim()}` : '',
    '\nWeekly Distance Series:',
    weeklyLines.join('\n'),
    '\nRecent Activities:',
    recentLines.length > 0 ? recentLines.join('\n') : '- No activities logged yet.',
    wearAlerts.length > 0 ? `\nGear Wear Alerts:\n${wearAlerts.join('\n')}` : '',
  ].filter(Boolean);

  return [
    { role: 'system', text: systemPrompt },
    { role: 'user', text: userLines.join('\n') },
  ];
}

export function parseCoachingInsightsOutput(rawText: string): CoachingInsightsReport {
  const parsed = extractJsonValue(rawText);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const rec = parsed as Record<string, unknown>;
    const rawRisk = typeof rec.riskLevel === 'string' ? rec.riskLevel.trim().toLowerCase() : 'safe';
    const riskLevel: CoachingInsightsReport['riskLevel'] =
      rawRisk === 'high-risk' || rawRisk === 'caution' ? rawRisk : 'safe';

    const headline =
      typeof rec.headline === 'string' && rec.headline.trim()
        ? rec.headline.trim()
        : riskLevel === 'high-risk'
          ? 'High Mileage Ramp — Pull Back Volume'
          : riskLevel === 'caution'
            ? 'Moderate Ramp — Prioritize Recovery'
            : 'Steady Aerobic Progression on Track';

    const rampSummary =
      typeof rec.rampSummary === 'string' && rec.rampSummary.trim()
        ? rec.rampSummary.trim()
        : 'Weekly volume progression is within sustainable endurance bounds.';

    const paceAndHrTrend =
      typeof rec.paceAndHrTrend === 'string' && rec.paceAndHrTrend.trim()
        ? rec.paceAndHrTrend.trim()
        : 'Heart-rate zones show a healthy mix of aerobic base and quality threshold sessions.';

    const keyInsights = Array.isArray(rec.keyInsights)
      ? rec.keyInsights
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .map((s) => s.trim())
      : [];

    const recoveryTips = Array.isArray(rec.recoveryTips)
      ? rec.recoveryTips
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .map((s) => s.trim())
      : [];

    return {
      riskLevel,
      headline,
      rampSummary,
      paceAndHrTrend,
      keyInsights,
      recoveryTips,
    };
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const riskLevel: CoachingInsightsReport['riskLevel'] = /high[- ]?risk|overtrain/i.test(rawText)
    ? 'high-risk'
    : /caution|exceed.*10%/i.test(rawText)
      ? 'caution'
      : 'safe';

  return {
    riskLevel,
    headline: lines[0]?.replace(/^#+\s*|\*\*/g, '').slice(0, 80) || 'Endurance Coaching Review',
    rampSummary: lines.slice(1, 3).join(' ') || rawText.trim().slice(0, 240),
    paceAndHrTrend: lines.slice(3, 5).join(' ') || 'Keep 80% of volume in Zone 1–2 aerobic effort.',
    keyInsights: lines.slice(5, 8),
    recoveryTips: [],
  };
}

export async function streamTrainingInsights(input: {
  readonly activities: readonly ActivityRecord[];
  readonly gear: readonly GearItem[];
  readonly unit: DistanceUnit;
  readonly question?: string;
  readonly todayIso?: string;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
}): Promise<InsightsOutcome> {
  const messages = buildTrainingInsightsMessages(input);
  const result = await runCoachTextStream({
    feature: 'AI Endurance Insights & 10% Rule Check',
    messages,
    temperature: 0.4,
    maxTokens: 1200,
    signal: input.signal,
    onDelta: input.onDelta,
  });

  if (result.status !== 'completed') return result;

  return {
    status: 'completed',
    report: parseCoachingInsightsOutput(result.text),
    rawText: result.text,
  };
}

export function buildNextWeekPlanMessages(input: {
  readonly goal: EndurancePlanGoal;
  readonly daysPerWeek: number;
  readonly activities: readonly ActivityRecord[];
  readonly unit: DistanceUnit;
  readonly notes: string;
  readonly todayIso?: string;
}): NimiLocalAppTextMessage[] {
  const todayIso = input.todayIso ?? getTodayIso();
  const load = computeTrainingLoadSummary(input.activities, todayIso);
  const systemPrompt = [
    'You are Endurain AI Endurance Coach.',
    'Generate a tailored next-week endurance training plan respecting the 10% weekly mileage ramp rule and polarized HR zones.',
    `Use one of these exact sport codes: ${SPORT_LIST.join(', ')}.`,
    'Always provide targetDistanceKm in kilometers.',
    'Respond ONLY with a single JSON object matching this exact schema:',
    '{',
    '  "title": "Next-Week 10K Sharpening Microcycle",',
    '  "focusSummary": "1-2 sentence overview of weekly stimulus and recovery balance",',
    '  "weeklyTargetKm": 52,',
    '  "sessions": [',
    '    {',
    '      "day": "Tue",',
    '      "title": "Aerobic Base Run + Strides",',
    '      "sport": "run",',
    '      "targetDistanceKm": 9,',
    '      "durationMin": 50,',
    '      "targetHrZone": "Z2 (135-148 bpm)",',
    '      "cue": "Keep cadence quick and finish with 4x20s relaxed strides."',
    '    }',
    '  ]',
    '}',
  ].join('\n');

  const userLines = [
    `Goal: ${input.goal}`,
    `Training Days Next Week: ${input.daysPerWeek}`,
    `Recent Weekly Average (4 wk): ${load.fourWeekAvgKm} km (Last week: ${load.previousWeekKm} km, Current week: ${load.currentWeekKm} km)`,
    `Preferred Display Unit: ${input.unit}`,
    input.notes.trim() ? `Athlete Notes: ${input.notes.trim()}` : '',
  ].filter(Boolean);

  return [
    { role: 'system', text: systemPrompt },
    { role: 'user', text: userLines.join('\n') },
  ];
}

export function parseNextWeekPlanOutput(rawText: string): NextWeekTrainingPlan | null {
  const parsed = extractJsonValue(rawText);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const rec = parsed as Record<string, unknown>;
    const rawSessions = Array.isArray(rec.sessions) ? rec.sessions : [];
    const sessions: PlannedWorkoutSession[] = [];
    for (let i = 0; i < rawSessions.length; i += 1) {
      const s = rawSessions[i];
      if (!s || typeof s !== 'object') continue;
      const sr = s as Record<string, unknown>;
      const title = typeof sr.title === 'string' && sr.title.trim() ? sr.title.trim() : '';
      if (!title) continue;
      const day = typeof sr.day === 'string' && sr.day.trim() ? sr.day.trim() : `Day ${i + 1}`;
      const rawSport = typeof sr.sport === 'string' ? sr.sport.trim() : 'run';
      const sport: SportType = VALID_SPORTS.has(rawSport)
        ? (rawSport as SportType)
        : mapRawSportLabel(rawSport);
      const dist =
        typeof sr.targetDistanceKm === 'number' && Number.isFinite(sr.targetDistanceKm)
          ? roundTo(Math.max(0.5, sr.targetDistanceKm), 1)
          : 8;
      const dur =
        typeof sr.durationMin === 'number' && Number.isFinite(sr.durationMin)
          ? Math.max(15, Math.round(sr.durationMin))
          : 45;
      const targetHrZone =
        typeof sr.targetHrZone === 'string' && sr.targetHrZone.trim()
          ? sr.targetHrZone.trim()
          : 'Z2 Aerobic';
      const cue = typeof sr.cue === 'string' ? sr.cue.trim() : '';
      sessions.push({
        day,
        title,
        sport,
        targetDistanceKm: dist,
        durationMin: dur,
        targetHrZone,
        cue,
      });
    }

    if (sessions.length > 0) {
      const sumKm = roundTo(
        sessions.reduce((sum, s) => sum + s.targetDistanceKm, 0),
        1,
      );
      return {
        title:
          typeof rec.title === 'string' && rec.title.trim()
            ? rec.title.trim()
            : 'Next-Week Endurance Plan',
        focusSummary:
          typeof rec.focusSummary === 'string' && rec.focusSummary.trim()
            ? rec.focusSummary.trim()
            : 'Balanced aerobic volume and targeted quality intervals.',
        weeklyTargetKm:
          typeof rec.weeklyTargetKm === 'number' && Number.isFinite(rec.weeklyTargetKm)
            ? roundTo(rec.weeklyTargetKm, 1)
            : sumKm,
        sessions,
      };
    }
  }
  return null;
}

export async function streamNextWeekPlan(input: {
  readonly goal: EndurancePlanGoal;
  readonly daysPerWeek: number;
  readonly activities: readonly ActivityRecord[];
  readonly unit: DistanceUnit;
  readonly notes: string;
  readonly todayIso?: string;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
}): Promise<PlanOutcome> {
  const messages = buildNextWeekPlanMessages(input);
  const result = await runCoachTextStream({
    feature: 'AI Next-Week Endurance Plan',
    messages,
    temperature: 0.5,
    maxTokens: 1400,
    signal: input.signal,
    onDelta: input.onDelta,
  });

  if (result.status !== 'completed') return result;

  const plan = parseNextWeekPlanOutput(result.text);
  if (!plan) {
    return {
      status: 'failed',
      message: 'Could not parse a structured training plan from model output. Please try again.',
      partialText: result.text,
    };
  }
  return { status: 'completed', plan, rawText: result.text };
}

function matchGearByHint(hint: string | null | undefined, gear: readonly GearItem[]): string | undefined {
  if (!hint || !hint.trim()) return undefined;
  const needle = hint.trim().toLowerCase();
  const activeGear = gear.filter((g) => !g.retired);
  const pool = activeGear.length > 0 ? activeGear : gear;
  for (const item of pool) {
    const hay = `${item.name} ${item.brand}`.toLowerCase();
    if (hay.includes(needle) || needle.includes(item.brand.toLowerCase()) && item.brand.length >= 3) {
      return item.id;
    }
    const tokens = needle.split(/\s+/).filter((t) => t.length >= 3);
    if (tokens.some((tok) => hay.includes(tok))) {
      return item.id;
    }
  }
  return undefined;
}

export function buildQuickLogMessages(input: {
  readonly note: string;
  readonly gear: readonly GearItem[];
  readonly unit: DistanceUnit;
  readonly todayIso?: string;
}): NimiLocalAppTextMessage[] {
  const todayIso = input.todayIso ?? getTodayIso();
  const gearCatalog = input.gear
    .filter((g) => !g.retired)
    .map((g) => `${g.id}: ${g.name} (${g.category})`)
    .join('; ');

  const systemPrompt = [
    'You are Endurain Activity Parser. Convert a casual post-workout text or voice log into a structured endurance activity JSON object.',
    `Today is ${todayIso}. Use one of these exact sport values: ${SPORT_LIST.join(', ')}.`,
    'Always convert distance into kilometers (distanceKm) and duration into whole seconds (durationSec).',
    'Respond ONLY with a single JSON object matching this exact schema:',
    '{',
    '  "title": "Short descriptive activity title",',
    '  "sport": "run",',
    `  "date": "${todayIso}",`,
    '  "startTime": "07:30",',
    '  "location": "Optional location or empty string",',
    '  "distanceKm": 8.5,',
    '  "durationSec": 2880,',
    '  "elevationGainM": 120,',
    '  "avgHr": 148,',
    '  "maxHr": 168,',
    '  "calories": 580,',
    '  "gearId": "Optional matching gear id or empty string",',
    '  "notes": "Clean workout note"',
    '}',
  ].join('\n');

  const userLines = [
    `Default Unit Mentioned (if unspecified): ${input.unit}`,
    gearCatalog ? `Available Active Gear: ${gearCatalog}` : 'Available Active Gear: none',
    `Athlete Post-Workout Log:\n${input.note.trim()}`,
  ];

  return [
    { role: 'system', text: systemPrompt },
    { role: 'user', text: userLines.join('\n') },
  ];
}

export function parseQuickLogOutput(
  rawText: string,
  options: {
    readonly sourceNote?: string;
    readonly gear?: readonly GearItem[];
    readonly defaultUnit?: DistanceUnit;
    readonly todayIso?: string;
  } = {},
): ParsedQuickLogDraft | null {
  const todayIso = options.todayIso ?? getTodayIso();
  const gear = options.gear ?? [];
  const defaultUnit = options.defaultUnit ?? 'km';
  const parsed = extractJsonValue(rawText);

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const rec = parsed as Record<string, unknown>;
    const rawSport = typeof rec.sport === 'string' ? rec.sport.trim() : '';
    const sport: SportType = VALID_SPORTS.has(rawSport)
      ? (rawSport as SportType)
      : mapRawSportLabel(rawSport || options.sourceNote);

    let distanceKm =
      typeof rec.distanceKm === 'number' && Number.isFinite(rec.distanceKm) && rec.distanceKm > 0
        ? rec.distanceKm
        : typeof rec.distance === 'number' && Number.isFinite(rec.distance) && rec.distance > 0
          ? displayToKm(rec.distance, defaultUnit)
          : 0;
    distanceKm = roundTo(Math.max(0.1, distanceKm || 5), 2);

    let durationSec =
      typeof rec.durationSec === 'number' && Number.isFinite(rec.durationSec) && rec.durationSec > 0
        ? Math.round(rec.durationSec)
        : typeof rec.durationMin === 'number' && Number.isFinite(rec.durationMin) && rec.durationMin > 0
          ? Math.round(rec.durationMin * 60)
          : Math.round(distanceKm * 330);
    durationSec = Math.max(60, durationSec);

    const elevationGainM =
      typeof rec.elevationGainM === 'number' && Number.isFinite(rec.elevationGainM) && rec.elevationGainM >= 0
        ? Math.round(rec.elevationGainM)
        : 0;
    const avgHr =
      typeof rec.avgHr === 'number' && Number.isFinite(rec.avgHr) && rec.avgHr > 40
        ? Math.round(rec.avgHr)
        : 146;
    const maxHr =
      typeof rec.maxHr === 'number' && Number.isFinite(rec.maxHr) && rec.maxHr >= avgHr
        ? Math.round(rec.maxHr)
        : Math.min(200, avgHr + 18);
    const calories =
      typeof rec.calories === 'number' && Number.isFinite(rec.calories) && rec.calories > 0
        ? Math.round(rec.calories)
        : estimateCalories(sport, distanceKm, durationSec, avgHr);

    const rawGearId = typeof rec.gearId === 'string' ? rec.gearId.trim() : '';
    const gearId =
      gear.find((g) => g.id === rawGearId)?.id ??
      matchGearByHint(rawGearId || (typeof rec.gearName === 'string' ? rec.gearName : options.sourceNote), gear);

    const date =
      typeof rec.date === 'string' && isValidIsoDate(rec.date.trim()) ? rec.date.trim() : todayIso;
    const startTime =
      typeof rec.startTime === 'string' && /^\d{2}:\d{2}$/.test(rec.startTime.trim())
        ? rec.startTime.trim()
        : '07:30';

    return {
      title:
        typeof rec.title === 'string' && rec.title.trim()
          ? rec.title.trim()
          : `${SPORT_META[sport].label} Session`,
      sport,
      date,
      startTime,
      location: typeof rec.location === 'string' ? rec.location.trim() : '',
      distanceKm,
      durationSec,
      elevationGainM,
      avgHr,
      maxHr,
      calories,
      ...(gearId ? { gearId } : {}),
      notes:
        typeof rec.notes === 'string' && rec.notes.trim()
          ? rec.notes.trim()
          : (options.sourceNote ?? '').trim(),
    };
  }

  // Deterministic regex fallback for freeform text when model does not return strict JSON
  const text = `${rawText}\n${options.sourceNote ?? ''}`.trim();
  if (!text) return null;

  const distMatch = text.match(/(\d+(?:\.\d+)?)\s*(km|kilometers?|mi|miles?|m\b)/i);
  if (!distMatch) return null;

  let distanceKm = Number.parseFloat(distMatch[1]!);
  const unitToken = distMatch[2]!.toLowerCase();
  if (unitToken.startsWith('mi')) {
    distanceKm = displayToKm(distanceKm, 'mi');
  } else if (unitToken === 'm') {
    distanceKm = distanceKm / 1000;
  }
  distanceKm = roundTo(Math.max(0.1, distanceKm), 2);

  let durationSec = Math.round(distanceKm * 330);
  const hmMatch = text.match(/(\d+)\s*(?:h|hr|hrs|hours?)\s*(\d+)?\s*(?:m|min|mins|minutes?)?/i);
  const minMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:min|mins|minutes?)\b/i);
  if (hmMatch) {
    durationSec =
      Number.parseInt(hmMatch[1]!, 10) * 3600 +
      (hmMatch[2] ? Number.parseInt(hmMatch[2], 10) * 60 : 0);
  } else if (minMatch) {
    durationSec = Math.round(Number.parseFloat(minMatch[1]!) * 60);
  }

  const elevMatch = text.match(/(\d+)\s*m\s*(?:climb|elev|elevation|gain)|(?:\+|gain\s*)(\d+)\s*m/i);
  const elevationGainM = elevMatch
    ? Number.parseInt(elevMatch[1] ?? elevMatch[2] ?? '0', 10)
    : 0;

  const hrMatch = text.match(/(?:hr|heart\s*rate)\s*(?:avg\s*)?(\d{2,3})/i);
  const avgHr = hrMatch ? Number.parseInt(hrMatch[1]!, 10) : 146;
  const maxHr = Math.min(200, avgHr + 18);

  const sport = mapRawSportLabel(text, distanceKm / (durationSec / 3600));
  const gearId = matchGearByHint(text, gear);

  return {
    title: `${SPORT_META[sport].label} (${distanceKm} km)`,
    sport,
    date: todayIso,
    startTime: '07:30',
    location: '',
    distanceKm,
    durationSec,
    elevationGainM,
    avgHr,
    maxHr,
    calories: estimateCalories(sport, distanceKm, durationSec, avgHr),
    ...(gearId ? { gearId } : {}),
    notes: (options.sourceNote ?? rawText).trim(),
  };
}

export function draftToActivityRecord(
  draft: ParsedQuickLogDraft,
  athleteMaxHr = 190,
): ActivityRecord {
  return {
    id: createId('act'),
    title: draft.title,
    sport: draft.sport,
    date: draft.date,
    startTime: draft.startTime,
    location: draft.location,
    distanceKm: roundTo(draft.distanceKm, 2),
    durationSec: Math.round(draft.durationSec),
    elevationGainM: Math.round(draft.elevationGainM),
    avgHr: Math.round(draft.avgHr),
    maxHr: Math.round(draft.maxHr),
    calories: Math.round(draft.calories),
    hrZones: estimateHrZonesFromAvgHr(draft.avgHr, athleteMaxHr),
    elevationProfile: generateElevationProfile(
      draft.distanceKm,
      draft.elevationGainM,
      draft.sport,
      Math.round(draft.distanceKm * 13 + draft.elevationGainM),
    ),
    ...(draft.gearId ? { gearId: draft.gearId } : {}),
    notes: draft.notes,
    source: 'ai-coach',
    createdAt: new Date().toISOString(),
  };
}

export async function streamParseQuickLog(input: {
  readonly note: string;
  readonly gear: readonly GearItem[];
  readonly unit: DistanceUnit;
  readonly todayIso?: string;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
}): Promise<QuickLogParseOutcome> {
  const messages = buildQuickLogMessages(input);
  const result = await runCoachTextStream({
    feature: 'AI Quick Activity Log Parser',
    messages,
    temperature: 0.2,
    maxTokens: 700,
    signal: input.signal,
    onDelta: input.onDelta,
  });

  if (result.status !== 'completed') return result;

  const draft = parseQuickLogOutput(result.text, {
    sourceNote: input.note,
    gear: input.gear,
    defaultUnit: input.unit,
    todayIso: input.todayIso,
  });
  if (!draft) {
    return {
      status: 'failed',
      message: 'Could not extract distance and workout details from your log. Include distance (e.g., "8 km run in 42 min").',
      partialText: result.text,
    };
  }

  return { status: 'completed', draft, rawText: result.text };
}
