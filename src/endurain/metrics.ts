import type {
  ActivityRecord,
  DistanceUnit,
  GearItem,
  HrZones,
  SportType,
} from './types';

export const KM_TO_MI = 0.621371192;
export const MI_TO_KM = 1 / KM_TO_MI;
export const M_TO_FT = 3.280839895;

export interface SportMetadata {
  readonly id: SportType;
  readonly label: string;
  readonly shortLabel: string;
  readonly group: 'running' | 'cycling' | 'swimming' | 'hiking';
  readonly metricMode: 'pace' | 'speed' | 'swim-pace';
  readonly color: string;
  readonly badgeBgLight: string;
  readonly badgeTextLight: string;
  readonly badgeBgDark: string;
  readonly badgeTextDark: string;
  readonly defaultMet: number;
}

export const SPORT_LIST: readonly SportType[] = [
  'run',
  'trail_run',
  'road_ride',
  'gravel_ride',
  'swim',
  'walk',
  'hike',
];

export const SPORT_META: Record<SportType, SportMetadata> = {
  run: {
    id: 'run',
    label: 'Run',
    shortLabel: 'Run',
    group: 'running',
    metricMode: 'pace',
    color: '#e24b4a',
    badgeBgLight: '#fbe9e8',
    badgeTextLight: '#b42318',
    badgeBgDark: 'rgba(226, 75, 74, 0.2)',
    badgeTextDark: '#fca5a5',
    defaultMet: 9.8,
  },
  trail_run: {
    id: 'trail_run',
    label: 'Trail Run',
    shortLabel: 'Trail',
    group: 'running',
    metricMode: 'pace',
    color: '#ea580c',
    badgeBgLight: '#ffedd5',
    badgeTextLight: '#c2410c',
    badgeBgDark: 'rgba(234, 88, 12, 0.22)',
    badgeTextDark: '#fdba74',
    defaultMet: 10.4,
  },
  road_ride: {
    id: 'road_ride',
    label: 'Road Ride',
    shortLabel: 'Road',
    group: 'cycling',
    metricMode: 'speed',
    color: '#639922',
    badgeBgLight: '#e9f4dc',
    badgeTextLight: '#3f6212',
    badgeBgDark: 'rgba(99, 153, 34, 0.24)',
    badgeTextDark: '#bef264',
    defaultMet: 8.5,
  },
  gravel_ride: {
    id: 'gravel_ride',
    label: 'Gravel Ride',
    shortLabel: 'Gravel',
    group: 'cycling',
    metricMode: 'speed',
    color: '#1d9e75',
    badgeBgLight: '#e1f5ee',
    badgeTextLight: '#0f6e56',
    badgeBgDark: 'rgba(93, 202, 165, 0.2)',
    badgeTextDark: '#6ee0b8',
    defaultMet: 8.8,
  },
  swim: {
    id: 'swim',
    label: 'Swim',
    shortLabel: 'Swim',
    group: 'swimming',
    metricMode: 'swim-pace',
    color: '#378add',
    badgeBgLight: '#e6f1fb',
    badgeTextLight: '#185fa5',
    badgeBgDark: 'rgba(55, 138, 221, 0.22)',
    badgeTextDark: '#93c5fd',
    defaultMet: 8.0,
  },
  walk: {
    id: 'walk',
    label: 'Walk',
    shortLabel: 'Walk',
    group: 'hiking',
    metricMode: 'pace',
    color: '#14b8a6',
    badgeBgLight: '#ccfbf1',
    badgeTextLight: '#0f766e',
    badgeBgDark: 'rgba(20, 184, 166, 0.2)',
    badgeTextDark: '#5eead4',
    defaultMet: 4.3,
  },
  hike: {
    id: 'hike',
    label: 'Hike',
    shortLabel: 'Hike',
    group: 'hiking',
    metricMode: 'pace',
    color: '#ef9f27',
    badgeBgLight: '#faeeda',
    badgeTextLight: '#854f0b',
    badgeBgDark: 'rgba(239, 159, 39, 0.22)',
    badgeTextDark: '#fcd34d',
    defaultMet: 6.5,
  },
};

