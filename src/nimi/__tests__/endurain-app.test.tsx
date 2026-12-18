import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { NimiAppScope } from '@nimiplatform/app-shell';
import App from '../../App';
import { ENDURAIN_STORAGE_KEY } from '../../endurain/storage';
import {
  getActiveNimiOperationCount,
  registerActiveNimiOperation,
  setRequireRuntimeOverride,
} from '../runtime';

describe('Endurain local-first Nimi App UI & transient disconnect safety', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.querySelectorAll('nimi-shell').forEach((el) => el.remove());
    const shell = document.createElement('nimi-shell');
    shell.setAttribute('app-id', 'io.github.nimiplatform.endurain');
    document.body.prepend(shell);
  });

  afterEach(() => {
    cleanup();
    setRequireRuntimeOverride(null);
    document.querySelectorAll('nimi-shell').forEach((el) => el.remove());
  });

  it('opens offline with starter activities, zero intrusive Nimi chrome, and mounts nimi-model-pill only inside AI Coach drawer', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Starter feed renders immediately
    expect(screen.getByTestId('activities-view')).toBeInTheDocument();
    expect(screen.getByText('Morning Threshold 10K Progression')).toBeInTheDocument();

    // Zero <nimi-model-pill> mounted on initial page load
    expect(document.querySelector('nimi-model-pill')).toBeNull();

    // Open on-demand AI Coach drawer -> mounts <nimi-model-pill slot-id="coach">
    await user.click(screen.getByTestId('btn-open-coach'));
    expect(screen.getByTestId('ai-coach-drawer')).toBeInTheDocument();
    const pill = document.querySelector('nimi-model-pill');
    expect(pill).not.toBeNull();
    expect(pill?.getAttribute('slot-id')).toBe('coach');

    // Close drawer -> pill unmounts
    await user.click(screen.getByTestId('btn-close-coach'));
    expect(document.querySelector('nimi-model-pill')).toBeNull();
  });

  it('supports adding an activity linked to gear, switching km/mi, and accumulating gear wear mileage', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Switch to Gear tab to verify initial Retire Soon warning on Saucony shoe
    await user.click(screen.getByTestId('nav-gear'));
    expect(screen.getByTestId('gear-warning-gear-shoe-speed4')).toHaveTextContent('Retire Soon');
    const beforeMileageText = screen.getByTestId('gear-mileage-gear-shoe-speed4').textContent ?? '';

    // Go back to Activities and add a new 15 km run linked to Saucony shoe
    await user.click(screen.getByTestId('nav-activities'));
    await user.click(screen.getByTestId('btn-add-activity'));
    await user.type(screen.getByTestId('input-activity-title'), 'Evening Progression 15K');
    await user.clear(screen.getByTestId('input-activity-distance'));
    await user.type(screen.getByTestId('input-activity-distance'), '15');
    await user.clear(screen.getByTestId('input-activity-duration'));
    await user.type(screen.getByTestId('input-activity-duration'), '1:10:00');
    await user.selectOptions(screen.getByTestId('input-activity-gear'), 'gear-shoe-speed4');
    await user.click(screen.getByTestId('btn-save-activity'));

    expect(screen.getByText('Evening Progression 15K')).toBeInTheDocument();

    // Verify Gear mileage incremented
    await user.click(screen.getByTestId('nav-gear'));
    const afterMileageText = screen.getByTestId('gear-mileage-gear-shoe-speed4').textContent ?? '';
    expect(afterMileageText).not.toBe(beforeMileageText);

    // Toggle unit to miles
    await user.click(screen.getByTestId('unit-mi'));
    expect(screen.getByTestId('gear-mileage-gear-shoe-speed4').textContent).toContain('mi');
  });

  it('imports a GPX route via the client-side parser and saves it to the feed', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByTestId('btn-import-gpx'));
    expect(screen.getByTestId('gpx-import-modal')).toBeInTheDocument();

    await user.click(screen.getByTestId('btn-load-sample-gpx'));
    expect(screen.getByTestId('gpx-preview-card')).toBeInTheDocument();

    await user.click(screen.getByTestId('btn-confirm-gpx-import'));
    expect(screen.queryByTestId('gpx-import-modal')).not.toBeInTheDocument();
    expect(screen.getByText('Mondego Riverside 6K Tempo')).toBeInTheDocument();
  });

  it('parses a quick post-run log via AI Endurance Coach and saves with 1 click', async () => {
    const user = userEvent.setup();
    const scopeController = new AbortController();
    setRequireRuntimeOverride(async () => ({
      ok: true,
      scope: {
        signal: scopeController.signal,
        client: {
          ai: {
            text: {
              streamTurn: async () => ({
                cancel: async () => undefined,
                async *[Symbol.asyncIterator]() {
                  yield {
                    type: 'delta',
                    text: JSON.stringify({
                      title: 'Sunrise Trail 9K',
                      sport: 'trail_run',
                      date: '2026-12-18',
                      startTime: '06:45',
                      distanceKm: 9.0,
                      durationSec: 2940,
                      elevationGainM: 210,
                      avgHr: 152,
                      maxHr: 171,
                      calories: 640,
                      gearId: 'gear-shoe-speed4',
                      notes: 'Felt strong on climbs.',
                    }),
                  };
                  yield { type: 'completed' };
                },
              }),
            },
          },
        },
      } as unknown as NimiAppScope,
    }));

    render(<App />);
    await user.click(screen.getByTestId('btn-open-coach'));
    await user.click(screen.getByTestId('coach-tab-quicklog'));
    await user.type(
      screen.getByTestId('input-quicklog-text'),
      'Sunrise 9km trail run in 49 minutes with 210m gain in Saucony shoes',
    );
    await user.click(screen.getByTestId('btn-run-quicklog'));

    await waitFor(() => {
      expect(screen.getByTestId('quicklog-preview-card')).toBeInTheDocument();
    });
    expect(screen.getByText('Sunrise Trail 9K')).toBeInTheDocument();

    await user.click(screen.getByTestId('btn-save-parsed-activity'));
    await user.click(screen.getByTestId('btn-close-coach'));

    expect(screen.getByText('Sunrise Trail 9K')).toBeInTheDocument();
  });

  it('never clears local workouts or gear on transient nimi:scope-change({ scope: null, retained: true }) while aborting active AI ops', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Add a custom workout first
    await user.click(screen.getByTestId('btn-add-activity'));
    await user.type(screen.getByTestId('input-activity-title'), 'Protected Offline Long Run');
    await user.click(screen.getByTestId('btn-save-activity'));
    expect(screen.getByText('Protected Offline Long Run')).toBeInTheDocument();

    const cancelSpy = vi.fn();
    const unregister = registerActiveNimiOperation(cancelSpy);
    expect(getActiveNimiOperationCount()).toBe(1);

    // Fire transient disconnect event on <nimi-shell>
    const shell = document.querySelector('nimi-shell')!;
    shell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope: null, retained: true, reason: 'transient-disconnect' },
      }),
    );

    // In-flight Nimi operation aborted cleanly, while local workout & localStorage stay intact!
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(getActiveNimiOperationCount()).toBe(0);
    expect(screen.getByText('Protected Offline Long Run')).toBeInTheDocument();
    expect(window.localStorage.getItem(ENDURAIN_STORAGE_KEY)).toContain('Protected Offline Long Run');
    unregister();
  });
});
