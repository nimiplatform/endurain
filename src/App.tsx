import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivitiesView } from './components/ActivitiesView';
import { ActivityDetailModal } from './components/ActivityDetailModal';
import { ActivityFormModal } from './components/ActivityFormModal';
import { AiCoachDrawer } from './components/AiCoachDrawer';
import { AnalyticsView } from './components/AnalyticsView';
import { GearView } from './components/GearView';
import { GpxImportModal } from './components/GpxImportModal';
import { TopNav, type ActiveTab } from './components/TopNav';
import { computeGearUsage } from './endurain/metrics';
import { createStarterState } from './endurain/starterData';
import { loadEndurainState, saveEndurainState } from './endurain/storage';
import type {
  ActivityRecord,
  DistanceUnit,
  EndurainState,
  GearItem,
} from './endurain/types';
import { attachEndurainActivitiesProvider } from './nimi/activities-provider';
import { startPassiveNimiLifecycleObserver } from './nimi/runtime';

function resolveIsDark(theme: EndurainState['theme']): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

export function App() {
  const [state, setState] = useState<EndurainState>(() => loadEndurainState());
  const [activeTab, setActiveTab] = useState<ActiveTab>('activities');
  const [coachOpen, setCoachOpen] = useState(false);
  const [gpxModalOpen, setGpxModalOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<ActivityRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [detailActivityId, setDetailActivityId] = useState<string | null>(null);
  const [resolvedDark, setResolvedDark] = useState<boolean>(() => resolveIsDark(state.theme));

  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    saveEndurainState(state);
  }, [state]);

  // Apply light/dark theme to <html>
  useEffect(() => {
    const update = () => {
      const dark = resolveIsDark(state.theme);
      setResolvedDark(dark);
      document.documentElement.classList.toggle('dark', dark);
    };
    update();
    if (state.theme !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return undefined;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, [state.theme]);

  // Passive Nimi lifecycle observer & cross-app activities.v1 provider (zero intrusive UI)
  useEffect(() => {
    const stopLifecycle = startPassiveNimiLifecycleObserver();
    const stopProvider = attachEndurainActivitiesProvider({
      readState: () => stateRef.current,
    });
    return () => {
      stopProvider();
      stopLifecycle();
    };
  }, []);

  // Keyboard Escape closes open dialogs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (formOpen) setFormOpen(false);
      else if (gpxModalOpen) setGpxModalOpen(false);
      else if (detailActivityId) setDetailActivityId(null);
      else if (coachOpen) setCoachOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [formOpen, gpxModalOpen, detailActivityId, coachOpen]);

  const gearAlertCount = useMemo(
    () =>
      state.gear
        .filter((g) => !g.retired)
        .map((g) => computeGearUsage(g, state.activities))
        .filter((u) => u.status === 'retire-soon' || u.status === 'replace-now').length,
    [state.gear, state.activities],
  );

  const detailActivity = useMemo(
    () => (detailActivityId ? state.activities.find((a) => a.id === detailActivityId) ?? null : null),
    [detailActivityId, state.activities],
  );

  const handleUnitChange = (unit: DistanceUnit) => {
    setState((prev) => ({ ...prev, unit }));
  };

  const handleToggleTheme = () => {
    setState((prev) => ({
      ...prev,
      theme: resolveIsDark(prev.theme) ? 'light' : 'dark',
    }));
  };

  const handleSaveActivity = (record: ActivityRecord) => {
    setState((prev) => {
      const exists = prev.activities.some((a) => a.id === record.id);
      const nextActivities = exists
        ? prev.activities.map((a) => (a.id === record.id ? record : a))
        : [record, ...prev.activities];
      return { ...prev, activities: nextActivities };
    });
    setFormOpen(false);
    setEditingActivity(null);
  };

  const handleDeleteActivity = (id: string) => {
    setState((prev) => ({
      ...prev,
      activities: prev.activities.filter((a) => a.id !== id),
    }));
    if (detailActivityId === id) {
      setDetailActivityId(null);
    }
  };

  const handleSaveGear = (item: GearItem) => {
    setState((prev) => {
      const exists = prev.gear.some((g) => g.id === item.id);
      const nextGear = exists
        ? prev.gear.map((g) => (g.id === item.id ? item : g))
        : [item, ...prev.gear];
      return { ...prev, gear: nextGear };
    });
  };

  const handleToggleRetireGear = (id: string) => {
    setState((prev) => ({
      ...prev,
      gear: prev.gear.map((g) => (g.id === id ? { ...g, retired: !g.retired } : g)),
    }));
  };

  const handleDeleteGear = (id: string) => {
    setState((prev) => ({
      ...prev,
      gear: prev.gear.filter((g) => g.id !== id),
      activities: prev.activities.map((a) => {
        if (a.gearId !== id) return a;
        const { gearId: _removed, ...rest } = a;
        return rest;
      }),
    }));
  };

  const handleUpdateWeeklyGoal = (goalKm: number) => {
    setState((prev) => ({
      ...prev,
      profile: { ...prev.profile, weeklyGoalKm: goalKm },
    }));
  };

  return (
    <div className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)]">
      <TopNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        unit={state.unit}
        onUnitChange={handleUnitChange}
        theme={state.theme}
        resolvedDark={resolvedDark}
        onToggleTheme={handleToggleTheme}
        onOpenCoach={() => setCoachOpen(true)}
        gearAlertCount={gearAlertCount}
      />

      {activeTab === 'activities' ? (
        <ActivitiesView
          activities={state.activities}
          gear={state.gear}
          profile={state.profile}
          unit={state.unit}
          resolvedDark={resolvedDark}
          onAddActivity={() => {
            setEditingActivity(null);
            setFormOpen(true);
          }}
          onEditActivity={(act) => {
            setEditingActivity(act);
            setFormOpen(true);
          }}
          onDeleteActivity={handleDeleteActivity}
          onViewDetail={(act) => setDetailActivityId(act.id)}
          onOpenGpxImport={() => setGpxModalOpen(true)}
          onJumpToGear={() => setActiveTab('gear')}
          onJumpToAnalytics={() => setActiveTab('analytics')}
          onUpdateWeeklyGoal={handleUpdateWeeklyGoal}
        />
      ) : null}

      {activeTab === 'analytics' ? (
        <AnalyticsView
          state={state}
          unit={state.unit}
          onSelectActivity={(act) => setDetailActivityId(act.id)}
          onRestoreState={(next) => setState(next)}
          onResetStarter={() => setState(createStarterState())}
          onOpenCoach={() => setCoachOpen(true)}
        />
      ) : null}

      {activeTab === 'gear' ? (
        <GearView
          gear={state.gear}
          activities={state.activities}
          unit={state.unit}
          onSaveGear={handleSaveGear}
          onToggleRetire={handleToggleRetireGear}
          onDeleteGear={handleDeleteGear}
        />
      ) : null}

      {formOpen ? (
        <ActivityFormModal
          initialActivity={editingActivity}
          gear={state.gear}
          unit={state.unit}
          athleteMaxHr={state.profile.maxHr}
          onSave={handleSaveActivity}
          onClose={() => {
            setFormOpen(false);
            setEditingActivity(null);
          }}
        />
      ) : null}

      {gpxModalOpen ? (
        <GpxImportModal
          gear={state.gear}
          unit={state.unit}
          athleteMaxHr={state.profile.maxHr}
          onImport={(record) => {
            handleSaveActivity(record);
            setGpxModalOpen(false);
          }}
          onClose={() => setGpxModalOpen(false)}
        />
      ) : null}

      {detailActivity ? (
        <ActivityDetailModal
          activity={detailActivity}
          allActivities={state.activities}
          gear={state.gear}
          unit={state.unit}
          resolvedDark={resolvedDark}
          onEdit={(act) => {
            setDetailActivityId(null);
            setEditingActivity(act);
            setFormOpen(true);
          }}
          onDelete={handleDeleteActivity}
          onClose={() => setDetailActivityId(null)}
        />
      ) : null}

      <AiCoachDrawer
        open={coachOpen}
        activities={state.activities}
        gear={state.gear}
        unit={state.unit}
        athleteMaxHr={state.profile.maxHr}
        onSaveActivity={(record) => {
          handleSaveActivity(record);
          setActiveTab('activities');
        }}
        onClose={() => setCoachOpen(false)}
      />
    </div>
  );
}

export default App;
