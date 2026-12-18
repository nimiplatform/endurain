import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  ChevronRight,
  Footprints,
  Mountain,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  Trophy,
  Upload,
  Waves,
} from 'lucide-react';
import {
  computeGearUsage,
  computePeriodSportTotals,
  computePersonalRecords,
  formatDistance,
  formatDistanceValue,
  formatDuration,
  formatDurationCompact,
  formatElevationValue,
  formatFullDate,
  formatPaceOrSpeed,
  getTodayIso,
  SPORT_LIST,
  SPORT_META,
} from '../endurain/metrics';
import type {
  ActivityRecord,
  AthleteProfile,
  DistanceUnit,
  GearItem,
  SportType,
} from '../endurain/types';
import { ElevationSparkline } from './ElevationSparkline';
import { HrZoneBar } from './HrZoneBar';
import { SportBadge } from './SportBadge';

type StatMetricTab = 'distance' | 'time' | 'calories';
type SortMode = 'newest' | 'longest' | 'elevation' | 'calories';

interface ActivitiesViewProps {
  readonly activities: readonly ActivityRecord[];
  readonly gear: readonly GearItem[];
  readonly profile: AthleteProfile;
  readonly unit: DistanceUnit;
  readonly resolvedDark: boolean;
  readonly onAddActivity: () => void;
  readonly onEditActivity: (activity: ActivityRecord) => void;
  readonly onDeleteActivity: (id: string) => void;
  readonly onViewDetail: (activity: ActivityRecord) => void;
  readonly onOpenGpxImport: () => void;
  readonly onJumpToGear: () => void;
  readonly onJumpToAnalytics: () => void;
  readonly onUpdateWeeklyGoal: (goalKm: number) => void;
}

