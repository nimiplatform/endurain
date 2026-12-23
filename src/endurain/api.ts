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

function metersToKm(meters: number): number {
  return Math.round((meters / 1000) * 100) / 100;
}

function parseGear(raw: Record<string, unknown>): EndurainGear {
  const initialMeters = toFinite(raw.initial_distance);
  const totalMeters = toFinite(raw.total_distance);
  const initialKm = initialMeters !== null ? metersToKm(initialMeters) : 0;
  const totalKm = totalMeters !== null ? metersToKm(totalMeters) : initialKm;

  return {
    id: String(raw.id ?? ''),
    nickname: typeof raw.nickname === 'string' ? raw.nickname : 'Gear',
    brand: typeof raw.brand === 'string' ? raw.brand : null,
    model: typeof raw.model === 'string' ? raw.model : null,
    gearType: typeof raw.gear_type === 'string' ? raw.gear_type : 'shoes',
    initialKm,
    totalKm,
    isActive: typeof raw.active === 'boolean' ? raw.active : true,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function parseHealthDashboard(payload: unknown): EndurainHealthDailyEntry[] {
  const root = asRecord(payload);
  if (!root) return [];

  const sleep = asRecord(root.sleep);
  const weight = asRecord(root.weight);
  const stepsObj = asRecord(root.steps);
  const water = asRecord(root.water);

  const sleepSeconds = sleep ? toFinite(sleep.total_sleep_seconds) : null;
  const sleepMinutes = sleepSeconds !== null ? Math.round(sleepSeconds / 60) : null;
  const restingHr = sleep ? toFinite(sleep.resting_heart_rate) : null;
  const weightKg = weight ? toFinite(weight.weight_kg) : null;
  const steps = stepsObj ? toFinite(stepsObj.steps) : null;
  const waterMl = water ? toFinite(water.amount_ml) : null;

  if (
    weightKg === null &&
    sleepMinutes === null &&
    steps === null &&
    restingHr === null &&
    waterMl === null
  ) {
    return [];
  }

  return [
    {
      date: new Date().toISOString().slice(0, 10),
      weightKg,
      sleepMinutes,
      steps,
      restingHr,
      waterMl,
    },
  ];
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
    healthDaily: parseHealthDashboard(healthRaw),
  };
}

async function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new Error('Aborted');
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason instanceof Error ? signal.reason : new Error('Aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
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
  const isAsyncJob = res.status === 202 || typeof data.kind === 'string';
  if (!isAsyncJob) {
    return typeof data.id === 'string' && typeof data.activity_type === 'string'
      ? parseActivity(data)
      : data;
  }

  const contentLocation = res.headers.get('content-location')?.trim() ?? '';
  const jobId = typeof data.id === 'string' ? data.id.trim() : '';
  const jobEndpoint =
    contentLocation.startsWith('/api/v1/jobs/')
      ? contentLocation
      : jobId
        ? `/api/v1/jobs/${encodeURIComponent(jobId)}`
        : '';

  let latestJob = data;
  if (jobEndpoint) {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const status = typeof latestJob.status === 'string' ? latestJob.status.toLowerCase() : '';
      if (status === 'succeeded' || status === 'failed') break;
      await sleepWithAbort(500, options.signal);
      latestJob = await requestJson<Record<string, unknown>>(proxyBaseUrl, jobEndpoint, {
        signal: options.signal,
        fetchImpl,
      });
    }
  }

  const finalStatus = typeof latestJob.status === 'string' ? latestJob.status.toLowerCase() : '';
  if (finalStatus === 'failed') {
    const code = typeof latestJob.error_code === 'string' ? latestJob.error_code : 'unknown_error';
    throw new EndurainApiError(`Endurain workout ingestion failed (${code}).`, 422);
  }

  const activityIds = Array.isArray(latestJob.activity_ids)
    ? latestJob.activity_ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : [];
  if (activityIds.length > 0) {
    const created = await requestJson<Record<string, unknown>>(
      proxyBaseUrl,
      `/api/v1/activities/${encodeURIComponent(activityIds[0]!)}`,
      { signal: options.signal, fetchImpl },
    );
    return parseActivity(created);
  }

  return latestJob;
}

function extractFilenameFromContentDisposition(header: string | null): string | null {
  if (!header) return null;
  const match = /filename="?([^";\r\n]+)"?/iu.exec(header);
  return match?.[1]?.trim() || null;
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
  const fromHeader = extractFilenameFromContentDisposition(res.headers.get('content-disposition'));
  const ext =
    format !== 'original'
      ? format
      : contentType.includes('gpx')
        ? 'gpx'
        : contentType.includes('tcx')
          ? 'tcx'
          : 'fit';
  return {
    bytes,
    filename: fromHeader ?? `endurain-activity-${activityId}.${ext}`,
    contentType,
  };
}
