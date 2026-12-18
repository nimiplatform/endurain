import {
  getNimiShell,
  waitForNimiShell,
  type NimiAppScope,
  type NimiShellElement,
} from '@nimiplatform/app-shell';
import type {
  NimiAppIntegrationProvider,
  NimiIntegrationProviderOperation,
} from '@nimiplatform/sdk/app';
import {
  addDaysToIso,
  formatPaceOrSpeed,
  getTodayIso,
  isValidIsoDate,
  roundTo,
  SPORT_LIST,
} from '../endurain/metrics';
import { loadEndurainState } from '../endurain/storage';
import type { EndurainState, SportType } from '../endurain/types';

export const ENDURAIN_ACTIVITIES_INTEGRATION_ID =
  'io.github.nimiplatform.endurain.activities.v1';
export const ENDURAIN_ACTIVITIES_DISPLAY_NAME = 'Endurain · Endurance Activities';
export const ENDURAIN_LIST_RECENT_OP = 'activities.list_recent';

const VALID_SPORTS = new Set<string>(SPORT_LIST);

export interface ListRecentActivitiesInput {
  readonly limit?: number;
  readonly withinDays?: number;
  readonly sinceDate?: string;
  readonly sport?: SportType;
}

export interface ExportedEnduranceActivity {
  readonly id: string;
  readonly title: string;
  readonly date: string;
  readonly sport: SportType;
  readonly distanceKm: number;
  readonly durationMin: number;
  readonly elevationGainM: number;
  readonly calories: number;
  readonly avgHr: number;
  readonly paceOrSpeed: string;
  readonly gearName: string | null;
}

export interface ListRecentActivitiesOutput {
  readonly asOfDate: string;
  readonly withinDays: number;
  readonly totalActivitiesReturned: number;
  readonly summary: {
    readonly totalDistanceKm: number;
    readonly totalDurationMin: number;
    readonly totalElevationGainM: number;
    readonly totalCalories: number;
  };
  readonly activities: readonly ExportedEnduranceActivity[];
}

const LIST_RECENT_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    limit: { type: 'integer', minimum: 1, maximum: 50 },
    withinDays: { type: 'integer', minimum: 1, maximum: 365 },
    sinceDate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
    sport: { type: 'string', enum: [...SPORT_LIST] },
  },
});

const EXPORTED_ACTIVITY_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    date: { type: 'string' },
    sport: { type: 'string' },
    distanceKm: { type: 'number' },
    durationMin: { type: 'number' },
    elevationGainM: { type: 'integer' },
    calories: { type: 'integer' },
    avgHr: { type: 'integer' },
    paceOrSpeed: { type: 'string' },
    gearName: { type: ['string', 'null'] },
  },
  required: [
    'id',
    'title',
    'date',
    'sport',
    'distanceKm',
    'durationMin',
    'elevationGainM',
    'calories',
    'avgHr',
    'paceOrSpeed',
    'gearName',
  ],
};

const LIST_RECENT_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    asOfDate: { type: 'string' },
    withinDays: { type: 'integer' },
    totalActivitiesReturned: { type: 'integer' },
    summary: {
      type: 'object',
      properties: {
        totalDistanceKm: { type: 'number' },
        totalDurationMin: { type: 'number' },
        totalElevationGainM: { type: 'integer' },
        totalCalories: { type: 'integer' },
      },
      required: [
        'totalDistanceKm',
        'totalDurationMin',
        'totalElevationGainM',
        'totalCalories',
      ],
    },
    activities: { type: 'array', items: EXPORTED_ACTIVITY_SCHEMA },
  },
  required: [
    'asOfDate',
    'withinDays',
    'totalActivitiesReturned',
    'summary',
    'activities',
  ],
});

export const ENDURAIN_ACTIVITIES_OPERATIONS: readonly NimiIntegrationProviderOperation[] =
  Object.freeze([
    {
      name: ENDURAIN_LIST_RECENT_OP,
      displayName: 'List recent endurance activities',
      description:
        'Read recent Endurain endurance workouts including sport, distance (km), duration (min), elevation gain, calories burned, and average heart rate.',
      inputSchemaJson: LIST_RECENT_INPUT_SCHEMA,
      outputSchemaJson: LIST_RECENT_OUTPUT_SCHEMA,
      effect: 'read',
      supportsCancel: false,
      retryPolicy: 'none',
    },
  ]);

