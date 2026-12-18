import { MapPin, Pencil, Tag, Trash2, X } from 'lucide-react';
import {
  computeActivityTrainingLoad,
  computeGearUsage,
  formatDistance,
  formatDuration,
  formatElevation,
  formatFullDate,
  formatPaceOrSpeed,
  SPORT_META,
} from '../endurain/metrics';
import type { ActivityRecord, DistanceUnit, GearItem } from '../endurain/types';
import { ElevationSparkline } from './ElevationSparkline';
import { HrZoneBar } from './HrZoneBar';
import { SportBadge } from './SportBadge';

interface ActivityDetailModalProps {
  readonly activity: ActivityRecord;
  readonly allActivities: readonly ActivityRecord[];
  readonly gear: readonly GearItem[];
  readonly unit: DistanceUnit;
  readonly resolvedDark: boolean;
  readonly onEdit: (activity: ActivityRecord) => void;
  readonly onDelete: (id: string) => void;
  readonly onClose: () => void;
}

export function ActivityDetailModal({
  activity,
  allActivities,
  gear,
  unit,
  resolvedDark,
  onEdit,
  onDelete,
  onClose,
}: ActivityDetailModalProps) {
  const pace = formatPaceOrSpeed(activity.sport, activity.distanceKm, activity.durationSec, unit);
  const trainingLoad = computeActivityTrainingLoad(activity);
  const linkedGear = activity.gearId ? gear.find((g) => g.id === activity.gearId) : undefined;
  const gearUsage = linkedGear ? computeGearUsage(linkedGear, allActivities) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={activity.title}
      data-testid="activity-detail-modal"
    >
      <div className="endurain-card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <SportBadge sport={activity.sport} resolvedDark={resolvedDark} />
              <span className="text-xs uppercase tracking-wide text-[var(--text-muted)]">
                {formatFullDate(activity.date)} · {activity.startTime}
              </span>
              {activity.location ? (
                <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
                  <MapPin className="h-3 w-3" />
                  {activity.location}
                </span>
              ) : null}
            </div>
            <h2 className="mt-2 text-xl font-semibold text-[var(--text-primary)]">
              {activity.title}
            </h2>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onEdit(activity)}
              className="rounded-lg border px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <Pencil className="inline h-3.5 w-3.5 mr-1" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => {
                onDelete(activity.id);
                onClose();
              }}
              className="rounded-lg border px-2.5 py-1.5 text-xs font-medium text-red-500 hover:bg-red-500/10"
            >
              <Trash2 className="inline h-3.5 w-3.5 mr-1" />
              Delete
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close detail"
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Metrics Summary */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-[var(--bg-elevated)] p-3">
            <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">Distance</div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-[var(--metric-distance)]">
              {formatDistance(activity.distanceKm, unit)}
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-elevated)] p-3">
            <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">Duration</div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-[var(--text-primary)]">
              {formatDuration(activity.durationSec)}
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-elevated)] p-3">
            <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
              {pace.metricLabel}
            </div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-[var(--metric-pace)]">
              {pace.fullText}
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-elevated)] p-3">
            <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
              Elevation Gain
            </div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-[var(--metric-elev)]">
              {formatElevation(activity.elevationGainM, unit)}
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-elevated)] p-3">
            <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">Avg / Max HR</div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-[var(--metric-hr)]">
              {activity.avgHr} / {activity.maxHr} bpm
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-elevated)] p-3">
            <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">Calories</div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-[var(--metric-calories)]">
              {activity.calories} kcal
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-elevated)] p-3">
            <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
              Training Load
            </div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-[var(--text-primary)]">
              {trainingLoad} TRIMP
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-elevated)] p-3">
            <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">Source</div>
            <div className="mt-1 text-lg font-semibold uppercase text-[var(--text-secondary)]">
              {activity.source}
            </div>
          </div>
        </div>

        {/* Elevation Profile */}
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Route Elevation Profile
          </h3>
          <ElevationSparkline
            profile={activity.elevationProfile}
            unit={unit}
            color={SPORT_META[activity.sport].color}
            height={110}
            testId="detail-elevation-svg"
          />
        </div>

        {/* Heart Rate Zones Breakdown */}
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Heart Rate Zone Distribution
          </h3>
          <HrZoneBar
            zones={activity.hrZones}
            durationSec={activity.durationSec}
            detailed
            testId="detail-hr-zones"
          />
        </div>

        {/* Linked Gear */}
        {gearUsage ? (
          <div className="mt-5 rounded-xl border bg-[var(--bg-elevated)] p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <Tag className="h-3.5 w-3.5 text-[var(--brand)]" />
                {gearUsage.gear.name}
              </span>
              <span className="tabular-nums text-[var(--text-secondary)]">
                {formatDistance(gearUsage.totalDistanceKm, unit, 0)} /{' '}
                {formatDistance(gearUsage.gear.maxDistanceKm, unit, 0)} ({gearUsage.wearPct}%)
              </span>
            </div>
          </div>
        ) : null}

        {activity.notes ? (
          <div className="mt-5 border-t pt-4">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Notes
            </h3>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{activity.notes}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