export const HR_ZONE_COLORS = ['#94a3b8', '#38bdf8', '#22c55e', '#f97316', '#ef4444'] as const;
export const HR_ZONE_LABELS = [
  'Z1 Recovery',
  'Z2 Endurance',
  'Z3 Tempo',
  'Z4 Threshold',
  'Z5 VO2max',
] as const;

export function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function getTodayIso(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function addDaysToIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function getWeekStartIso(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const offset = day === 0 ? -6 : 1 - day; // Monday start
  dt.setUTCDate(dt.getUTCDate() + offset);
  return dt.toISOString().slice(0, 10);
}

export function formatShortDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatFullDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function kmToDisplay(km: number, unit: DistanceUnit): number {
  return unit === 'mi' ? km * KM_TO_MI : km;
}

export function displayToKm(value: number, unit: DistanceUnit): number {
  return unit === 'mi' ? value * MI_TO_KM : value;
}

export function formatDistanceValue(km: number, unit: DistanceUnit, decimals = 2): string {
  const val = kmToDisplay(Math.max(0, km), unit);
  return val.toFixed(decimals);
}

export function formatDistance(km: number, unit: DistanceUnit, decimals = 2): string {
  return `${formatDistanceValue(km, unit, decimals)} ${unit}`;
}

export function formatElevationValue(meters: number, unit: DistanceUnit): string {
  const val = unit === 'mi' ? Math.round(meters * M_TO_FT) : Math.round(meters);
  return String(Math.max(0, val));
}

export function formatElevation(meters: number, unit: DistanceUnit): string {
  return `${formatElevationValue(meters, unit)} ${unit === 'mi' ? 'ft' : 'm'}`;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationCompact(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

export function parseDurationToSeconds(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10) * 60;
  }
  const parts = trimmed.split(':').map((p) => Number.parseInt(p.trim(), 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    return parts[0]! * 60 + parts[1]!;
  }
  if (parts.length === 3) {
    return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  }
  return null;
}

export function computePaceSecPerKm(distanceKm: number, durationSec: number): number | null {
  if (!Number.isFinite(distanceKm) || !Number.isFinite(durationSec) || distanceKm <= 0 || durationSec <= 0) {
    return null;
  }
  return durationSec / distanceKm;
}

export function computeSpeedKmh(distanceKm: number, durationSec: number): number | null {
  if (!Number.isFinite(distanceKm) || !Number.isFinite(durationSec) || distanceKm <= 0 || durationSec <= 0) {
    return null;
  }
  return distanceKm / (durationSec / 3600);
}

export interface FormattedPaceOrSpeed {
  readonly value: string;
  readonly unitLabel: string;
  readonly metricLabel: string;
  readonly fullText: string;
}

export function formatPaceOrSpeed(
  sport: SportType,
  distanceKm: number,
  durationSec: number,
  unit: DistanceUnit,
): FormattedPaceOrSpeed {
  const mode = SPORT_META[sport].metricMode;
  if (distanceKm <= 0 || durationSec <= 0) {
    if (mode === 'speed') {
      return {
        value: '—',
        unitLabel: unit === 'mi' ? 'mph' : 'km/h',
        metricLabel: 'AVG SPEED',
        fullText: '—',
      };
    }
    const unitLabel =
      mode === 'swim-pace'
        ? unit === 'mi'
          ? '/100yd'
          : '/100m'
        : unit === 'mi'
          ? 'min/mi'
          : 'min/km';
    return {
      value: '—',
      unitLabel,
      metricLabel: 'AVG PACE',
      fullText: '—',
    };
  }

  if (mode === 'speed') {
    const kmh = distanceKm / (durationSec / 3600);
    const displaySpeed = unit === 'mi' ? kmh * KM_TO_MI : kmh;
    const unitLabel = unit === 'mi' ? 'mph' : 'km/h';
    const value = displaySpeed.toFixed(1);
    return {
      value,
      unitLabel,
      metricLabel: 'AVG SPEED',
      fullText: `${value} ${unitLabel}`,
    };
  }

  if (mode === 'swim-pace') {
    const meters = distanceKm * 1000;
    const secPer100m = (durationSec / meters) * 100;
    const secPerUnit = unit === 'mi' ? secPer100m * 0.9144 : secPer100m;
    const mins = Math.floor(secPerUnit / 60);
    const secs = Math.round(secPerUnit % 60);
    const normMins = secs === 60 ? mins + 1 : mins;
    const normSecs = secs === 60 ? 0 : secs;
    const value = `${normMins}:${String(normSecs).padStart(2, '0')}`;
    const unitLabel = unit === 'mi' ? '/100yd' : '/100m';
    return {
      value,
      unitLabel,
      metricLabel: 'AVG PACE',
      fullText: `${value} ${unitLabel}`,
    };
  }

  const distanceInUnit = kmToDisplay(distanceKm, unit);
  const secPerUnit = durationSec / distanceInUnit;
  const mins = Math.floor(secPerUnit / 60);
  const secs = Math.round(secPerUnit % 60);
  const normMins = secs === 60 ? mins + 1 : mins;
  const normSecs = secs === 60 ? 0 : secs;
  const value = `${normMins}:${String(normSecs).padStart(2, '0')}`;
  const unitLabel = unit === 'mi' ? 'min/mi' : 'min/km';
  return {
    value,
    unitLabel,
    metricLabel: 'AVG PACE',
    fullText: `${value} ${unitLabel}`,
  };
}

export function estimateCalories(
  sport: SportType,
  distanceKm: number,
  durationSec: number,
  avgHr?: number,
): number {
  const hours = Math.max(0, durationSec) / 3600;
  const met = SPORT_META[sport].defaultMet;
  const bodyMassKg = 70;
  const baseMetKcal = met * bodyMassKg * hours;
  const hrFactor =
    avgHr && avgHr > 80 ? Math.max(0.75, Math.min(1.35, avgHr / 145)) : 1;
  const distBonus = sport === 'run' || sport === 'trail_run' ? distanceKm * 68 : baseMetKcal;
  const blended =
    sport === 'run' || sport === 'trail_run'
      ? baseMetKcal * 0.45 + distBonus * 0.55
      : baseMetKcal;
  return Math.max(20, Math.round(blended * hrFactor));
}

export function classifyHrZoneIndex(hr: number, maxHr = 190): 0 | 1 | 2 | 3 | 4 {
  const safeMax = Math.max(120, maxHr);
  const ratio = hr / safeMax;
  if (ratio < 0.6) return 0;
  if (ratio < 0.7) return 1;
  if (ratio < 0.8) return 2;
  if (ratio < 0.9) return 3;
  return 4;
}

export function normalizeHrZones(raw: readonly number[]): HrZones {
  const clamped = [0, 1, 2, 3, 4].map((i) => {
    const v = raw[i];
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
  });
  const sum = clamped.reduce((a, b) => a + b, 0);
  if (sum <= 0) {
    return [10, 45, 30, 12, 3];
  }
  const scaled = clamped.map((v) => Math.floor((v / sum) * 100));
  let remainder = 100 - scaled.reduce((a, b) => a + b, 0);
  const order = clamped
    .map((v, idx) => ({ idx, frac: (v / sum) * 100 - scaled[idx]! }))
    .sort((a, b) => b.frac - a.frac);
  let cursor = 0;
  while (remainder > 0) {
    const target = order[cursor % 5]!.idx;
    scaled[target]! += 1;
    remainder -= 1;
    cursor += 1;
  }
  return [scaled[0]!, scaled[1]!, scaled[2]!, scaled[3]!, scaled[4]!];
}

export function estimateHrZonesFromAvgHr(avgHr: number, maxHr = 190): HrZones {
  const safeMax = Math.max(140, maxHr);
  const pct = avgHr / safeMax;
  if (pct < 0.62) return [56, 34, 8, 2, 0];
  if (pct < 0.72) return [18, 54, 22, 5, 1];
  if (pct < 0.8) return [8, 26, 44, 18, 4];
  if (pct < 0.88) return [5, 14, 26, 41, 14];
  return [4, 10, 18, 34, 34];
}

export function generateElevationProfile(
  distanceKm: number,
  elevationGainM: number,
  sport: SportType,
  seed = 1,
): number[] {
  const points = 24;
  if (sport === 'swim' || elevationGainM <= 2) {
    return Array.from({ length: points }, () => 12);
  }
  const baseAlt = 45 + ((seed * 37) % 180);
  const amplitude = Math.max(12, elevationGainM * 0.52);
  const profile: number[] = [];
  for (let i = 0; i < points; i += 1) {
    const t = i / (points - 1);
    const primaryClimb = Math.sin(t * Math.PI) * amplitude;
    const secondaryRoll =
      Math.sin(t * Math.PI * (2.5 + (seed % 3)) + seed) * (amplitude * 0.24);
    const micro = Math.cos(t * Math.PI * 5 + seed * 1.7) * Math.min(18, amplitude * 0.1);
    const alt = Math.max(0, Math.round(baseAlt + primaryClimb + secondaryRoll + micro));
    profile.push(alt);
  }
  // Ensure realistic visual variation scaling with distance
  if (distanceKm > 0 && profile.length >= 2) {
    profile[0] = Math.round(baseAlt);
  }
  return profile;
}

export type GearWearStatus = 'good' | 'retire-soon' | 'replace-now';

export interface GearUsageSummary {
  readonly gear: GearItem;
  readonly linkedActivitiesCount: number;
  readonly loggedDistanceKm: number;
  readonly totalDistanceKm: number;
  readonly remainingKm: number;
  readonly wearPct: number;
  readonly status: GearWearStatus;
}

export function computeGearUsage(
  gear: GearItem,
  activities: readonly ActivityRecord[],
): GearUsageSummary {
  const linked = activities.filter((a) => a.gearId === gear.id);
  const loggedDistanceKm = roundTo(
    linked.reduce((sum, a) => sum + Math.max(0, a.distanceKm), 0),
    2,
  );
  const totalDistanceKm = roundTo(Math.max(0, gear.initialDistanceKm) + loggedDistanceKm, 2);
  const safeMax = Math.max(1, gear.maxDistanceKm);
  const wearPct = roundTo((totalDistanceKm / safeMax) * 100, 1);
  const remainingKm = roundTo(Math.max(0, safeMax - totalDistanceKm), 1);

  let status: GearWearStatus = 'good';
  if (wearPct >= 95) {
    status = 'replace-now';
  } else if (wearPct >= 70) {
    status = 'retire-soon';
  }

  return {
    gear,
    linkedActivitiesCount: linked.length,
    loggedDistanceKm,
    totalDistanceKm,
    remainingKm,
    wearPct,
    status,
  };
}

export function computeActivityTrainingLoad(activity: ActivityRecord): number {
  const durationMin = activity.durationSec / 60;
  // Weighted HR zone intensity factor (Z1=1 .. Z5=5)
  const [z1, z2, z3, z4, z5] = activity.hrZones;
  const weightedIntensity = (z1 * 0.7 + z2 * 1.1 + z3 * 1.7 + z4 * 2.5 + z5 * 3.5) / 100;
  return Math.round(durationMin * weightedIntensity);
}

export interface WeeklyBucket {
  readonly weekStart: string;
  readonly weekLabel: string;
  readonly distanceKm: number;
  readonly durationSec: number;
  readonly elevationGainM: number;
  readonly calories: number;
  readonly activityCount: number;
  readonly trainingLoad: number;
  readonly rampPct: number | null;
}

export function computeWeeklySeries(
  activities: readonly ActivityRecord[],
  todayIso: string = getTodayIso(),
  weeks = 8,
): WeeklyBucket[] {
  const currentWeekStart = getWeekStartIso(todayIso);
  const buckets: Omit<WeeklyBucket, 'rampPct'>[] = [];

  for (let i = weeks - 1; i >= 0; i -= 1) {
    const start = addDaysToIso(currentWeekStart, -i * 7);
    const end = addDaysToIso(start, 6);
    const inWeek = activities.filter((a) => a.date >= start && a.date <= end);
    buckets.push({
      weekStart: start,
      weekLabel: formatShortDate(start),
      distanceKm: roundTo(inWeek.reduce((s, a) => s + a.distanceKm, 0), 2),
      durationSec: inWeek.reduce((s, a) => s + a.durationSec, 0),
      elevationGainM: Math.round(inWeek.reduce((s, a) => s + a.elevationGainM, 0)),
      calories: Math.round(inWeek.reduce((s, a) => s + a.calories, 0)),
      activityCount: inWeek.length,
      trainingLoad: inWeek.reduce((s, a) => s + computeActivityTrainingLoad(a), 0),
    });
  }

  return buckets.map((bucket, idx) => {
    if (idx === 0) return { ...bucket, rampPct: null };
    const prevKm = buckets[idx - 1]!.distanceKm;
    if (prevKm <= 0) {
      return { ...bucket, rampPct: bucket.distanceKm > 0 ? 100 : 0 };
    }
    const rampPct = roundTo(((bucket.distanceKm - prevKm) / prevKm) * 100, 1);
    return { ...bucket, rampPct };
  });
}

export interface MonthlyBucket {
  readonly monthKey: string;
  readonly monthLabel: string;
  readonly distanceKm: number;
  readonly durationSec: number;
  readonly elevationGainM: number;
  readonly calories: number;
  readonly activityCount: number;
}

export function computeMonthlySeries(
  activities: readonly ActivityRecord[],
  todayIso: string = getTodayIso(),
  months = 6,
): MonthlyBucket[] {
  const [y, m] = todayIso.split('-').map((n) => Number.parseInt(n, 10));
  const result: MonthlyBucket[] = [];

  for (let i = months - 1; i >= 0; i -= 1) {
    const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1 - i, 1));
    const key = dt.toISOString().slice(0, 7); // YYYY-MM
    const label = dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
    const inMonth = activities.filter((a) => a.date.startsWith(key));
    result.push({
      monthKey: key,
      monthLabel: label,
      distanceKm: roundTo(inMonth.reduce((s, a) => s + a.distanceKm, 0), 2),
      durationSec: inMonth.reduce((s, a) => s + a.durationSec, 0),
      elevationGainM: Math.round(inMonth.reduce((s, a) => s + a.elevationGainM, 0)),
      calories: Math.round(inMonth.reduce((s, a) => s + a.calories, 0)),
      activityCount: inMonth.length,
    });
  }

  return result;
}