export function selectRecentActivitiesSnapshot(
  state: EndurainState,
  input: ListRecentActivitiesInput = {},
  todayIso: string = getTodayIso(),
): ListRecentActivitiesOutput {
  const rawWithinDays =
    typeof input.withinDays === 'number' && Number.isFinite(input.withinDays)
      ? Math.trunc(input.withinDays)
      : 30;
  const withinDays = Math.max(1, Math.min(365, rawWithinDays));

  const rawLimit =
    typeof input.limit === 'number' && Number.isFinite(input.limit)
      ? Math.trunc(input.limit)
      : 20;
  const limit = Math.max(1, Math.min(50, rawLimit));

  const cutoffDate =
    typeof input.sinceDate === 'string' && isValidIsoDate(input.sinceDate)
      ? input.sinceDate
      : addDaysToIso(todayIso, -withinDays);

  const sportFilter =
    typeof input.sport === 'string' && VALID_SPORTS.has(input.sport)
      ? input.sport
      : null;

  const gearById = new Map(state.gear.map((g) => [g.id, g.name]));

  const filtered = [...state.activities]
    .filter((a) => a.date >= cutoffDate && (!sportFilter || a.sport === sportFilter))
    .sort((a, b) => b.date.localeCompare(a.date) || b.startTime.localeCompare(a.startTime))
    .slice(0, limit);

  const activities: ExportedEnduranceActivity[] = filtered.map((a) => ({
    id: a.id,
    title: a.title,
    date: a.date,
    sport: a.sport,
    distanceKm: roundTo(a.distanceKm, 2),
    durationMin: roundTo(a.durationSec / 60, 1),
    elevationGainM: Math.round(a.elevationGainM),
    calories: Math.round(a.calories),
    avgHr: Math.round(a.avgHr),
    paceOrSpeed: formatPaceOrSpeed(a.sport, a.distanceKm, a.durationSec, 'km').fullText,
    gearName: a.gearId ? (gearById.get(a.gearId) ?? null) : null,
  }));

  return {
    asOfDate: todayIso,
    withinDays,
    totalActivitiesReturned: activities.length,
    summary: {
      totalDistanceKm: roundTo(
        activities.reduce((sum, a) => sum + a.distanceKm, 0),
        2,
      ),
      totalDurationMin: roundTo(
        activities.reduce((sum, a) => sum + a.durationMin, 0),
        1,
      ),
      totalElevationGainM: activities.reduce((sum, a) => sum + a.elevationGainM, 0),
      totalCalories: activities.reduce((sum, a) => sum + a.calories, 0),
    },
    activities,
  };
}