export function ActivitiesView({
  activities,
  gear,
  profile,
  unit,
  resolvedDark,
  onAddActivity,
  onEditActivity,
  onDeleteActivity,
  onViewDetail,
  onOpenGpxImport,
  onJumpToGear,
  onJumpToAnalytics,
  onUpdateWeeklyGoal,
}: ActivitiesViewProps) {
  const [sportFilter, setSportFilter] = useState<'all' | SportType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [statMetric, setStatMetric] = useState<StatMetricTab>('distance');
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState(String(profile.weeklyGoalKm));

  const todayIso = useMemo(() => getTodayIso(), []);
  const gearById = useMemo(() => new Map(gear.map((g) => [g.id, g])), [gear]);

  const periodTotals = useMemo(
    () => computePeriodSportTotals(activities, todayIso),
    [activities, todayIso],
  );

  const activeGearUsages = useMemo(
    () =>
      gear
        .filter((g) => !g.retired)
        .map((g) => computeGearUsage(g, activities))
        .sort((a, b) => b.wearPct - a.wearPct),
    [gear, activities],
  );

  const topPrs = useMemo(
    () => computePersonalRecords(activities, unit).slice(0, 4),
    [activities, unit],
  );

  const totalDistanceAll = useMemo(
    () => activities.reduce((s, a) => s + a.distanceKm, 0),
    [activities],
  );

  const filteredActivities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = activities.filter((act) => {
      if (sportFilter !== 'all' && act.sport !== sportFilter) return false;
      if (!q) return true;
      const gearName = act.gearId ? (gearById.get(act.gearId)?.name ?? '') : '';
      return (
        act.title.toLowerCase().includes(q) ||
        act.location.toLowerCase().includes(q) ||
        act.notes.toLowerCase().includes(q) ||
        SPORT_META[act.sport].label.toLowerCase().includes(q) ||
        gearName.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      switch (sortMode) {
        case 'longest':
          return b.distanceKm - a.distanceKm;
        case 'elevation':
          return b.elevationGainM - a.elevationGainM;
        case 'calories':
          return b.calories - a.calories;
        case 'newest':
        default:
          return b.date.localeCompare(a.date) || b.startTime.localeCompare(a.startTime);
      }
    });
  }, [activities, sportFilter, searchQuery, sortMode, gearById]);

  const weeklyGoalPct = Math.min(
    100,
    Math.round((periodTotals.thisWeek.totalDistanceKm / Math.max(1, profile.weeklyGoalKm)) * 100),
  );

  const formatStatCell = (group: { distanceKm: number; durationSec: number; calories: number }) => {
    if (statMetric === 'distance') return formatDistance(group.distanceKm, unit, 1);
    if (statMetric === 'time') return formatDurationCompact(group.durationSec);
    return `${group.calories.toLocaleString()} kcal`;
  };

  const renderGroupRows = (totals: typeof periodTotals.thisWeek) => {
    const rows = [
      { key: 'cycling', label: 'Cycling', icon: Bike, data: totals.cycling },
      { key: 'running', label: 'Running', icon: Footprints, data: totals.running },
      { key: 'swimming', label: 'Swimming', icon: Waves, data: totals.swimming },
      { key: 'hiking', label: 'Hike & Walk', icon: Mountain, data: totals.hiking },
    ].filter((row) => row.data.distanceKm > 0 || row.data.durationSec > 0);

    if (rows.length === 0) {
      return <p className="text-xs text-[var(--text-muted)]">No activity in this period</p>;
    }
    return (
      <div className="space-y-1.5">
        {rows.map((row) => {
          const Icon = row.icon;
          return (
            <div key={row.key} className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                <Icon className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                {row.label}
              </span>
              <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                {formatStatCell(row.data)}
              </span>
            </div>
          );
        })}
      </div>
    );
  };

  const initials = profile.name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      className="mx-auto grid max-w-7xl grid-cols-1 gap-5 px-4 py-5 lg:grid-cols-[260px_minmax(0,1fr)_280px]"
      data-testid="activities-view"
    >
      {/* Left Rail: Athlete Card, Primary Actions, Quick Stats */}
      <aside className="space-y-4">
        <div className="endurain-card p-5 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#1d9e75] to-[#5dcaa5] text-lg font-bold text-white shadow-sm">
            {initials || 'EN'}
          </div>
          <h2 className="mt-3 text-base font-semibold text-[var(--text-primary)]">
            {profile.name}
          </h2>
          <p className="text-xs text-[var(--text-muted)]">{profile.handle} · Private Local Log</p>
          <div className="mt-4 grid grid-cols-2 divide-x border-t pt-3 text-center">
            <div>
              <div className="text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                {activities.length}
              </div>
              <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                Workouts
              </div>
            </div>
            <div>
              <div className="text-lg font-semibold tabular-nums text-[var(--metric-distance)]">
                {formatDistanceValue(totalDistanceAll, unit, 0)} {unit}
              </div>
              <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                Logged
              </div>
            </div>
          </div>
        </div>

        <div className="endurain-card space-y-2.5 p-3.5">
          <button
            type="button"
            data-testid="btn-add-activity"
            onClick={onAddActivity}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--brand-hover)] dark:text-[#04342c]"
          >
            <Plus className="h-4 w-4" />
            <span>Add activity</span>
          </button>
          <button
            type="button"
            data-testid="btn-import-gpx"
            onClick={onOpenGpxImport}
            className="flex w-full items-center justify-center gap-2 rounded-xl border bg-[var(--bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)]"
          >
            <Upload className="h-4 w-4 text-[var(--brand)]" />
            <span>Import GPX / TCX</span>
          </button>
        </div>

        <div className="endurain-card p-4" data-testid="sidebar-stats">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Stats</h3>
          <div className="mt-2.5 grid grid-cols-3 rounded-lg bg-[var(--bg-elevated)] p-0.5 text-xs font-medium">
            {(['distance', 'time', 'calories'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatMetric(tab)}
                className={`rounded-md py-1 capitalize transition ${
                  statMetric === tab
                    ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                This Week
              </div>
              {renderGroupRows(periodTotals.thisWeek)}
            </div>
            <div className="border-t pt-3">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                This Month
              </div>
              {renderGroupRows(periodTotals.thisMonth)}
            </div>
          </div>
        </div>
      </aside>

      {/* Center Column: Filter Bar + Endurance Activity Feed */}
      <main className="min-w-0 space-y-4">
        <div className="endurain-card space-y-3 p-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="filter-sport-all"
              onClick={() => setSportFilter('all')}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                sportFilter === 'all'
                  ? 'bg-[var(--brand)] text-white dark:text-[#04342c]'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              All ({activities.length})
            </button>
            {SPORT_LIST.map((sport) => {
              const count = activities.filter((a) => a.sport === sport).length;
              const active = sportFilter === sport;
              return (
                <button
                  key={sport}
                  type="button"
                  data-testid={`filter-sport-${sport}`}
                  onClick={() => setSportFilter(sport)}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? 'bg-[var(--brand)] text-white dark:text-[#04342c]'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {SPORT_META[sport].label}
                  {count > 0 ? ` · ${count}` : ''}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                data-testid="activity-search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, location, gear, or notes..."
                className="endurain-input w-full py-1.5 pr-3 pl-9 text-sm"
              />
            </div>
            <select
              data-testid="activity-sort"
              aria-label="Sort activities"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="endurain-input px-3 py-1.5 text-sm"
            >
              <option value="newest">Newest first</option>
              <option value="longest">Longest distance</option>
              <option value="elevation">Highest elevation</option>
              <option value="calories">Most calories</option>
            </select>
          </div>
        </div>

        {filteredActivities.length === 0 ? (
          <div className="endurain-card p-10 text-center" data-testid="empty-activities-state">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              No endurance activities match your current filter.
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Clear your search filter, log a new workout, or import a GPX/TCX file.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredActivities.map((act) => {
              const pace = formatPaceOrSpeed(act.sport, act.distanceKm, act.durationSec, unit);
              const linkedGear = act.gearId ? gearById.get(act.gearId) : undefined;
              const sportColor = SPORT_META[act.sport].color;

              return (
                <article
                  key={act.id}
                  data-testid={`activity-card-${act.id}`}
                  className="endurain-card p-5 transition hover:border-[var(--border-strong)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <SportBadge sport={act.sport} resolvedDark={resolvedDark} />
                        <span className="text-xs uppercase tracking-wide text-[var(--text-muted)]">
                          {formatFullDate(act.date)} · {act.startTime}
                          {act.location ? ` · ${act.location}` : ''}
                        </span>
                        {act.source === 'gpx' || act.source === 'tcx' ? (
                          <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                            {act.source}
                          </span>
                        ) : null}
                        {act.source === 'ai-coach' ? (
                          <span className="rounded bg-[var(--brand-soft)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--brand-soft-text)]">
                            Quick Log
                          </span>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={() => onViewDetail(act)}
                        className="mt-2 block text-left text-lg font-semibold text-[var(--text-primary)] hover:text-[var(--brand)]"
                      >
                        {act.title}
                      </button>

                      {act.notes ? (
                        <p className="mt-1 line-clamp-2 text-sm text-[var(--text-secondary)]">
                          {act.notes}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        data-testid={`btn-edit-activity-${act.id}`}
                        onClick={() => onEditActivity(act)}
                        aria-label={`Edit ${act.title}`}
                        title="Edit activity"
                        className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        data-testid={`btn-delete-activity-${act.id}`}
                        onClick={() => onDeleteActivity(act.id)}
                        aria-label={`Delete ${act.title}`}
                        title="Delete activity"
                        className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-red-500/10 hover:text-red-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Signature Endurain 6-Metric Grid */}
                  <div className="mt-4 grid grid-cols-3 gap-x-4 gap-y-3 border-t pt-3.5 sm:grid-cols-6">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Distance
                      </div>
                      <div className="mt-0.5 text-lg font-semibold tabular-nums text-[var(--metric-distance)]">
                        {formatDistanceValue(act.distanceKm, unit, 2)}{' '}
                        <span className="text-xs font-normal text-[var(--text-muted)]">{unit}</span>
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Time
                      </div>
                      <div className="mt-0.5 text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                        {formatDuration(act.durationSec)}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        {pace.metricLabel}
                      </div>
                      <div className="mt-0.5 text-lg font-semibold tabular-nums text-[var(--metric-pace)]">
                        {pace.value}{' '}
                        <span className="text-[11px] font-normal text-[var(--text-muted)]">
                          {pace.unitLabel}
                        </span>
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Elevation
                      </div>
                      <div className="mt-0.5 text-lg font-semibold tabular-nums text-[var(--metric-elev)]">
                        {formatElevationValue(act.elevationGainM, unit)}{' '}
                        <span className="text-xs font-normal text-[var(--text-muted)]">
                          {unit === 'mi' ? 'ft' : 'm'}
                        </span>
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Avg HR
                      </div>
                      <div className="mt-0.5 text-lg font-semibold tabular-nums text-[var(--metric-hr)]">
                        {act.avgHr}{' '}
                        <span className="text-xs font-normal text-[var(--text-muted)]">bpm</span>
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Calories
                      </div>
                      <div className="mt-0.5 text-lg font-semibold tabular-nums text-[var(--metric-calories)]">
                        {act.calories}{' '}
                        <span className="text-xs font-normal text-[var(--text-muted)]">kcal</span>
                      </div>
                    </div>
                  </div>

                  {/* Mini Elevation SVG Profile + HR Zones */}
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 sm:items-end">
                    <ElevationSparkline
                      profile={act.elevationProfile}
                      unit={unit}
                      color={sportColor}
                      height={52}
                      testId={`elevation-svg-${act.id}`}
                    />
                    <div className="pb-1">
                      <HrZoneBar
                        zones={act.hrZones}
                        testId={`hr-zones-${act.id}`}
                      />
                    </div>
                  </div>

                  {/* Footer: Gear Tag & Detail Trigger */}
                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                    <div>
                      {linkedGear ? (
                        <button
                          type="button"
                          onClick={onJumpToGear}
                          className="inline-flex items-center gap-1.5 rounded-full border bg-[var(--bg-elevated)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--brand)]"
                        >
                          <Tag className="h-3 w-3 text-[var(--brand)]" />
                          <span>{linkedGear.name}</span>
                        </button>
                      ) : (
                        <span className="text-xs text-[var(--text-muted)]">No gear linked</span>
                      )}
                    </div>

                    <button
                      type="button"
                      data-testid={`btn-detail-activity-${act.id}`}
                      onClick={() => onViewDetail(act)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand)] hover:underline"
                    >
                      <span>Activity details</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Right Rail: Weekly Goal, Gear Wear Watch, Personal Records */}
      <aside className="space-y-4">
        <div className="endurain-card p-4" data-testid="weekly-goal-card">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Weekly Goal</h3>
            <button
              type="button"
              onClick={() => {
                setGoalDraft(String(profile.weeklyGoalKm));
                setEditingGoal((prev) => !prev);
              }}
              className="text-xs font-medium text-[var(--brand)] hover:underline"
            >
              {editingGoal ? 'Cancel' : 'Edit'}
            </button>
          </div>

          {editingGoal ? (
            <form
              className="mt-2.5 flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = Number.parseFloat(goalDraft);
                if (Number.isFinite(parsed) && parsed > 0) {
                  onUpdateWeeklyGoal(Math.round(parsed));
                }
                setEditingGoal(false);
              }}
            >
              <input
                type="number"
                min={5}
                max={1000}
                value={goalDraft}
                onChange={(e) => setGoalDraft(e.target.value)}
                aria-label="Weekly goal in kilometers"
                className="endurain-input w-full px-2.5 py-1 text-sm tabular-nums"
              />
              <span className="text-xs text-[var(--text-muted)]">km</span>
              <button
                type="submit"
                className="rounded-lg bg-[var(--brand)] px-2.5 py-1 text-xs font-semibold text-white dark:text-[#04342c]"
              >
                Save
              </button>
            </form>
          ) : (
            <>
              <div className="mt-2.5 flex items-baseline justify-between">
                <span className="text-xs text-[var(--text-secondary)]">All Sports · Weekly</span>
                <span className="text-xs font-semibold tabular-nums text-[var(--brand)]">
                  {weeklyGoalPct}%
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full rounded-full bg-[var(--brand)] transition-all"
                  style={{ width: `${weeklyGoalPct}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs tabular-nums text-[var(--text-muted)]">
                {formatDistance(periodTotals.thisWeek.totalDistanceKm, unit, 1)} /{' '}
                {formatDistance(profile.weeklyGoalKm, unit, 0)}
              </p>
            </>
          )}
        </div>

        <div className="endurain-card p-4" data-testid="gear-watch-card">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Gear Wear Watch</h3>
            <button
              type="button"
              onClick={onJumpToGear}
              className="text-xs font-medium text-[var(--brand)] hover:underline"
            >
              Manage
            </button>
          </div>
          <div className="mt-3 space-y-3">
            {activeGearUsages.slice(0, 3).map((usage) => {
              const barColor =
                usage.status === 'replace-now'
                  ? 'bg-red-500'
                  : usage.status === 'retire-soon'
                    ? 'bg-amber-500'
                    : 'bg-[var(--brand)]';
              return (
                <div key={usage.gear.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {usage.gear.name}
                    </span>
                    {usage.status === 'retire-soon' ? (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                        <AlertTriangle className="h-2.5 w-2.5" />
                        Retire Soon
                      </span>
                    ) : usage.status === 'replace-now' ? (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-600 dark:text-red-400">
                        <AlertTriangle className="h-2.5 w-2.5" />
                        Replace
                      </span>
                    ) : (
                      <span className="shrink-0 text-[11px] tabular-nums text-[var(--text-muted)]">
                        {Math.round(usage.wearPct)}%
                      </span>
                    )}
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{ width: `${Math.min(100, usage.wearPct)}%` }}
                    />
                  </div>
                  <div className="text-[11px] tabular-nums text-[var(--text-muted)]">
                    {formatDistance(usage.totalDistanceKm, unit, 0)} /{' '}
                    {formatDistance(usage.gear.maxDistanceKm, unit, 0)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="endurain-card p-4" data-testid="sidebar-prs-card">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
              <Trophy className="h-4 w-4 text-amber-500" />
              Personal Records
            </h3>
            <button
              type="button"
              onClick={onJumpToAnalytics}
              className="text-xs font-medium text-[var(--brand)] hover:underline"
            >
              All stats
            </button>
          </div>
          <div className="mt-3 space-y-2.5">
            {topPrs.map((pr) => (
              <div key={pr.id} className="flex items-baseline justify-between gap-2 text-xs">
                <span className="text-[var(--text-secondary)]">{pr.label}</span>
                <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                  {pr.valueText}
                </span>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
