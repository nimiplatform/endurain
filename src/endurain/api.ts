import type {
  EndurainActivity,
  EndurainGear,
  EndurainHealthDailyEntry,
  EndurainLiveSnapshot,
  EndurainUserProfile,
} from './types';

export const ENDURAIN_USER_CONFIRMED_HEADER = 'x-endurain-user-confirmed';

export class EndurainApiError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'EndurainApiError';
    this.statusCode = statusCode;
  }
}

async function requestJson<T>(
  proxyBaseUrl: string,
  endpointPath: string,
  options: {
    readonly method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    readonly body?: unknown;
    readonly userConfirmed?: boolean;
    readonly signal?: AbortSignal;
    readonly fetchImpl?: typeof fetch;
  } = {},
): Promise<T> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const headers: Record<string, string> = { accept: 'application/json' };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.userConfirmed) headers[ENDURAIN_USER_CONFIRMED_HEADER] = 'true';

  const base = proxyBaseUrl.replace(/\/+$/u, '');
  const res = await fetchImpl(`${base}${endpointPath}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    signal: options.signal,
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as { error?: unknown; detail?: unknown } | null;
    const message =
      typeof errBody?.error === 'string'
        ? errBody.error
        : typeof errBody?.detail === 'string'
          ? errBody.detail
          : `Endurain API returned HTTP ${res.status}`;
    throw new EndurainApiError(message, res.status);
  }
  return (await res.json()) as T;
}

function toFinite(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function unwrapList(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) {
    return payload.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
  }
  if (payload && typeof payload === 'object') {
    const rec = payload as Record<string, unknown>;
    const arr = rec.items ?? rec.activities ?? rec.gears ?? rec.data ?? rec.days ?? rec.results;
    if (Array.isArray(arr)) {
      return arr.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
    }
  }
  return [];
}

function parseActivity(raw: Record<string, unknown>): EndurainActivity {
  return {
    id: String(raw.id ?? ''),
    name: typeof raw.name === 'string' && raw.name ? raw.name : 'Workout',
    activityType:
      typeof raw.activity_type === 'string'
        ? raw.activity_type
        : typeof raw.type === 'string'
          ? raw.type
          : 'run',
    startTime:
      typeof raw.start_time === 'string'
        ? raw.start_time
        : typeof raw.start_date === 'string'
          ? raw.start_date
          : '',
    distanceMeters: toFinite(raw.distance) ?? 0,
    durationSeconds: toFinite(raw.total_elapsed_time) ?? toFinite(raw.duration) ?? toFinite(raw.moving_time) ?? 0,
    elevationGainMeters: toFinite(raw.elevation_gain) ?? toFinite(raw.total_ascent),
    averageHr: toFinite(raw.average_hr) ?? toFinite(raw.avg_hr),
    maxHr: toFinite(raw.max_hr),
    calories: toFinite(raw.calories),
    notes: typeof raw.description === 'string' ? raw.description : typeof raw.notes === 'string' ? raw.notes : null,
  };
}

function parseGear(raw: Record<string, unknown>): EndurainGear {
  return {
    id: String(raw.id ?? ''),
    nickname: typeof raw.nickname === 'string' ? raw.nickname : typeof raw.name === 'string' ? raw.name : 'Gear',
    brand: typeof raw.brand === 'string' ? raw.brand : null,
    model: typeof raw.model === 'string' ? raw.model : null,
    gearType: typeof raw.gear_type === 'string' ? raw.gear_type : typeof raw.type === 'string' ? raw.type : 'shoes',
    initialKm: toFinite(raw.initial_kms) ?? toFinite(raw.initial_km) ?? 0,
    totalKm: toFinite(raw.total_kms) ?? toFinite(raw.total_km) ?? toFinite(raw.distance_km) ?? 0,
    isActive: typeof raw.is_active === 'boolean' ? raw.is_active : true,
  };
}

function parseHealthDaily(raw: Record<string, unknown>): EndurainHealthDailyEntry {
  return {
    date: typeof raw.date === 'string' ? raw.date : typeof raw.day === 'string' ? raw.day : '',
    weightKg: toFinite(raw.weight) ?? toFinite(raw.weight_kg),
    sleepMinutes: toFinite(raw.sleep_minutes) ?? toFinite(raw.sleep_duration_minutes),
    steps: toFinite(raw.steps),
    restingHr: toFinite(raw.resting_hr),
    waterMl: toFinite(raw.water_ml) ?? toFinite(raw.water),
  };
}

export async function fetchEndurainLiveSnapshot(
  proxyBaseUrl: string,
  options: { readonly signal?: AbortSignal; readonly fetchImpl?: typeof fetch } = {},
): Promise<EndurainLiveSnapshot> {
  const [profileRaw, activitiesRaw, gearsRaw, healthRaw] = await Promise.all([
    requestJson<Record<string, unknown>>(proxyBaseUrl, '/api/v1/profile', options),
    requestJson<unknown>(proxyBaseUrl, '/api/v1/activities?page_number=1&num_records=30', options),
    requestJson<unknown>(proxyBaseUrl, '/api/v1/gears', options).catch(() => []),
    requestJson<unknown>(proxyBaseUrl, '/api/v1/health/stats/daily', options).catch(() => []),
  ]);

  const profile: EndurainUserProfile = {
    id: typeof profileRaw.id === 'string' || typeof profileRaw.id === 'number' ? profileRaw.id : 'me',
    username: typeof profileRaw.username === 'string' ? profileRaw.username : 'athlete',
    name:
      typeof profileRaw.name === 'string' && profileRaw.name
        ? profileRaw.name
        : typeof profileRaw.username === 'string'
          ? profileRaw.username
          : 'Athlete',
    email: typeof profileRaw.email === 'string' ? profileRaw.email : undefined,
    units: typeof profileRaw.units === 'string' ? profileRaw.units : 'metric',
  };

  return {
    fetchedAt: new Date().toISOString(),
    profile,
    activities: unwrapList(activitiesRaw).map(parseActivity),
    gears: unwrapList(gearsRaw).map(parseGear),
    healthDaily: unwrapList(healthRaw).map(parseHealthDaily),
  };
}

export async function uploadWorkoutFile(
  proxyBaseUrl: string,
  file: { readonly name: string; readonly bytes: Uint8Array; readonly mimeType?: string },
  options: { readonly signal?: AbortSignal; readonly fetchImpl?: typeof fetch } = {},
): Promise<EndurainActivity | Record<string, unknown>> {
  const ext = file.name.toLowerCase();
  if (!ext.endsWith('.fit') && !ext.endsWith('.gpx') && !ext.endsWith('.tcx')) {
    throw new EndurainApiError('Only .fit, .gpx, and .tcx workout files are supported.', 400);
  }
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const form = new FormData();
  const copy = new Uint8Array(file.bytes.byteLength);
  copy.set(file.bytes);
  form.append(
    'file',
    new Blob([copy.buffer], { type: file.mimeType || 'application/octet-stream' }),
    file.name,
  );

  const base = proxyBaseUrl.replace(/\/+$/u, '');
  const res = await fetchImpl(`${base}/api/v1/activities/upload`, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      [ENDURAIN_USER_CONFIRMED_HEADER]: 'true',
    },
    body: form,
    signal: options.signal,
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as { error?: unknown; detail?: unknown } | null;
    throw new EndurainApiError(
      typeof errBody?.error === 'string'
        ? errBody.error
        : typeof errBody?.detail === 'string'
          ? errBody.detail
          : `Upload failed (HTTP ${res.status})`,
      res.status,
    );
  }
  const data = (await res.json()) as Record<string, unknown>;
  return data.id ? parseActivity(data) : data;
}

export async function exportActivityFile(
  proxyBaseUrl: string,
  activityId: string,
  format: 'gpx' | 'tcx' | 'original',
  options: { readonly signal?: AbortSignal; readonly fetchImpl?: typeof fetch } = {},
): Promise<{ readonly bytes: Uint8Array; readonly filename: string; readonly contentType: string }> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const base = proxyBaseUrl.replace(/\/+$/u, '');
  const endpoint =
    format === 'original'
      ? `/api/v1/activities/${encodeURIComponent(activityId)}/file`
      : `/api/v1/activities/${encodeURIComponent(activityId)}/export?format=${format}`;

  const res = await fetchImpl(`${base}${endpoint}`, {
    method: 'GET',
    headers: { accept: 'application/gpx+xml, application/vnd.garmin.tcx+xml, application/octet-stream' },
    signal: options.signal,
  });

  if (!res.ok) {
    throw new EndurainApiError(`Export failed (HTTP ${res.status})`, res.status);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  const ext = format === 'original' ? 'fit' : format;
  return { bytes, filename: `endurain-activity-${activityId}.${ext}`, contentType };
}