export function dispatchEndurainActivitiesOperation(
  readState: () => EndurainState,
  operation: string,
  inputJson: string,
  todayIso: string = getTodayIso(),
): unknown {
  let parsed: unknown = {};
  if (inputJson && inputJson.trim().length > 0) {
    try {
      parsed = JSON.parse(inputJson) as unknown;
    } catch {
      throw new Error('ENDURAIN_INVALID_INPUT');
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('ENDURAIN_INVALID_INPUT');
  }
  const obj = parsed as Record<string, unknown>;

  if (operation === ENDURAIN_LIST_RECENT_OP) {
    return selectRecentActivitiesSnapshot(
      readState(),
      {
        limit: typeof obj.limit === 'number' ? obj.limit : undefined,
        withinDays: typeof obj.withinDays === 'number' ? obj.withinDays : undefined,
        sinceDate: typeof obj.sinceDate === 'string' ? obj.sinceDate : undefined,
        sport:
          typeof obj.sport === 'string' && VALID_SPORTS.has(obj.sport)
            ? (obj.sport as SportType)
            : undefined,
      },
      todayIso,
    );
  }

  throw new Error('ENDURAIN_UNSUPPORTED_OPERATION');
}

export async function serveEndurainActivitiesScope(
  provider: NimiAppIntegrationProvider,
  readState: () => EndurainState,
  signal: AbortSignal,
  options: { readonly todayIso?: () => string } = {},
): Promise<void> {
  const target = await provider.registerProvider({
    integrationId: ENDURAIN_ACTIVITIES_INTEGRATION_ID,
    displayName: ENDURAIN_ACTIVITIES_DISPLAY_NAME,
    skill:
      'Read recent endurance running, cycling, swimming, and hiking workouts from Endurain including sport, distance (km), duration (min), calories burned, elevation gain, and average heart rate.',
    operations: [...ENDURAIN_ACTIVITIES_OPERATIONS],
  });

  try {
    while (!signal.aborted) {
      let batch;
      try {
        batch = await provider.pollProvider({ waitMs: 25000 });
      } catch {
        if (signal.aborted) break;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }

      for (const call of batch.calls) {
        if (signal.aborted) return;
        let resultJson = '';
        let errorCode = '';
        try {
          if (call.targetRef !== target.targetRef) {
            throw new Error('ENDURAIN_TARGET_MISMATCH');
          }
          const payload = dispatchEndurainActivitiesOperation(
            readState,
            call.operation,
            call.inputJson,
            options.todayIso?.() ?? getTodayIso(),
          );
          resultJson = JSON.stringify(payload);
        } catch (cause) {
          resultJson = '';
          errorCode =
            cause instanceof Error && /^ENDURAIN_[A-Z_]+$/.test(cause.message)
              ? cause.message
              : 'ENDURAIN_OPERATION_FAILED';
        }
        if (!signal.aborted) {
          await provider
            .completeProvider({
              callId: call.callId,
              resultJson,
              errorCode,
            })
            .catch(() => undefined);
        }
      }
    }
  } finally {
    await provider
      .unregisterProvider({ targetRef: target.targetRef })
      .catch(() => undefined);
  }
}

/**
 * Passively attaches to `<nimi-shell>` and registers `io.github.nimiplatform.endurain.activities.v1`
 * whenever a connected Runtime scope is active. Unregisters cleanly on disconnect/revoke,
 * renders zero intrusive UI, and never opens Nimi Center automatically.
 */
export function attachEndurainActivitiesProvider(
  options: {
    readonly shell?: NimiShellElement | null;
    readonly readState?: () => EndurainState;
  } = {},
): () => void {
  const readState = options.readState ?? loadEndurainState;
  let disposed = false;
  let activeController: AbortController | null = null;
  let activeScopeRef: NimiAppScope | null = null;
  let boundShell: NimiShellElement | null = null;

  const stopCurrent = (): void => {
    activeController?.abort();
    activeController = null;
    activeScopeRef = null;
  };

  const startForScope = (scope: NimiAppScope | null | undefined): void => {
    if (disposed) return;
    if (!scope || scope.signal.aborted) {
      stopCurrent();
      return;
    }
    if (activeScopeRef === scope) return;
    stopCurrent();

    const candidate = (
      scope.client as { integration?: Partial<NimiAppIntegrationProvider> }
    ).integration;
    if (
      !candidate ||
      typeof candidate.registerProvider !== 'function' ||
      typeof candidate.pollProvider !== 'function' ||
      typeof candidate.completeProvider !== 'function' ||
      typeof candidate.unregisterProvider !== 'function'
    ) {
      return;
    }
    const provider = candidate as NimiAppIntegrationProvider;

    const controller = new AbortController();
    activeController = controller;
    activeScopeRef = scope;

    const onScopeAbort = () => controller.abort();
    scope.signal.addEventListener('abort', onScopeAbort, { once: true });

    void serveEndurainActivitiesScope(provider, readState, controller.signal)
      .catch(() => {
        // Provider unavailable or integration.provide not active on this session.
      })
      .finally(() => {
        scope.signal.removeEventListener('abort', onScopeAbort);
        if (activeController === controller) {
          activeController = null;
          activeScopeRef = null;
        }
      });
  };

  const onScopeChange = (event: Event): void => {
    const detail = (event as CustomEvent<{ scope?: NimiAppScope | null }>).detail;
    startForScope(detail?.scope ?? null);
  };

  const onDisconnected = (): void => {
    stopCurrent();
  };

  const onRevoked = (): void => {
    stopCurrent();
  };

  const bind = (shell: NimiShellElement): void => {
    if (disposed || boundShell === shell) return;
    boundShell = shell;
    shell.addEventListener('nimi:scope-change', onScopeChange);
    shell.addEventListener('nimi:disconnected', onDisconnected);
    shell.addEventListener('nimi:revoked', onRevoked);
    startForScope(shell.scope);
  };

  const immediate = options.shell ?? getNimiShell();
  if (immediate) {
    bind(immediate);
  } else if (typeof document !== 'undefined') {
    void waitForNimiShell({ timeoutMs: 15_000 })
      .then((shell) => bind(shell))
      .catch(() => undefined);
  }

  return () => {
    disposed = true;
    stopCurrent();
    if (boundShell) {
      boundShell.removeEventListener('nimi:scope-change', onScopeChange);
      boundShell.removeEventListener('nimi:disconnected', onDisconnected);
      boundShell.removeEventListener('nimi:revoked', onRevoked);
      boundShell = null;
    }
  };
}
