import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NimiAppScope } from '@nimiplatform/app-shell';
import { createStarterActivities, createStarterGear } from '../../endurain/starterData';
import {
  COACH_SLOT_ID,
  draftToActivityRecord,
  parseCoachingInsightsOutput,
  parseNextWeekPlanOutput,
  parseQuickLogOutput,
  streamParseQuickLog,
  streamTrainingInsights,
} from '../coach';
import {
  NIMI_CONNECTION_REQUIRED_REASON_CODE,
  setRequireRuntimeOverride,
} from '../runtime';

afterEach(() => {
  setRequireRuntimeOverride(null);
});

describe('AI Endurance Coach parsing & runtime streaming', () => {
  const gear = createStarterGear('2026-12-18');
  const activities = createStarterActivities('2026-12-18');

  it('parses structured JSON quick-log drafts and matches active gear', () => {
    const raw = `\`\`\`json
    {
      "title": "Forest Park Trail Run",
      "sport": "trail_run",
      "date": "2026-12-18",
      "startTime": "07:15",
      "location": "Forest Park",
      "distanceKm": 8.5,
      "durationSec": 2880,
      "elevationGainM": 220,
      "avgHr": 148,
      "maxHr": 168,
      "calories": 615,
      "gearId": "gear-shoe-speed4",
      "notes": "Felt smooth on climbs."
    }
    \`\`\``;

    const draft = parseQuickLogOutput(raw, { gear, todayIso: '2026-12-18' });
    expect(draft).not.toBeNull();
    expect(draft!.title).toBe('Forest Park Trail Run');
    expect(draft!.sport).toBe('trail_run');
    expect(draft!.distanceKm).toBe(8.5);
    expect(draft!.durationSec).toBe(2880);
    expect(draft!.gearId).toBe('gear-shoe-speed4');

    const record = draftToActivityRecord(draft!, 190);
    expect(record.source).toBe('ai-coach');
    expect(record.elevationProfile.length).toBeGreaterThanOrEqual(2);
    expect(record.hrZones.reduce((a, b) => a + b, 0)).toBe(100);
  });

  it('falls back cleanly to regex parsing when model returns prose quick log', () => {
    const draft = parseQuickLogOutput(
      'Logged a 6 mile trail run in 55 minutes with +240m climb and avg HR 152 in my Saucony shoes.',
      { gear, todayIso: '2026-12-18' },
    );
    expect(draft).not.toBeNull();
    expect(draft!.sport).toBe('trail_run');
    expect(draft!.distanceKm).toBeCloseTo(9.66, 1);
    expect(draft!.durationSec).toBe(3300);
    expect(draft!.elevationGainM).toBe(240);
    expect(draft!.avgHr).toBe(152);
    expect(draft!.gearId).toBe('gear-shoe-speed4');
  });

  it('parses coaching insights and next-week training plans cleanly', () => {
    const insights = parseCoachingInsightsOutput(
      JSON.stringify({
        riskLevel: 'caution',
        headline: 'Ramp slightly above 10% — keep midweek easy',
        rampSummary: 'Volume rose 14% vs prior week.',
        paceAndHrTrend: 'Aerobic efficiency improved at 150 bpm.',
        keyInsights: ['Cap long run at 20 km', 'Rotate out aging Speed 4 shoes'],
        recoveryTips: ['Add an extra Z1 recovery day'],
      }),
    );
    expect(insights.riskLevel).toBe('caution');
    expect(insights.keyInsights).toHaveLength(2);

    const plan = parseNextWeekPlanOutput(
      JSON.stringify({
        title: '10K Threshold Build',
        focusSummary: 'Two quality workouts balanced with Z2 volume.',
        weeklyTargetKm: 48,
        sessions: [
          {
            day: 'Tue',
            title: 'Easy Aerobic Run',
            sport: 'run',
            targetDistanceKm: 10,
            durationMin: 52,
            targetHrZone: 'Z2',
            cue: 'Relaxed cadence',
          },
          {
            day: 'Thu',
            title: 'Tempo Cruise Intervals',
            sport: 'run',
            targetDistanceKm: 12,
            durationMin: 54,
            targetHrZone: 'Z4',
            cue: '3x2 km at threshold',
          },
        ],
      }),
    );
    expect(plan).not.toBeNull();
    expect(plan!.sessions).toHaveLength(2);
    expect(plan!.weeklyTargetKm).toBe(48);
  });

  it('returns connection-required cleanly without throwing when Nimi runtime is disconnected', async () => {
    setRequireRuntimeOverride(async () => ({
      ok: false,
      reason: 'disconnected',
      reasonCode: NIMI_CONNECTION_REQUIRED_REASON_CODE,
      prompted: true,
    }));

    const outcome = await streamTrainingInsights({
      activities,
      gear,
      unit: 'km',
      todayIso: '2026-12-18',
    });

    expect(outcome.status).toBe('connection-required');
  });

  it('streams quick-log parsing through coach slot via scope.client.ai.text.streamTurn', async () => {
    const streamTurn = vi.fn().mockImplementation(async (input: { selection: { slotId: string } }) => {
      expect(input.selection.slotId).toBe(COACH_SLOT_ID);
      const chunks = [
        '{"title":"Canal 10K","sport":"run","distanceKm":10,',
        '"durationSec":2760,"elevationGainM":45,"avgHr":159,"gearId":"gear-shoe-speed4"}',
      ];
      return {
        cancel: vi.fn().mockResolvedValue(undefined),
        async *[Symbol.asyncIterator]() {
          for (const text of chunks) {
            yield { type: 'delta', text };
          }
          yield { type: 'completed' };
        },
      };
    });

    const scopeController = new AbortController();
    setRequireRuntimeOverride(async () => ({
      ok: true,
      scope: {
        signal: scopeController.signal,
        client: { ai: { text: { streamTurn } } },
      } as unknown as NimiAppScope,
    }));

    const outcome = await streamParseQuickLog({
      note: '10k canal run in 46 min with Saucony shoes',
      gear,
      unit: 'km',
      todayIso: '2026-12-18',
    });

    expect(outcome.status).toBe('completed');
    if (outcome.status === 'completed') {
      expect(outcome.draft.title).toBe('Canal 10K');
      expect(outcome.draft.distanceKm).toBe(10);
      expect(outcome.draft.gearId).toBe('gear-shoe-speed4');
    }
  });
});