export interface SportVolumeSlice {
  readonly sport: SportType;
  readonly label: string;
  readonly color: string;
  readonly distanceKm: number;
  readonly durationSec: number;
  readonly activityCount: number;
  readonly sharePct: number;
}

export function computeSportBreakdown(
  activities: readonly ActivityRecord[],
  todayIso?: string,
  withinDays?: number,
): SportVolumeSlice[] {
  const cutoff =
    todayIso && withinDays ? addDaysToIso(todayIso, -withinDays) : null;
  const scoped = cutoff
    ? activities.filter((a) => a.date >= cutoff)
    : activities;
  const totalKm = scoped.reduce((sum, a) => sum + a.distanceKm, 0);

  const slices: SportVolumeSlice[] = [];
  for (const sport of SPORT_LIST) {
    const matching = scoped.filter((a) => a.sport === sport);
    if (matching.length === 0) continue;
    const distanceKm = roundTo(matching.reduce((s, a) => s + a.distanceKm, 0), 2);
    const durationSec = matching.reduce((s, a) => s + a.durationSec, 0);
    slices.push({
      sport,
      label: SPORT_META[sport].label,
      color: SPORT_META[sport].color,
      distanceKm,
      durationSec,
      activityCount: matching.length,
      sharePct: totalKm > 0 ? roundTo((distanceKm / totalKm) * 100, 1) : 0,
    });
  }

  return slices.sort((a, b) => b.distanceKm - a.distanceKm);
}

