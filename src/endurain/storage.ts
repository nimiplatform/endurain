import {
  estimateHrZonesFromAvgHr,
  generateElevationProfile,
  getTodayIso,
  isValidIsoDate,
  normalizeHrZones,
  SPORT_LIST,
} from './metrics';
import { createStarterState } from './starterData';
import type {
  ActivityRecord,
  ActivitySource,
  DistanceUnit,
  EndurainState,
  GearCategory,
  GearItem,
  SportType,
  ThemePreference,
} from './types';

export const ENDURAIN_STORAGE_KEY = 'endurain.nimi.state.v1';

const VALID_SPORTS = new Set<string>(SPORT_LIST);
const VALID_CATEGORIES = new Set<GearCategory>(['shoes', 'bike', 'component']);
const VALID_SOURCES = new Set<ActivitySource>(['manual', 'gpx', 'tcx', 'ai-coach', 'starter']);

function sanitizeActivity(raw: unknown): ActivityRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : null;
  const title = typeof r.title === 'string' && r.title.trim() ? r.title.trim() : null;
  const sport =
    typeof r.sport === 'string' && VALID_SPORTS.has(r.sport)
      ? (r.sport as SportType)
      : 'run';
  if (!id || !title) return null;

  const date =
    typeof r.date === 'string' && isValidIsoDate(r.date) ? r.date : getTodayIso();
  const startTime =
    typeof r.startTime === 'string' && /^\d{2}:\d{2}$/.test(r.startTime)
      ? r.startTime
      : '07:00';
  const distanceKm =
    typeof r.distanceKm === 'number' && Number.isFinite(r.distanceKm) && r.distanceKm >= 0
      ? r.distanceKm
      : 0;
  const durationSec =
    typeof r.durationSec === 'number' && Number.isFinite(r.durationSec) && r.durationSec >= 0
      ? Math.round(r.durationSec)
      : 0;
  const elevationGainM =
    typeof r.elevationGainM === 'number' && Number.isFinite(r.elevationGainM) && r.elevationGainM >= 0
      ? Math.round(r.elevationGainM)
      : 0;
  const avgHr =
    typeof r.avgHr === 'number' && Number.isFinite(r.avgHr) && r.avgHr > 0
      ? Math.round(r.avgHr)
      : 142;
  const maxHr =
    typeof r.maxHr === 'number' && Number.isFinite(r.maxHr) && r.maxHr >= avgHr
      ? Math.round(r.maxHr)
      : Math.min(205, avgHr + 18);
  const calories =
    typeof r.calories === 'number' && Number.isFinite(r.calories) && r.calories >= 0
      ? Math.round(r.calories)
      : 350;

  const hrZones =
    Array.isArray(r.hrZones) && r.hrZones.length === 5
      ? normalizeHrZones(r.hrZones as number[])
      : estimateHrZonesFromAvgHr(avgHr);

  const elevationProfile =
    Array.isArray(r.elevationProfile) &&
    r.elevationProfile.length >= 2 &&
    r.elevationProfile.every((v) => typeof v === 'number' && Number.isFinite(v))
      ? (r.elevationProfile as number[])
      : generateElevationProfile(distanceKm, elevationGainM, sport, id.length);

  const source =
    typeof r.source === 'string' && VALID_SOURCES.has(r.source as ActivitySource)
      ? (r.source as ActivitySource)
      : 'manual';

  return {
    id,
    title,
    sport,
    date,
    startTime,
    location: typeof r.location === 'string' ? r.location : '',
    distanceKm,
    durationSec,
    elevationGainM,
    avgHr,
    maxHr,
    calories,
    hrZones,
    elevationProfile,
    ...(typeof r.gearId === 'string' && r.gearId.trim() ? { gearId: r.gearId.trim() } : {}),
    notes: typeof r.notes === 'string' ? r.notes : '',
    source,
    createdAt:
      typeof r.createdAt === 'string' && r.createdAt.trim()
        ? r.createdAt
        : `${date}T${startTime}:00Z`,
  };
}

