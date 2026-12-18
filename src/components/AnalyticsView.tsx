import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  Flame,
  Mountain,
  RotateCcw,
  Trophy,
  Upload,
} from 'lucide-react';
import {
  computeMonthlySeries,
  computePersonalRecords,
  computeSportBreakdown,
  computeTrainingLoadSummary,
  computeWeeklySeries,
  formatDistance,
  formatDistanceValue,
  formatDurationCompact,
  formatElevation,
  formatFullDate,
  getTodayIso,
  HR_ZONE_COLORS,
  HR_ZONE_LABELS,
} from '../endurain/metrics';
import { exportEndurainBackupJson, parseEndurainBackupJson } from '../endurain/storage';
import type { ActivityRecord, DistanceUnit, EndurainState } from '../endurain/types';

interface AnalyticsViewProps {
  readonly state: EndurainState;
  readonly unit: DistanceUnit;
  readonly onSelectActivity: (activity: ActivityRecord) => void;
  readonly onRestoreState: (nextState: EndurainState) => void;
  readonly onResetStarter: () => void;
  readonly onOpenCoach: () => void;
}

export function AnalyticsView({
  state,
  unit,
  onSelectActivity,
  onRestoreState,
  onResetStarter,
  onOpenCoach,
}: AnalyticsViewProps) {
  const [chartScale, setChartScale] = useState<'weekly' | 'monthly'>('weekly');
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const todayIso = useMemo(() => getTodayIso(), []);
  const weekly = useMemo(
    () => computeWeeklySeries(state.activities, todayIso, 8),
    [state.activities, todayIso],
  );
  const monthly = useMemo(
    () => computeMonthlySeries(state.activities, todayIso, 6),
    [state.activities, todayIso],
  );
  const sportSlices = useMemo(
    () => computeSportBreakdown(state.activities),
    [state.activities],
  );
  const prs = useMemo(
    () => computePersonalRecords(state.activities, unit),
    [state.activities, unit],
  );
  const load = useMemo(
    () => computeTrainingLoadSummary(state.activities, todayIso),
    [state.activities, todayIso],
  );

  const last30Stats = useMemo(() => {
    const recent4 = weekly.slice(-4);
    return {
      distanceKm: recent4.reduce((s, w) => s + w.distanceKm, 0),
      elevationM: recent4.reduce((s, w) => s + w.elevationGainM, 0),
      durationSec: recent4.reduce((s, w) => s + w.durationSec, 0),
      calories: recent4.reduce((s, w) => s + w.calories, 0),
    };
  }, [weekly]);

  const activeBars =
    chartScale === 'weekly'
      ? weekly.map((w) => ({
          key: w.weekStart,
          label: w.weekLabel,
          distanceKm: w.distanceKm,
          count: w.activityCount,
        }))
      : monthly.map((m) => ({
          key: m.monthKey,
          label: m.monthLabel,
          distanceKm: m.distanceKm,
          count: m.activityCount,
        }));

  const maxBarKm = Math.max(10, ...activeBars.map((b) => b.distanceKm));

  // SVG Donut math
  const donutRadius = 56;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const totalSportKm = sportSlices.reduce((s, sl) => s + sl.distanceKm, 0);

  const totalHrZoneMin = Math.max(
    1,
    load.hrZoneMinutes30d.reduce((a, b) => a + b, 0),
  );

  const handleExport = () => {
    const json = exportEndurainBackupJson(state);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `endurain-backup-${todayIso}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMessage('Exported local Endurain backup JSON.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseEndurainBackupJson(text);
    if (!parsed) {
      setBackupMessage('Invalid backup JSON file.');
      return;
    }
    onRestoreState(parsed);
    setBackupMessage(`Restored ${parsed.activities.length} activities and ${parsed.gear.length} gear items.`);
  };

  const rampBadgeStyle =
    load.rampStatus === 'high-risk'
      ? 'bg-red-500/15 text-red-600 dark:text-red-400'
      : load.rampStatus === 'caution'
        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400';

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-5" data-testid="analytics-view">
      {/* KPI Header Cards */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="endurain-card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>This Week</span>
            <Activity className="h-4 w-4 text-[var(--brand)]" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--metric-distance)]">
            {formatDistance(load.currentWeekKm, unit, 1)}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-xs">
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${rampBadgeStyle}`}>
              {load.rampRatePct > 0 ? '+' : ''}
              {load.rampRatePct}% vs last wk
            </span>
          </div>
        </div>

        <div className="endurain-card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Last 4 Weeks</span>
            <Flame className="h-4 w-4 text-[var(--metric-calories)]" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {formatDistance(last30Stats.distanceKm, unit, 1)}
          </div>
          <p className="mt-1 text-xs tabular-nums text-[var(--text-muted)]">
            {formatDurationCompact(last30Stats.durationSec)} · {last30Stats.calories.toLocaleString()} kcal
          </p>
        </div>

        <div className="endurain-card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>4-Week Climb</span>
            <Mountain className="h-4 w-4 text-[var(--metric-elev)]" />
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--metric-elev)]">
            {formatElevation(last30Stats.elevationM, unit)}
          </div>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Avg {formatDistance(load.fourWeekAvgKm, unit, 1)} / week
          </p>
        </div>

        <div className="endurain-card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Acute:Chronic Ratio</span>
            {load.rampStatus === 'safe' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-500" />
            )}
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {load.acwr.toFixed(2)}
          </div>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            7d load {load.acuteLoad7d} · 28d avg {load.chronicWeeklyLoad28d}
          </p>
        </div>
      </div>

      {/* Charts Row: Weekly/Monthly Distance Bar Chart + Sport Volume Donut */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="endurain-card p-5 lg:col-span-2" data-testid="analytics-distance-chart">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                {chartScale === 'weekly' ? 'Weekly Distance Trend' : 'Monthly Distance Trend'}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {chartScale === 'weekly'
                  ? 'Last 8 calendar weeks across all endurance sports'
                  : 'Last 6 months cumulative endurance distance'}
              </p>
            </div>
            <div className="flex rounded-lg border bg-[var(--bg-elevated)] p-0.5 text-xs font-medium">
              <button
                type="button"
                data-testid="btn-chart-weekly"
                onClick={() => setChartScale('weekly')}
                className={`rounded-md px-2.5 py-1 transition ${
                  chartScale === 'weekly'
                    ? 'bg-[var(--brand)] text-white dark:text-[#04342c]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Weekly
              </button>
              <button
                type="button"
                data-testid="btn-chart-monthly"
                onClick={() => setChartScale('monthly')}
                className={`rounded-md px-2.5 py-1 transition ${
                  chartScale === 'monthly'
                    ? 'bg-[var(--brand)] text-white dark:text-[#04342c]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Monthly
              </button>
            </div>
          </div>

          <div className="mt-5">
            <svg
              viewBox="0 0 560 210"
              className="h-52 w-full overflow-visible"
              role="img"
              aria-label={`${chartScale} distance bar chart`}
            >
              {[0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = 175 - ratio * 150;
                return (
                  <g key={ratio}>
                    <line
                      x1="0"
                      y1={y}
                      x2="560"
                      y2={y}
                      stroke="currentColor"
                      className="text-[var(--border-subtle)]"
                      strokeDasharray="3 3"
                    />
                  </g>
                );
              })}

              {activeBars.map((bar, idx) => {
                const colWidth = 560 / activeBars.length;
                const barWidth = Math.min(44, colWidth * 0.58);
                const x = idx * colWidth + (colWidth - barWidth) / 2;
                const barH = Math.max(bar.distanceKm > 0 ? 6 : 2, (bar.distanceKm / maxBarKm) * 148);
                const y = 175 - barH;
                const isLatest = idx === activeBars.length - 1;
                return (
                  <g key={bar.key}>
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barH}
                      rx={6}
                      fill={isLatest ? '#1d9e75' : '#5dcaa5'}
                      opacity={isLatest ? 1 : 0.72}
                    />
                    <text
                      x={x + barWidth / 2}
                      y={y - 6}
                      textAnchor="middle"
                      fontSize="10"
                      fill="currentColor"
                      className="fill-[var(--text-secondary)] tabular-nums"
                    >
                      {bar.distanceKm > 0 ? formatDistanceValue(bar.distanceKm, unit, 0) : '0'}
                    </text>
                    <text
                      x={x + barWidth / 2}
                      y="196"
                      textAnchor="middle"
                      fontSize="10"
                      fill="currentColor"
                      className="fill-[var(--text-muted)]"
                    >
                      {bar.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Sport Volume Donut Chart */}
        <div className="endurain-card p-5" data-testid="analytics-sport-donut">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Volume by Sport
          </h2>
          <p className="text-xs text-[var(--text-muted)]">Share of all logged distance</p>

          <div className="mt-4 flex flex-col items-center">
            <div className="relative h-40 w-40">
              <svg viewBox="0 0 150 150" className="h-full w-full -rotate-90" role="img" aria-label="Training volume by sport donut chart">
                <circle
                  cx="75"
                  cy="75"
                  r={donutRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="18"
                  className="text-[var(--bg-subtle)]"
                />
                {(() => {
                  let offset = 0;
                  return sportSlices.map((slice) => {
                    const segLen =
                      totalSportKm > 0
                        ? (slice.distanceKm / totalSportKm) * donutCircumference
                        : 0;
                    const dashArray = `${segLen} ${donutCircumference - segLen}`;
                    const currentOffset = -offset;
                    offset += segLen;
                    return (
                      <circle
                        key={slice.sport}
                        cx="75"
                        cy="75"
                        r={donutRadius}
                        fill="none"
                        stroke={slice.color}
                        strokeWidth="18"
                        strokeDasharray={dashArray}
                        strokeDashoffset={currentOffset}
                      />
                    );
                  });
                })()}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-lg font-bold tabular-nums text-[var(--text-primary)]">
                  {formatDistanceValue(totalSportKm, unit, 0)}
                </span>
                <span className="text-[11px] uppercase text-[var(--text-muted)]">
                  total {unit}
                </span>
              </div>
            </div>

            <div className="mt-4 w-full space-y-2">
              {sportSlices.map((slice) => (
                <div key={slice.sport} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-[var(--text-secondary)]">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: slice.color }}
                    />
                    <span>{slice.label}</span>
                    <span className="text-[var(--text-muted)]">({slice.activityCount})</span>
                  </span>
                  <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                    {formatDistance(slice.distanceKm, unit, 1)}{' '}
                    <span className="font-normal text-[var(--text-muted)]">({slice.sharePct}%)</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Personal Records + Training Load & HR Zone Summary */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="endurain-card p-5" data-testid="analytics-prs">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
              <Trophy className="h-4 w-4 text-amber-500" />
              Personal Records
            </h2>
            <span className="text-xs text-[var(--text-muted)]">Click record to inspect</span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {prs.map((pr) => {
              const act = state.activities.find((a) => a.id === pr.activityId);
              return (
                <button
                  key={pr.id}
                  type="button"
                  onClick={() => act && onSelectActivity(act)}
                  className="rounded-xl border bg-[var(--bg-elevated)] p-3.5 text-left transition hover:border-[var(--brand)]"
                >
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {pr.label}
                  </div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-[var(--brand)]">
                    {pr.valueText}
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--text-secondary)]">{pr.subtext}</div>
                  <div className="mt-1.5 truncate text-[11px] text-[var(--text-muted)]">
                    {pr.activityTitle} · {formatFullDate(pr.date)}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="endurain-card p-5" data-testid="analytics-training-load">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Training Load &amp; 30-Day HR Zones
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                10% weekly mileage ramp guardrail &amp; intensity polarization
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenCoach}
              className="rounded-lg bg-[var(--brand-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--brand-soft-text)] hover:opacity-90"
            >
              Ask AI Coach
            </button>
          </div>

          <div className="mt-4 rounded-xl border bg-[var(--bg-elevated)] p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                10% Rule Ramp Check
              </span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${rampBadgeStyle}`}>
                {load.rampStatus === 'safe'
                  ? 'Safe'
                  : load.rampStatus === 'caution'
                    ? 'Caution (>10%)'
                    : 'High Risk (>20%)'}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
              Current week: <strong>{formatDistance(load.currentWeekKm, unit, 1)}</strong> vs prior
              week <strong>{formatDistance(load.previousWeekKm, unit, 1)}</strong> (
              {load.rampRatePct > 0 ? '+' : ''}
              {load.rampRatePct}%). Keeping week-over-week jumps within +10% helps prevent overuse
              injuries.
            </p>
          </div>

          <div className="mt-4 space-y-2.5">
            {load.hrZoneMinutes30d.map((mins, idx) => {
              const pct = Math.round((mins / totalHrZoneMin) * 100);
              return (
                <div key={HR_ZONE_LABELS[idx]} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-[var(--text-secondary)]">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: HR_ZONE_COLORS[idx] }}
                      />
                      {HR_ZONE_LABELS[idx]}
                    </span>
                    <span className="tabular-nums text-[var(--text-primary)]">
                      {mins} min ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: HR_ZONE_COLORS[idx],
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Backup & Restore Footer */}
      <div className="endurain-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Local Backup &amp; Restore
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            {backupMessage ?? 'All Endurain data is stored privately in your browser localStorage.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <Upload className="h-3.5 w-3.5" />
            Restore JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="sr-only"
          />

          <button
            type="button"
            onClick={() => {
              onResetStarter();
              setBackupMessage('Restored starter endurance dataset.');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo Data
          </button>
        </div>
      </div>
    </div>
  );
}