export interface PersonalRecordItem {
  readonly id: string;
  readonly label: string;
  readonly category: 'running' | 'cycling' | 'elevation' | 'swimming';
  readonly valueText: string;
  readonly subtext: string;
  readonly activityId: string;
  readonly activityTitle: string;
  readonly date: string;
}

export function computePersonalRecords(
  activities: readonly ActivityRecord[],
  unit: DistanceUnit = 'km',
): PersonalRecordItem[] {
  const records: PersonalRecordItem[] = [];
  const runs = activities.filter(
    (a) => (a.sport === 'run' || a.sport === 'trail_run') && a.distanceKm > 0 && a.durationSec > 0,
  );

  const findFastestRun = (minKm: number, targetKm: number, id: string, label: string) => {
    const eligible = runs.filter((a) => a.distanceKm >= minKm);
    if (eligible.length === 0) return;
    let best = eligible[0]!;
    let bestProjectedSec = (best.durationSec / best.distanceKm) * targetKm;
    for (const candidate of eligible.slice(1)) {
      const projected = (candidate.durationSec / candidate.distanceKm) * targetKm;
      if (projected < bestProjectedSec) {
        best = candidate;
        bestProjectedSec = projected;
      }
    }
    const pace = formatPaceOrSpeed(best.sport, best.distanceKm, best.durationSec, unit);
    records.push({
      id,
      label,
      category: 'running',
      valueText: formatDuration(bestProjectedSec),
      subtext: `${pace.fullText} avg`,
      activityId: best.id,
      activityTitle: best.title,
      date: best.date,
    });
  };

  findFastestRun(4.9, 5, 'pr-5k', 'Fastest 5K');
  findFastestRun(9.9, 10, 'pr-10k', 'Fastest 10K');
  findFastestRun(20.9, 21.0975, 'pr-half', 'Fastest Half Marathon');

  const rides = activities.filter(
    (a) => (a.sport === 'road_ride' || a.sport === 'gravel_ride') && a.distanceKm > 0,
  );
  if (rides.length > 0) {
    const longestRide = [...rides].sort((a, b) => b.distanceKm - a.distanceKm)[0]!;
    const speed = formatPaceOrSpeed(
      longestRide.sport,
      longestRide.distanceKm,
      longestRide.durationSec,
      unit,
    );
    records.push({
      id: 'pr-longest-ride',
      label: 'Longest Ride',
      category: 'cycling',
      valueText: formatDistance(longestRide.distanceKm, unit, 1),
      subtext: `${formatDurationCompact(longestRide.durationSec)} · ${speed.fullText}`,
      activityId: longestRide.id,
      activityTitle: longestRide.title,
      date: longestRide.date,
    });
  }

  if (runs.length > 0) {
    const longestRun = [...runs].sort((a, b) => b.distanceKm - a.distanceKm)[0]!;
    records.push({
      id: 'pr-longest-run',
      label: 'Longest Run',
      category: 'running',
      valueText: formatDistance(longestRun.distanceKm, unit, 1),
      subtext: formatDuration(longestRun.durationSec),
      activityId: longestRun.id,
      activityTitle: longestRun.title,
      date: longestRun.date,
    });
  }

  const climbs = activities.filter((a) => a.elevationGainM > 0);
  if (climbs.length > 0) {
    const biggestClimb = [...climbs].sort((a, b) => b.elevationGainM - a.elevationGainM)[0]!;
    records.push({
      id: 'pr-biggest-climb',
      label: 'Biggest Climb',
      category: 'elevation',
      valueText: formatElevation(biggestClimb.elevationGainM, unit),
      subtext: `${SPORT_META[biggestClimb.sport].label} · ${formatDistance(biggestClimb.distanceKm, unit, 1)}`,
      activityId: biggestClimb.id,
      activityTitle: biggestClimb.title,
      date: biggestClimb.date,
    });
  }

  return records;
}