function sanitizeGear(raw: unknown): GearItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : null;
  const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim() : null;
  if (!id || !name) return null;

  const category: GearCategory =
    typeof r.category === 'string' && VALID_CATEGORIES.has(r.category as GearCategory)
      ? (r.category as GearCategory)
      : 'shoes';

  return {
    id,
    name,
    brand: typeof r.brand === 'string' ? r.brand.trim() : '',
    category,
    initialDistanceKm:
      typeof r.initialDistanceKm === 'number' &&
      Number.isFinite(r.initialDistanceKm) &&
      r.initialDistanceKm >= 0
        ? r.initialDistanceKm
        : 0,
    maxDistanceKm:
      typeof r.maxDistanceKm === 'number' &&
      Number.isFinite(r.maxDistanceKm) &&
      r.maxDistanceKm > 0
        ? r.maxDistanceKm
        : 600,
    retired: Boolean(r.retired),
    purchaseDate:
      typeof r.purchaseDate === 'string' && isValidIsoDate(r.purchaseDate)
        ? r.purchaseDate
        : getTodayIso(),
    notes: typeof r.notes === 'string' ? r.notes : '',
  };
}

export function validateEndurainState(raw: unknown): EndurainState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.activities) || !Array.isArray(r.gear)) return null;

  const fallback = createStarterState();
  const unit: DistanceUnit = r.unit === 'mi' ? 'mi' : 'km';
  const theme: ThemePreference =
    r.theme === 'light' || r.theme === 'dark' || r.theme === 'system' ? r.theme : 'system';

  const profRaw = r.profile && typeof r.profile === 'object' ? (r.profile as Record<string, unknown>) : {};
  const profile = {
    name: typeof profRaw.name === 'string' && profRaw.name.trim() ? profRaw.name.trim() : fallback.profile.name,
    handle:
      typeof profRaw.handle === 'string' && profRaw.handle.trim()
        ? profRaw.handle.trim()
        : fallback.profile.handle,
    maxHr:
      typeof profRaw.maxHr === 'number' && Number.isFinite(profRaw.maxHr) && profRaw.maxHr >= 120
        ? Math.round(profRaw.maxHr)
        : fallback.profile.maxHr,
    restingHr:
      typeof profRaw.restingHr === 'number' &&
      Number.isFinite(profRaw.restingHr) &&
      profRaw.restingHr >= 30
        ? Math.round(profRaw.restingHr)
        : fallback.profile.restingHr,
    weeklyGoalKm:
      typeof profRaw.weeklyGoalKm === 'number' &&
      Number.isFinite(profRaw.weeklyGoalKm) &&
      profRaw.weeklyGoalKm > 0
        ? Math.round(profRaw.weeklyGoalKm)
        : fallback.profile.weeklyGoalKm,
  };

  const activities = r.activities
    .map(sanitizeActivity)
    .filter((item): item is ActivityRecord => item !== null);
  const gear = r.gear
    .map(sanitizeGear)
    .filter((item): item is GearItem => item !== null);

  return {
    version: 1,
    unit,
    theme,
    profile,
    activities,
    gear,
  };
}

export function loadEndurainState(): EndurainState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createStarterState();
  }
  try {
    const raw = window.localStorage.getItem(ENDURAIN_STORAGE_KEY);
    if (!raw) {
      const starter = createStarterState();
      saveEndurainState(starter);
      return starter;
    }
    const parsed = JSON.parse(raw) as unknown;
    const valid = validateEndurainState(parsed);
    if (valid) return valid;
  } catch {
    // Fall through to fresh starter state.
  }
  const starter = createStarterState();
  saveEndurainState(starter);
  return starter;
}

export function saveEndurainState(state: EndurainState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(ENDURAIN_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota failures gracefully.
  }
}

export function exportEndurainBackupJson(state: EndurainState): string {
  return JSON.stringify(state, null, 2);
}

export function parseEndurainBackupJson(jsonText: string): EndurainState | null {
  try {
    const parsed = JSON.parse(jsonText) as unknown;
    return validateEndurainState(parsed);
  } catch {
    return null;
  }
}
