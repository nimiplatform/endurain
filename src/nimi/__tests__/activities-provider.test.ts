import { describe, expect, it, vi } from 'vitest';
import type { NimiAppScope, NimiShellElement } from '@nimiplatform/app-shell';
import type { NimiAppIntegrationProvider } from '@nimiplatform/sdk/app';
import { createStarterState } from '../../endurain/starterData';
import {
  attachEndurainActivitiesProvider,
  dispatchEndurainActivitiesOperation,
  ENDURAIN_ACTIVITIES_DISPLAY_NAME,
  ENDURAIN_ACTIVITIES_INTEGRATION_ID,
  ENDURAIN_ACTIVITIES_OPERATIONS,
  ENDURAIN_LIST_RECENT_OP,
  selectRecentActivitiesSnapshot,
  serveEndurainActivitiesScope,
} from '../activities-provider';

describe('io.github.nimiplatform.endurain.activities.v1 integration provider', () => {
  it('declares exact integration metadata and read-only non-retrying operation contract', () => {
    expect(ENDURAIN_ACTIVITIES_INTEGRATION_ID).toBe('io.github.nimiplatform.endurain.activities.v1');
    expect(ENDURAIN_ACTIVITIES_DISPLAY_NAME).toBe('Endurain · Endurance Activities');
    expect(ENDURAIN_ACTIVITIES_OPERATIONS).toHaveLength(1);
    const op = ENDURAIN_ACTIVITIES_OPERATIONS[0]!;
    expect(op.name).toBe(ENDURAIN_LIST_RECENT_OP);
    expect(op.effect).toBe('read');
    expect(op.retryPolicy).toBe('none');
    expect(op.supportsCancel).toBe(false);
  });

  it('selects recent endurance workouts with sport, distanceKm, durationMin, calories, and avgHr', () => {
    const today = '2026-12-18';
    const state = createStarterState(today);

    const allRecent = selectRecentActivitiesSnapshot(state, { withinDays: 30, limit: 10 }, today);
    expect(allRecent.asOfDate).toBe(today);
    expect(allRecent.totalActivitiesReturned).toBe(10);
    expect(allRecent.activities[0]).toMatchObject({
      sport: 'run',
      distanceKm: 10.4,
      avgHr: 166,
      calories: 718,
    });
    expect(allRecent.activities[0]!.durationMin).toBeGreaterThan(44);
    expect(allRecent.summary.totalCalories).toBeGreaterThan(0);

    const ridesOnly = selectRecentActivitiesSnapshot(
      state,
      { withinDays: 30, sport: 'road_ride' },
      today,
    );
    expect(ridesOnly.activities.length).toBeGreaterThanOrEqual(2);
    expect(ridesOnly.activities.every((a) => a.sport === 'road_ride')).toBe(true);
  });

  it('rejects malformed input JSON and unsupported operations', () => {
    const state = createStarterState('2026-12-18');
    expect(() =>
      dispatchEndurainActivitiesOperation(() => state, ENDURAIN_LIST_RECENT_OP, '{bad-json'),
    ).toThrow('ENDURAIN_INVALID_INPUT');
    expect(() =>
      dispatchEndurainActivitiesOperation(() => state, 'activities.delete_all', '{}'),
    ).toThrow('ENDURAIN_UNSUPPORTED_OPERATION');
  });

  it('registers, polls, completes calls, and unregisters cleanly on abort', async () => {
    const today = '2026-12-18';
    const state = createStarterState(today);
    const controller = new AbortController();

    let pollCount = 0;
    const registerProvider = vi.fn().mockResolvedValue({ targetRef: 'target-endurain-1' });
    const completeProvider = vi.fn().mockImplementation(async () => {
      controller.abort();
    });
    const unregisterProvider = vi.fn().mockResolvedValue(undefined);
    const pollProvider = vi.fn().mockImplementation(async () => {
      pollCount += 1;
      if (pollCount === 1) {
        return {
          calls: [
            {
              callId: 'call-1',
              targetRef: 'target-endurain-1',
              operation: ENDURAIN_LIST_RECENT_OP,
              inputJson: JSON.stringify({ limit: 3, withinDays: 14 }),
            },
          ],
        };
      }
      return { calls: [] };
    });

    const mockProvider = {
      registerProvider,
      pollProvider,
      completeProvider,
      unregisterProvider,
    } as unknown as NimiAppIntegrationProvider;

    await serveEndurainActivitiesScope(mockProvider, () => state, controller.signal, {
      todayIso: () => today,
    });

    expect(registerProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        integrationId: 'io.github.nimiplatform.endurain.activities.v1',
        displayName: 'Endurain · Endurance Activities',
      }),
    );
    expect(completeProvider).toHaveBeenCalledTimes(1);
    const completedArg = completeProvider.mock.calls[0]![0] as {
      callId: string;
      resultJson: string;
      errorCode: string;
    };
    expect(completedArg.callId).toBe('call-1');
    expect(completedArg.errorCode).toBe('');
    const decoded = JSON.parse(completedArg.resultJson) as {
      totalActivitiesReturned: number;
      activities: Array<{ distanceKm: number; durationMin: number; calories: number; avgHr: number }>;
    };
    expect(decoded.totalActivitiesReturned).toBe(3);
    expect(decoded.activities[0]!.distanceKm).toBeGreaterThan(0);
    expect(unregisterProvider).toHaveBeenCalledWith({ targetRef: 'target-endurain-1' });
  });

  it('passively attaches to nimi-shell scope changes and unregisters on disconnect', async () => {
    const state = createStarterState('2026-12-18');
    const shell = document.createElement('div') as unknown as NimiShellElement;
    Object.defineProperty(shell, 'scope', { value: null, writable: true });

    const registerProvider = vi.fn().mockResolvedValue({ targetRef: 'target-shell-1' });
    const unregisterProvider = vi.fn().mockResolvedValue(undefined);
    const pollProvider = vi.fn().mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve({ calls: [] }), 20)),
    );
    const completeProvider = vi.fn().mockResolvedValue(undefined);

    const scopeController = new AbortController();
    const fakeScope = {
      signal: scopeController.signal,
      client: {
        integration: {
          registerProvider,
          pollProvider,
          completeProvider,
          unregisterProvider,
        },
      },
    } as unknown as NimiAppScope;

    const detach = attachEndurainActivitiesProvider({
      shell,
      readState: () => state,
    });

    shell.dispatchEvent(
      new CustomEvent('nimi:scope-change', { detail: { scope: fakeScope, reason: 'connected' } }),
    );
    await new Promise((r) => setTimeout(r, 15));
    expect(registerProvider).toHaveBeenCalledTimes(1);

    shell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope: null, retained: true, reason: 'transient-disconnect' },
      }),
    );
    await new Promise((r) => setTimeout(r, 40));
    expect(unregisterProvider).toHaveBeenCalledWith({ targetRef: 'target-shell-1' });
    detach();
  });
});
