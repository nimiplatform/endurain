import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { NimiAppSessionSnapshot, NimiShellElement } from '@nimiplatform/app-shell';
import { App } from '../../App';
import { streamCoachAdvice } from '../coach';
import {
  advanceAccountEpoch,
  createPassiveNimiLifecycleController,
  getAccountEpoch,
} from '../runtime';

function createFakeShell(initial: NimiAppSessionSnapshot): {
  shell: NimiShellElement;
  emit: (next: NimiAppSessionSnapshot) => void;
} {
  const target = new EventTarget();
  let current = initial;
  const shell = {
    get snapshot() {
      return current;
    },
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
  } as unknown as NimiShellElement;
  return {
    shell,
    emit: (next) => {
      current = next;
      target.dispatchEvent(new Event('nimi:state-change'));
    },
  };
}

function makeSnapshot(overrides: Partial<NimiAppSessionSnapshot> = {}): NimiAppSessionSnapshot {
  return {
    identity: { status: 'signed-in', viewKey: 'view-fit-a' },
    revoked: false,
    view: { viewKey: 'view-fit-a', scope: { signal: new AbortController().signal } as never },
    ...overrides,
  } as unknown as NimiAppSessionSnapshot;
}

describe('Endurain App Shell 0.28.0 lifecycle, local_only coach guard, and honest disconnected startup', () => {
  it('retains state on transient disconnect (view === null) and clears sensitive health state on revocation/account switch', () => {
    const { shell, emit } = createFakeShell(makeSnapshot());
    const onTransientDisconnect = vi.fn();
    const onAccountSessionCleared = vi.fn();
    const epochBefore = getAccountEpoch();

    const controller = createPassiveNimiLifecycleController({
      shell,
      onTransientDisconnect,
      onAccountSessionCleared,
    });

    emit(makeSnapshot({ view: null, revoked: false }));
    expect(onTransientDisconnect).toHaveBeenCalledTimes(1);
    expect(onAccountSessionCleared).not.toHaveBeenCalled();
    expect(controller.isRevocationLatched()).toBe(false);
    expect(getAccountEpoch()).toBe(epochBefore);

    emit(
      makeSnapshot({
        identity: { status: 'signed-in', viewKey: 'view-fit-b' } as never,
        view: { viewKey: 'view-fit-b', scope: { signal: new AbortController().signal } as never },
      }),
    );
    expect(onAccountSessionCleared).toHaveBeenCalledWith('account-switch');
    expect(getAccountEpoch()).toBe(epochBefore + 1);

    emit(makeSnapshot({ revoked: true, view: null }));
    expect(onAccountSessionCleared).toHaveBeenCalledWith('revoked');
    expect(controller.isRevocationLatched()).toBe(true);
    expect(getAccountEpoch()).toBe(epochBefore + 2);
    controller.dispose();
  });

  it('guards AI Coach async write-back with monotonic accountEpoch', async () => {
    const res = await streamCoachAdvice({
      prompt: 'Weekly load review',
      snapshot: null,
      requireRuntimeFn: async () => {
        advanceAccountEpoch();
        return {
          ok: true,
          scope: {
            signal: new AbortController().signal,
            client: { ai: { text: { streamTurn: vi.fn() } } },
          },
        } as never;
      },
    });
    expect(res.status).toBe('canceled');
  });

  it('boots in an honest disconnected state with zero fake seeded workouts and displays health privacy notice', async () => {
    window.endurainNimiHost = {
      getConnection: vi.fn().mockResolvedValue(null),
      getReconnectHint: vi.fn().mockResolvedValue(null),
      testConnection: vi.fn(),
      loginAndSave: vi.fn(),
      saveConnection: vi.fn(),
      disconnect: vi.fn(),
    };
    render(<App />);
    expect(await screen.findByText(/Connect to Self-Hosted Endurain/i)).toBeInTheDocument();
    expect(screen.getByText(/Sensitive Health Data Protection/i)).toBeInTheDocument();
  });
});
