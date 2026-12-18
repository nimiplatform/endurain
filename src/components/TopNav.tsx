import {
  Activity,
  BarChart3,
  Moon,
  Sparkles,
  Sun,
  Wrench,
} from 'lucide-react';
import type { DistanceUnit, ThemePreference } from '../endurain/types';

export type ActiveTab = 'activities' | 'analytics' | 'gear';

interface TopNavProps {
  readonly activeTab: ActiveTab;
  readonly onTabChange: (tab: ActiveTab) => void;
  readonly unit: DistanceUnit;
  readonly onUnitChange: (unit: DistanceUnit) => void;
  readonly theme: ThemePreference;
  readonly resolvedDark: boolean;
  readonly onToggleTheme: () => void;
  readonly onOpenCoach: () => void;
  readonly gearAlertCount: number;
}

export function TopNav({
  activeTab,
  onTabChange,
  unit,
  onUnitChange,
  resolvedDark,
  onToggleTheme,
  onOpenCoach,
  gearAlertCount,
}: TopNavProps) {
  const navItems: { id: ActiveTab; label: string; icon: typeof Activity; testId: string; alert?: number }[] = [
    { id: 'activities', label: 'Activities', icon: Activity, testId: 'nav-activities' },
    { id: 'analytics', label: 'Analytics', icon: BarChart3, testId: 'nav-analytics' },
    { id: 'gear', label: 'Gear', icon: Wrench, testId: 'nav-gear', alert: gearAlertCount },
  ];

  return (
    <header className="sticky top-0 z-30 border-b bg-[var(--bg-card)]/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4">
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => onTabChange('activities')}
            className="flex items-center gap-2.5 text-left focus:outline-none"
            data-testid="brand-home"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#52c49c] text-white shadow-sm">
              <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden="true">
                <path d="M5 4h14l-1.5 3.5H9.5c-1.1 0-2 .9-2 2v0.5c0 1.1.9 2 2 2h7l-1.5 3.5H8.5C5.5 15.5 4 13.5 4 10.5V9C4 6 5 4 5 4zm0 11.5c1.8 0.5 3 1.8 3.5 3.5H19l-1.5 3H8.5c-2.5 0-4.5-2-4.5-4.5v-2h1z" />
              </svg>
            </span>
            <span className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              Endurain
            </span>
          </button>

          <nav aria-label="Main navigation" className="hidden items-center gap-1 sm:flex">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={item.testId}
                  onClick={() => onTabChange(item.id)}
                  className={`relative flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {item.alert && item.alert > 0 ? (
                    <span
                      className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white"
                      title={`${item.alert} gear item(s) nearing retirement`}
                    >
                      {item.alert}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="btn-open-coach"
            onClick={onOpenCoach}
            className="flex items-center gap-1.5 rounded-lg bg-[var(--brand-soft)] px-3 py-1.5 text-sm font-medium text-[var(--brand-soft-text)] transition hover:opacity-90"
          >
            <Sparkles className="h-4 w-4" />
            <span className="hidden sm:inline">AI Coach</span>
          </button>

          <div
            className="flex items-center rounded-lg border bg-[var(--bg-elevated)] p-0.5 text-xs font-medium"
            role="group"
            aria-label="Distance units"
            data-testid="unit-toggle"
          >
            <button
              type="button"
              data-testid="unit-km"
              onClick={() => onUnitChange('km')}
              className={`rounded-md px-2 py-1 transition ${
                unit === 'km'
                  ? 'bg-[var(--brand)] text-white dark:text-[#04342c]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              km
            </button>
            <button
              type="button"
              data-testid="unit-mi"
              onClick={() => onUnitChange('mi')}
              className={`rounded-md px-2 py-1 transition ${
                unit === 'mi'
                  ? 'bg-[var(--brand)] text-white dark:text-[#04342c]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              mi
            </button>
          </div>

          <button
            type="button"
            data-testid="theme-toggle"
            onClick={onToggleTheme}
            aria-label={resolvedDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={resolvedDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
          >
            {resolvedDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile bottom-row nav inside sticky header */}
      <nav
        aria-label="Mobile navigation"
        className="flex items-center justify-around border-t px-2 py-1 sm:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium ${
                isActive
                  ? 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
              {item.alert && item.alert > 0 ? (
                <span className="h-2 w-2 rounded-full bg-amber-500" />
              ) : null}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
