import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  createId,
  displayToKm,
  estimateCalories,
  estimateHrZonesFromAvgHr,
  formatDuration,
  formatPaceOrSpeed,
  generateElevationProfile,
  getTodayIso,
  kmToDisplay,
  M_TO_FT,
  parseDurationToSeconds,
  roundTo,
  SPORT_LIST,
  SPORT_META,
} from '../endurain/metrics';
import type {
  ActivityRecord,
  DistanceUnit,
  GearItem,
  SportType,
} from '../endurain/types';

interface ActivityFormModalProps {
  readonly initialActivity?: ActivityRecord | null;
  readonly gear: readonly GearItem[];
  readonly unit: DistanceUnit;
  readonly athleteMaxHr: number;
  readonly onSave: (activity: ActivityRecord) => void;
  readonly onClose: () => void;
}

export function ActivityFormModal({
  initialActivity,
  gear,
  unit,
  athleteMaxHr,
  onSave,
  onClose,
}: ActivityFormModalProps) {
  const isEdit = Boolean(initialActivity);
  const [title, setTitle] = useState(initialActivity?.title ?? '');
  const [sport, setSport] = useState<SportType>(initialActivity?.sport ?? 'run');
  const [date, setDate] = useState(initialActivity?.date ?? getTodayIso());
  const [startTime, setStartTime] = useState(initialActivity?.startTime ?? '07:15');
  const [location, setLocation] = useState(initialActivity?.location ?? '');
  const [distanceInput, setDistanceInput] = useState(
    initialActivity ? String(roundTo(kmToDisplay(initialActivity.distanceKm, unit), 2)) : '10',
  );
  const [durationInput, setDurationInput] = useState(
    initialActivity ? formatDuration(initialActivity.durationSec) : '48:00',
  );
  const [elevationInput, setElevationInput] = useState(
    initialActivity
      ? String(
          unit === 'mi'
            ? Math.round(initialActivity.elevationGainM * M_TO_FT)
            : initialActivity.elevationGainM,
        )
      : '80',
  );
  const [avgHrInput, setAvgHrInput] = useState(String(initialActivity?.avgHr ?? 150));
  const [maxHrInput, setMaxHrInput] = useState(String(initialActivity?.maxHr ?? 172));
  const [caloriesInput, setCaloriesInput] = useState(
    initialActivity ? String(initialActivity.calories) : '',
  );
  const [gearId, setGearId] = useState(initialActivity?.gearId ?? '');
  const [notes, setNotes] = useState(initialActivity?.notes ?? '');
  const [error, setError] = useState<string | null>(null);

  const parsedDistanceKm = useMemo(() => {
    const val = Number.parseFloat(distanceInput);
    if (!Number.isFinite(val) || val <= 0) return 0;
    return roundTo(displayToKm(val, unit), 2);
  }, [distanceInput, unit]);

  const parsedDurationSec = useMemo(
    () => parseDurationToSeconds(durationInput) ?? 0,
    [durationInput],
  );

  const livePace = useMemo(
    () => formatPaceOrSpeed(sport, parsedDistanceKm, parsedDurationSec, unit),
    [sport, parsedDistanceKm, parsedDurationSec, unit],
  );

  const suggestedCalories = useMemo(() => {
    const hr = Number.parseInt(avgHrInput, 10);
    return estimateCalories(
      sport,
      parsedDistanceKm,
      parsedDurationSec,
      Number.isFinite(hr) ? hr : 148,
    );
  }, [sport, parsedDistanceKm, parsedDurationSec, avgHrInput]);

  const sortedGear = useMemo(
    () => [...gear].sort((a, b) => Number(a.retired) - Number(b.retired)),
    [gear],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter an activity title.');
      return;
    }
    if (parsedDistanceKm <= 0) {
      setError('Distance must be greater than 0.');
      return;
    }
    if (parsedDurationSec <= 0) {
      setError('Enter duration as mm:ss, hh:mm:ss, or total minutes.');
      return;
    }

    const rawElev = Number.parseFloat(elevationInput);
    const elevationGainM =
      Number.isFinite(rawElev) && rawElev >= 0
        ? Math.round(unit === 'mi' ? rawElev / M_TO_FT : rawElev)
        : 0;
    const avgHr = Math.max(
      60,
      Math.min(220, Number.parseInt(avgHrInput, 10) || 148),
    );
    const maxHr = Math.max(
      avgHr,
      Math.min(230, Number.parseInt(maxHrInput, 10) || avgHr + 18),
    );
    const parsedCal = Number.parseInt(caloriesInput, 10);
    const calories =
      Number.isFinite(parsedCal) && parsedCal > 0 ? parsedCal : suggestedCalories;

    const sameElev =
      initialActivity &&
      initialActivity.elevationGainM === elevationGainM &&
      initialActivity.sport === sport;

    const record: ActivityRecord = {
      id: initialActivity?.id ?? createId('act'),
      title: title.trim(),
      sport,
      date,
      startTime: /^\d{2}:\d{2}$/.test(startTime) ? startTime : '07:00',
      location: location.trim(),
      distanceKm: parsedDistanceKm,
      durationSec: parsedDurationSec,
      elevationGainM,
      avgHr,
      maxHr,
      calories,
      hrZones:
        initialActivity && initialActivity.avgHr === avgHr
          ? initialActivity.hrZones
          : estimateHrZonesFromAvgHr(avgHr, athleteMaxHr),
      elevationProfile: sameElev
        ? initialActivity.elevationProfile
        : generateElevationProfile(
            parsedDistanceKm,
            elevationGainM,
            sport,
            Math.round(parsedDistanceKm * 17 + elevationGainM),
          ),
      ...(gearId ? { gearId } : {}),
      notes: notes.trim(),
      source: initialActivity?.source ?? 'manual',
      createdAt: initialActivity?.createdAt ?? new Date().toISOString(),
    };

    onSave(record);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? 'Edit activity' : 'Add activity'}
      data-testid="activity-form-modal"
    >
      <div className="endurain-card max-h-[90vh] w-full max-w-xl overflow-y-auto p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {isEdit ? 'Edit Activity' : 'Log Endurance Activity'}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Auto-calculated {livePace.metricLabel.toLowerCase()}:{' '}
              <strong className="tabular-nums text-[var(--metric-pace)]" data-testid="live-pace-preview">
                {livePace.fullText}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close activity form"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {error ? (
            <div className="rounded-lg bg-red-500/12 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Activity Title *
              </label>
              <input
                type="text"
                data-testid="input-activity-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Morning Tempo 10K"
                className="endurain-input w-full px-3 py-2 text-sm"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Sport
              </label>
              <select
                data-testid="input-activity-sport"
                value={sport}
                onChange={(e) => setSport(e.target.value as SportType)}
                className="endurain-input w-full px-3 py-2 text-sm"
              >
                {SPORT_LIST.map((s) => (
                  <option key={s} value={s}>
                    {SPORT_META[s].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Date
              </label>
              <input
                type="date"
                data-testid="input-activity-date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="endurain-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Start Time
              </label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="endurain-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Location
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Riverfront Loop"
                className="endurain-input w-full px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Distance ({unit}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.05"
                data-testid="input-activity-distance"
                value={distanceInput}
                onChange={(e) => setDistanceInput(e.target.value)}
                className="endurain-input w-full px-3 py-2 text-sm tabular-nums"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Duration (h:mm:ss) *
              </label>
              <input
                type="text"
                data-testid="input-activity-duration"
                value={durationInput}
                onChange={(e) => setDurationInput(e.target.value)}
                placeholder="48:00 or 1:25:00"
                className="endurain-input w-full px-3 py-2 text-sm tabular-nums"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Elev Gain ({unit === 'mi' ? 'ft' : 'm'})
              </label>
              <input
                type="number"
                min="0"
                data-testid="input-activity-elevation"
                value={elevationInput}
                onChange={(e) => setElevationInput(e.target.value)}
                className="endurain-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Avg HR (bpm)
              </label>
              <input
                type="number"
                min="60"
                max="220"
                data-testid="input-activity-avghr"
                value={avgHrInput}
                onChange={(e) => setAvgHrInput(e.target.value)}
                className="endurain-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Max HR (bpm)
              </label>
              <input
                type="number"
                min="70"
                max="230"
                value={maxHrInput}
                onChange={(e) => setMaxHrInput(e.target.value)}
                className="endurain-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Calories (kcal)
              </label>
              <input
                type="number"
                min="0"
                data-testid="input-activity-calories"
                value={caloriesInput}
                onChange={(e) => setCaloriesInput(e.target.value)}
                placeholder={`Auto ~${suggestedCalories}`}
                className="endurain-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Linked Gear (Shoes / Bike / Component)
            </label>
            <select
              data-testid="input-activity-gear"
              value={gearId}
              onChange={(e) => setGearId(e.target.value)}
              className="endurain-input w-full px-3 py-2 text-sm"
            >
              <option value="">— None —</option>
              {sortedGear.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.category}){g.retired ? ' [Retired]' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Workout Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Splits, weather, perceived effort, fueling notes..."
              className="endurain-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="btn-save-activity"
              className="rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--brand-hover)] dark:text-[#04342c]"
            >
              {isEdit ? 'Save Changes' : 'Save Activity'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