export type RampRiskLevel = 'safe' | 'caution' | 'high-risk';

export interface TrainingLoadSummary {
  readonly currentWeekKm: number;
  readonly previousWeekKm: number;
  readonly fourWeekAvgKm: number;
  readonly rampRatePct: number;
  readonly rampStatus: RampRiskLevel;
  readonly acuteLoad7d: number;
  readonly chronicWeeklyLoad28d: number;
  readonly acwr: number;
  readonly hrZoneMinutes30d: readonly [number, number, number, number, number];
}

export function computeTrainingLoadSummary(
  activities: readonly ActivityRecord[],
  todayIso: string = getTodayIso(),
): TrainingLoadSummary {
  const weekly = computeWeeklySeries(activities, todayIso, 5);
  const currentWeek = weekly[weekly.length - 1]!;
  const previousWeek = weekly[weekly.length - 2]!;
  const priorFour = weekly.slice(0, 4);
  const fourWeekAvgKm = roundTo(
    priorFour.reduce((s, w) => s + w.distanceKm, 0) / Math.max(1, priorFour.length),
    1,
  );

  let rampRatePct = 0;
  if (previousWeek.distanceKm > 0) {
    rampRatePct = roundTo(
      ((currentWeek.distanceKm - previousWeek.distanceKm) / previousWeek.distanceKm) * 100,
      1,
    );
  } else if (currentWeek.distanceKm > 0) {
    rampRatePct = 100;
  }

  let rampStatus: RampRiskLevel = 'safe';
  if (rampRatePct > 20) {
    rampStatus = 'high-risk';
  } else if (rampRatePct > 10) {
    rampStatus = 'caution';
  }

  const cutoff7 = addDaysToIso(todayIso, -6);
  const cutoff28 = addDaysToIso(todayIso, -27);
  const cutoff30 = addDaysToIso(todayIso, -29);

  const acuteLoad7d = activities
    .filter((a) => a.date >= cutoff7 && a.date <= todayIso)
    .reduce((s, a) => s + computeActivityTrainingLoad(a), 0);

  const totalLoad28d = activities
    .filter((a) => a.date >= cutoff28 && a.date <= todayIso)
    .reduce((s, a) => s + computeActivityTrainingLoad(a), 0);
  const chronicWeeklyLoad28d = Math.round(totalLoad28d / 4);
  const acwr =
    chronicWeeklyLoad28d > 0 ? roundTo(acuteLoad7d / chronicWeeklyLoad28d, 2) : acuteLoad7d > 0 ? 1.0 : 0;

  const zoneMins = [0, 0, 0, 0, 0];
  for (const act of activities) {
    if (act.date < cutoff30 || act.date > todayIso) continue;
    const mins = act.durationSec / 60;
    for (let z = 0; z < 5; z += 1) {
      zoneMins[z]! += (mins * act.hrZones[z]!) / 100;
    }
  }

  return {
    currentWeekKm: currentWeek.distanceKm,
    previousWeekKm: previousWeek.distanceKm,
    fourWeekAvgKm,
    rampRatePct,
    rampStatus,
    acuteLoad7d,
    chronicWeeklyLoad28d,
    acwr,
    hrZoneMinutes30d: [
      Math.round(zoneMins[0]!),
      Math.round(zoneMins[1]!),
      Math.round(zoneMins[2]!),
      Math.round(zoneMins[3]!),
      Math.round(zoneMins[4]!),
    ],
  };
}

