import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileText,
  Info,
  Loader2,
  Plus,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import {
  computeTrainingLoadSummary,
  formatDistance,
  formatDuration,
  formatElevation,
  formatPaceOrSpeed,
  getTodayIso,
  SPORT_META,
} from '../endurain/metrics';
import type { ActivityRecord, DistanceUnit, GearItem } from '../endurain/types';
import {
  COACH_SLOT_ID,
  draftToActivityRecord,
  streamNextWeekPlan,
  streamParseQuickLog,
  streamTrainingInsights,
  type CoachingInsightsReport,
  type EndurancePlanGoal,
  type NextWeekTrainingPlan,
  type ParsedQuickLogDraft,
} from '../nimi/coach';

type CoachTab = 'insights' | 'plan' | 'quicklog';

const PLAN_GOALS: readonly EndurancePlanGoal[] = [
  'Base Building',
  '5K Speed',
  '10K PR',
  'Half Marathon',
  'Cycling Endurance',
  'Multisport / Triathlon',
  'Recovery / Deload Week',
];

const EXAMPLE_QUICK_LOG =
  'Easy 8.5 km trail run around Forest Park this morning in 48 minutes, 220 m climb, avg HR 148, felt smooth in my Saucony shoes.';

interface AiCoachDrawerProps {
  readonly open: boolean;
  readonly activities: readonly ActivityRecord[];
  readonly gear: readonly GearItem[];
  readonly unit: DistanceUnit;
  readonly athleteMaxHr: number;
  readonly onSaveActivity: (activity: ActivityRecord) => void;
  readonly onClose: () => void;
}

export function AiCoachDrawer({
  open,
  activities,
  gear,
  unit,
  athleteMaxHr,
  onSaveActivity,
  onClose,
}: AiCoachDrawerProps) {
  const [tab, setTab] = useState<CoachTab>('insights');

  // Insights state
  const [question, setQuestion] = useState('');
  const [insightsReport, setInsightsReport] = useState<CoachingInsightsReport | null>(null);

  // Plan state
  const [planGoal, setPlanGoal] = useState<EndurancePlanGoal>('10K PR');
  const [daysPerWeek, setDaysPerWeek] = useState(5);
  const [planNotes, setPlanNotes] = useState('');
  const [generatedPlan, setGeneratedPlan] = useState<NextWeekTrainingPlan | null>(null);
  const [copiedPlan, setCopiedPlan] = useState(false);

  // Quick log parser state
  const [quickLogText, setQuickLogText] = useState('');
  const [parsedDraft, setParsedDraft] = useState<ParsedQuickLogDraft | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Streaming state
  const [running, setRunning] = useState(false);
  const [streamPreview, setStreamPreview] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const todayIso = useMemo(() => getTodayIso(), []);
  const loadSummary = useMemo(
    () => computeTrainingLoadSummary(activities, todayIso),
    [activities, todayIso],
  );

  useEffect(() => {
    if (!open && abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setRunning(false);
    }
  }, [open]);

  if (!open) return null;

  const cancelRunning = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
  };

  const handleRunInsights = async () => {
    cancelRunning();
    setErrorMessage(null);
    setStreamPreview('');
    setRunning(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const outcome = await streamTrainingInsights({
      activities,
      gear,
      unit,
      question,
      todayIso,
      signal: controller.signal,
      onDelta: (_delta, acc) => setStreamPreview(acc),
    });

    if (abortRef.current === controller) {
      abortRef.current = null;
    }
    setRunning(false);

    if (outcome.status === 'completed') {
      setInsightsReport(outcome.report);
      setStreamPreview('');
    } else if (outcome.status === 'failed') {
      setErrorMessage(outcome.message);
    }
    // On 'connection-required' or 'cancelled', fail cleanly without redundant error toasts.
  };

  const handleRunPlan = async () => {
    cancelRunning();
    setErrorMessage(null);
    setStreamPreview('');
    setCopiedPlan(false);
    setRunning(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const outcome = await streamNextWeekPlan({
      goal: planGoal,
      daysPerWeek,
      activities,
      unit,
      notes: planNotes,
      todayIso,
      signal: controller.signal,
      onDelta: (_delta, acc) => setStreamPreview(acc),
    });

    if (abortRef.current === controller) {
      abortRef.current = null;
    }
    setRunning(false);

    if (outcome.status === 'completed') {
      setGeneratedPlan(outcome.plan);
      setStreamPreview('');
    } else if (outcome.status === 'failed') {
      setErrorMessage(outcome.message);
    }
  };

  const handleRunQuickLog = async () => {
    if (!quickLogText.trim()) {
      setErrorMessage('Enter or paste a post-workout note first.');
      return;
    }
    cancelRunning();
    setErrorMessage(null);
    setSavedNotice(null);
    setStreamPreview('');
    setRunning(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const outcome = await streamParseQuickLog({
      note: quickLogText,
      gear,
      unit,
      todayIso,
      signal: controller.signal,
      onDelta: (_delta, acc) => setStreamPreview(acc),
    });

    if (abortRef.current === controller) {
      abortRef.current = null;
    }
    setRunning(false);

    if (outcome.status === 'completed') {
      setParsedDraft(outcome.draft);
      setStreamPreview('');
    } else if (outcome.status === 'failed') {
      setErrorMessage(outcome.message);
    }
  };

  const handleSaveParsedDraft = () => {
    if (!parsedDraft) return;
    const record = draftToActivityRecord(parsedDraft, athleteMaxHr);
    onSaveActivity(record);
    setSavedNotice(`Saved "${record.title}" to Activities feed.`);
    setParsedDraft(null);
    setQuickLogText('');
  };

  const handleCopyPlan = async () => {
    if (!generatedPlan) return;
    const text = [
      `${generatedPlan.title} (Target: ${formatDistance(generatedPlan.weeklyTargetKm, unit, 1)})`,
      generatedPlan.focusSummary,
      '',
      ...generatedPlan.sessions.map(
        (s) =>
          `- ${s.day}: ${s.title} [${SPORT_META[s.sport].label}] — ${formatDistance(s.targetDistanceKm, unit, 1)}, ${s.durationMin} min, ${s.targetHrZone}. ${s.cue}`,
      ),
    ].join('\n');
    await navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedPlan(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="AI Endurance Coach"
      data-testid="ai-coach-drawer"
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l bg-[var(--bg-card)] shadow-2xl">
        {/* Drawer Header with ONLY location of <nimi-model-pill slot-id="coach" /> */}
        <div className="flex items-start justify-between gap-3 border-b px-5 py-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--brand-soft)] text-[var(--brand-soft-text)]">
                <Sparkles className="h-4 w-4" />
              </span>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                AI Endurance Coach
              </h2>
            </div>
            <div className="pt-0.5">
              <nimi-model-pill slot-id={COACH_SLOT_ID}></nimi-model-pill>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Endurance Coach"
            data-testid="btn-close-coach"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* AI Informational Notice */}
        <div className="flex items-start gap-2 border-b bg-[var(--bg-elevated)] px-5 py-2.5 text-[11px] text-[var(--text-secondary)]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--brand)]" />
          <span>
            AI-generated endurance coaching and log parsing run on demand via your configured Nimi
            model. Guidance is informational and does not replace medical advice.
          </span>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 gap-1 border-b px-5 py-2.5">
          <button
            type="button"
            data-testid="coach-tab-insights"
            onClick={() => {
              setTab('insights');
              setErrorMessage(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              tab === 'insights'
                ? 'bg-[var(--brand)] text-white dark:text-[#04342c]'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            <span>Insights</span>
          </button>
          <button
            type="button"
            data-testid="coach-tab-plan"
            onClick={() => {
              setTab('plan');
              setErrorMessage(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              tab === 'plan'
                ? 'bg-[var(--brand)] text-white dark:text-[#04342c]'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Calendar className="h-3.5 w-3.5" />
            <span>Next Week</span>
          </button>
          <button
            type="button"
            data-testid="coach-tab-quicklog"
            onClick={() => {
              setTab('quicklog');
              setErrorMessage(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              tab === 'quicklog'
                ? 'bg-[var(--brand)] text-white dark:text-[#04342c]'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Quick Log</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {errorMessage ? (
            <div className="rounded-xl bg-red-500/12 px-3.5 py-2.5 text-xs font-medium text-red-600 dark:text-red-400">
              {errorMessage}
            </div>
          ) : null}

          {tab === 'insights' ? (
            <div className="space-y-4">
              <div className="rounded-xl border bg-[var(--bg-elevated)] p-3.5 text-xs">
                <div className="flex items-center justify-between font-semibold text-[var(--text-primary)]">
                  <span>Current 10% Rule Snapshot</span>
                  <span className="tabular-nums text-[var(--brand)]">
                    {loadSummary.rampRatePct > 0 ? '+' : ''}
                    {loadSummary.rampRatePct}% ramp · ACWR {loadSummary.acwr}
                  </span>
                </div>
                <p className="mt-1 text-[var(--text-muted)]">
                  This week: {formatDistance(loadSummary.currentWeekKm, unit, 1)} vs last week:{' '}
                  {formatDistance(loadSummary.previousWeekKm, unit, 1)}.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Focus Question (Optional)
                </label>
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="e.g., Am I ready to push for a sub-44 10K or should I deload?"
                  className="endurain-input w-full px-3 py-2 text-sm"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="btn-run-insights"
                  disabled={running}
                  onClick={handleRunInsights}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--brand-hover)] disabled:opacity-50 dark:text-[#04342c]"
                >
                  {running ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  <span>Analyze Ramp Rate, Pace &amp; HR Zones</span>
                </button>
                {running ? (
                  <button
                    type="button"
                    onClick={cancelRunning}
                    className="inline-flex items-center gap-1 rounded-xl border px-3 py-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                  >
                    <Square className="h-3.5 w-3.5" />
                    Stop
                  </button>
                ) : null}
              </div>

              {insightsReport ? (
                <div
                  className="space-y-3 rounded-xl border bg-[var(--bg-elevated)] p-4"
                  data-testid="coach-insights-result"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      {insightsReport.headline}
                    </h3>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${
                        insightsReport.riskLevel === 'high-risk'
                          ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                          : insightsReport.riskLevel === 'caution'
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {insightsReport.riskLevel === 'safe' ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <AlertTriangle className="h-3 w-3" />
                      )}
                      {insightsReport.riskLevel}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    <strong className="text-[var(--text-primary)]">Ramp &amp; Load:</strong>{' '}
                    {insightsReport.rampSummary}
                  </p>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    <strong className="text-[var(--text-primary)]">Pace &amp; HR Zones:</strong>{' '}
                    {insightsReport.paceAndHrTrend}
                  </p>

                  {insightsReport.keyInsights.length > 0 ? (
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Coaching Takeaways
                      </div>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-[var(--text-secondary)]">
                        {insightsReport.keyInsights.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {insightsReport.recoveryTips.length > 0 ? (
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Recovery &amp; Gear Cues
                      </div>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-[var(--text-secondary)]">
                        {insightsReport.recoveryTips.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'plan' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    Training Goal
                  </label>
                  <select
                    value={planGoal}
                    onChange={(e) => setPlanGoal(e.target.value as EndurancePlanGoal)}
                    className="endurain-input w-full px-3 py-2 text-sm"
                  >
                    {PLAN_GOALS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    Workouts Next Week
                  </label>
                  <select
                    value={daysPerWeek}
                    onChange={(e) => setDaysPerWeek(Number.parseInt(e.target.value, 10))}
                    className="endurain-input w-full px-3 py-2 text-sm"
                  >
                    {[3, 4, 5, 6].map((d) => (
                      <option key={d} value={d}>
                        {d} days / week
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Schedule Notes or Race Constraints
                </label>
                <textarea
                  rows={2}
                  value={planNotes}
                  onChange={(e) => setPlanNotes(e.target.value)}
                  placeholder="e.g., Long run on Sunday morning, pool access on Thursday..."
                  className="endurain-input w-full px-3 py-2 text-sm"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="btn-run-plan"
                  disabled={running}
                  onClick={handleRunPlan}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--brand-hover)] disabled:opacity-50 dark:text-[#04342c]"
                >
                  {running ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Calendar className="h-4 w-4" />
                  )}
                  <span>Generate Next-Week Plan</span>
                </button>
                {running ? (
                  <button
                    type="button"
                    onClick={cancelRunning}
                    className="inline-flex items-center gap-1 rounded-xl border px-3 py-2.5 text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    <Square className="h-3.5 w-3.5" />
                    Stop
                  </button>
                ) : null}
              </div>

              {generatedPlan ? (
                <div
                  className="space-y-3 rounded-xl border bg-[var(--bg-elevated)] p-4"
                  data-testid="coach-plan-result"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        {generatedPlan.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        Target volume:{' '}
                        <strong className="text-[var(--brand)]">
                          {formatDistance(generatedPlan.weeklyTargetKm, unit, 1)}
                        </strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyPlan}
                      className="inline-flex items-center gap-1 rounded-lg border bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      {copiedPlan ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
                      {copiedPlan ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  <p className="text-xs text-[var(--text-secondary)]">{generatedPlan.focusSummary}</p>

                  <div className="space-y-2">
                    {generatedPlan.sessions.map((s, idx) => (
                      <div key={idx} className="rounded-lg border bg-[var(--bg-card)] p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {s.day} · {s.title}
                          </span>
                          <span className="shrink-0 rounded bg-[var(--brand-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--brand-soft-text)]">
                            {SPORT_META[s.sport].label}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-3 tabular-nums text-[var(--text-muted)]">
                          <span>{formatDistance(s.targetDistanceKm, unit, 1)}</span>
                          <span>{s.durationMin} min</span>
                          <span>{s.targetHrZone}</span>
                        </div>
                        {s.cue ? (
                          <p className="mt-1 text-[var(--text-secondary)]">{s.cue}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'quicklog' ? (
            <div className="space-y-4">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">
                    Post-Workout Voice or Text Note
                  </label>
                  <button
                    type="button"
                    onClick={() => setQuickLogText(EXAMPLE_QUICK_LOG)}
                    className="text-xs font-medium text-[var(--brand)] hover:underline"
                  >
                    Fill example
                  </button>
                </div>
                <textarea
                  rows={4}
                  data-testid="input-quicklog-text"
                  value={quickLogText}
                  onChange={(e) => setQuickLogText(e.target.value)}
                  placeholder="Describe your run, ride, or swim naturally (distance, time, climb, HR, shoes)..."
                  className="endurain-input w-full px-3 py-2 text-sm"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="btn-run-quicklog"
                  disabled={running}
                  onClick={handleRunQuickLog}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--brand-hover)] disabled:opacity-50 dark:text-[#04342c]"
                >
                  {running ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  <span>Parse into Structured Activity</span>
                </button>
                {running ? (
                  <button
                    type="button"
                    onClick={cancelRunning}
                    className="inline-flex items-center gap-1 rounded-xl border px-3 py-2.5 text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    <Square className="h-3.5 w-3.5" />
                    Stop
                  </button>
                ) : null}
              </div>

              {savedNotice ? (
                <div
                  className="rounded-xl bg-emerald-500/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                  data-testid="quicklog-saved-notice"
                >
                  {savedNotice}
                </div>
              ) : null}

              {parsedDraft ? (
                <div
                  className="space-y-3 rounded-xl border bg-[var(--bg-elevated)] p-4"
                  data-testid="quicklog-preview-card"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="rounded bg-[var(--brand-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--brand-soft-text)]">
                        {SPORT_META[parsedDraft.sport].label}
                      </span>
                      <h3 className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                        {parsedDraft.title}
                      </h3>
                    </div>
                    <span className="text-xs tabular-nums text-[var(--text-muted)]">
                      {parsedDraft.date} · {parsedDraft.startTime}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 text-xs">
                    <div>
                      <div className="text-[10px] uppercase text-[var(--text-muted)]">Distance</div>
                      <div className="font-semibold tabular-nums text-[var(--metric-distance)]">
                        {formatDistance(parsedDraft.distanceKm, unit)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-[var(--text-muted)]">Duration</div>
                      <div className="font-semibold tabular-nums text-[var(--text-primary)]">
                        {formatDuration(parsedDraft.durationSec)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-[var(--text-muted)]">Pace / Speed</div>
                      <div className="font-semibold tabular-nums text-[var(--metric-pace)]">
                        {formatPaceOrSpeed(
                          parsedDraft.sport,
                          parsedDraft.distanceKm,
                          parsedDraft.durationSec,
                          unit,
                        ).fullText}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-[var(--text-muted)]">Elevation</div>
                      <div className="font-semibold tabular-nums text-[var(--metric-elev)]">
                        {formatElevation(parsedDraft.elevationGainM, unit)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-[var(--text-muted)]">Avg HR</div>
                      <div className="font-semibold tabular-nums text-[var(--metric-hr)]">
                        {parsedDraft.avgHr} bpm
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-[var(--text-muted)]">Calories</div>
                      <div className="font-semibold tabular-nums text-[var(--metric-calories)]">
                        {parsedDraft.calories} kcal
                      </div>
                    </div>
                  </div>

                  {parsedDraft.gearId ? (
                    <div className="text-xs text-[var(--text-secondary)]">
                      Matched Gear:{' '}
                      <strong className="text-[var(--text-primary)]">
                        {gear.find((g) => g.id === parsedDraft.gearId)?.name ?? parsedDraft.gearId}
                      </strong>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    data-testid="btn-save-parsed-activity"
                    onClick={handleSaveParsedDraft}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--brand-hover)] dark:text-[#04342c]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Save Activity</span>
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {running && streamPreview ? (
            <div className="rounded-xl border bg-[var(--bg-elevated)] p-3 font-mono text-[11px] whitespace-pre-wrap text-[var(--text-muted)]">
              {streamPreview}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