export interface SportGroupTotals {
  readonly running: { distanceKm: number; durationSec: number; calories: number };
  readonly cycling: { distanceKm: number; durationSec: number; calories: number };
  readonly swimming: { distanceKm: number; durationSec: number; calories: number };
  readonly hiking: { distanceKm: number; durationSec: number; calories: number };
  readonly totalDistanceKm: number;
  readonly totalDurationSec: number;
  readonly totalCalories: number;
}

function emptyGroupTotals(): SportGroupTotals {
  return {
    running: { distanceKm: 0, durationSec: 0, calories: 0 },
    cycling: { distanceKm: 0, durationSec: 0, calories: 0 },
    swimming: { distanceKm: 0, durationSec: 0, calories: 0 },
    hiking: { distanceKm: 0, durationSec: 0, calories: 0 },
    totalDistanceKm: 0,
    totalDurationSec: 0,
    totalCalories: 0,
  };
}

export function computePeriodSportTotals(
  activities: readonly ActivityRecord[],
  todayIso: string = getTodayIso(),
): { readonly thisWeek: SportGroupTotals; readonly thisMonth: SportGroupTotals } {
  const weekStart = getWeekStartIso(todayIso);
  const monthPrefix = todayIso.slice(0, 7);

  const accumulate = (list: readonly ActivityRecord[]): SportGroupTotals => {
    const totals = emptyGroupTotals();
    for (const act of list) {
      const grp = SPORT_META[act.sport].group;
      totals[grp].distanceKm = roundTo(totals[grp].distanceKm + act.distanceKm, 2);
      totals[grp].durationSec += act.durationSec;
      totals[grp].calories += act.calories;
      (totals as { totalDistanceKm: number }).totalDistanceKm = roundTo(
        totals.totalDistanceKm + act.distanceKm,
        2,
      );
      (totals as { totalDurationSec: number }).totalDurationSec += act.durationSec;
      (totals as { totalCalories: number }).totalCalories += act.calories;
    }
    return totals;
  };

  return {
    thisWeek: accumulate(activities.filter((a) => a.date >= weekStart && a.date <= todayIso)),
    thisMonth: accumulate(activities.filter((a) => a.date.startsWith(monthPrefix))),
  };
}
