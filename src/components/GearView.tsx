import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Bike,
  CheckCircle2,
  Cog,
  Footprints,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeGearUsage,
  createId,
  displayToKm,
  formatDistance,
  formatFullDate,
  getTodayIso,
  kmToDisplay,
  roundTo,
} from '../endurain/metrics';
import type {
  ActivityRecord,
  DistanceUnit,
  GearCategory,
  GearItem,
} from '../endurain/types';

interface GearViewProps {
  readonly gear: readonly GearItem[];
  readonly activities: readonly ActivityRecord[];
  readonly unit: DistanceUnit;
  readonly onSaveGear: (item: GearItem) => void;
  readonly onToggleRetire: (id: string) => void;
  readonly onDeleteGear: (id: string) => void;
}

const CATEGORY_LABELS: Record<GearCategory, string> = {
  shoes: 'Running Shoes',
  bike: 'Bike',
  component: 'Chain / Tires / Component',
};

function CategoryIcon({ category }: { readonly category: GearCategory }) {
  if (category === 'shoes') return <Footprints className="h-4 w-4" />;
  if (category === 'bike') return <Bike className="h-4 w-4" />;
  return <Cog className="h-4 w-4" />;
}

export function GearView({
  gear,
  activities,
  unit,
  onSaveGear,
  onToggleRetire,
  onDeleteGear,
}: GearViewProps) {
  const [statusTab, setStatusTab] = useState<'active' | 'retired'>('active');
  const [categoryFilter, setCategoryFilter] = useState<'all' | GearCategory>('all');
  const [editingItem, setEditingItem] = useState<GearItem | null>(null);
  const [showModal, setShowModal] = useState(false);

  const usages = useMemo(
    () => gear.map((g) => computeGearUsage(g, activities)),
    [gear, activities],
  );

  const activeCount = usages.filter((u) => !u.gear.retired).length;
  const retiredCount = usages.filter((u) => u.gear.retired).length;
  const alertCount = usages.filter(
    (u) => !u.gear.retired && (u.status === 'retire-soon' || u.status === 'replace-now'),
  ).length;
  const totalTrackedKm = usages.reduce((s, u) => s + u.totalDistanceKm, 0);

  const filtered = useMemo(
    () =>
      usages
        .filter((u) => (statusTab === 'active' ? !u.gear.retired : u.gear.retired))
        .filter((u) => categoryFilter === 'all' || u.gear.category === categoryFilter)
        .sort((a, b) => b.wearPct - a.wearPct),
    [usages, statusTab, categoryFilter],
  );

  const openCreate = () => {
    setEditingItem(null);
    setShowModal(true);
  };

  const openEdit = (item: GearItem) => {
    setEditingItem(item);
    setShowModal(true);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-5" data-testid="gear-view">
      {/* Top KPI Row */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="endurain-card p-4">
          <div className="text-xs text-[var(--text-muted)]">Active Gear</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {activeCount}{' '}
            <span className="text-xs font-normal text-[var(--text-muted)]">
              ({retiredCount} retired)
            </span>
          </div>
        </div>
        <div className="endurain-card p-4">
          <div className="text-xs text-[var(--text-muted)]">Wear Warnings</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-amber-500">
            {alertCount}{' '}
            <span className="text-xs font-normal text-[var(--text-muted)]">
              nearing retirement
            </span>
          </div>
        </div>
        <div className="endurain-card p-4">
          <div className="text-xs text-[var(--text-muted)]">Cumulative Gear Mileage</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--metric-distance)]">
            {formatDistance(totalTrackedKm, unit, 0)}
          </div>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="endurain-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border bg-[var(--bg-elevated)] p-0.5 text-xs font-medium">
            <button
              type="button"
              data-testid="gear-tab-active"
              onClick={() => setStatusTab('active')}
              className={`rounded-md px-3 py-1 transition ${
                statusTab === 'active'
                  ? 'bg-[var(--brand)] text-white dark:text-[#04342c]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Active ({activeCount})
            </button>
            <button
              type="button"
              data-testid="gear-tab-retired"
              onClick={() => setStatusTab('retired')}
              className={`rounded-md px-3 py-1 transition ${
                statusTab === 'retired'
                  ? 'bg-[var(--brand)] text-white dark:text-[#04342c]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Retired ({retiredCount})
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(['all', 'shoes', 'bike', 'component'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                  categoryFilter === cat
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {cat === 'all' ? 'All Categories' : CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          data-testid="btn-add-gear"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--brand-hover)] dark:text-[#04342c]"
        >
          <Plus className="h-4 w-4" />
          <span>Add Gear</span>
        </button>
      </div>

      {/* Gear Cards Grid */}
      {filtered.length === 0 ? (
        <div className="endurain-card p-10 text-center text-sm text-[var(--text-muted)]">
          No {statusTab} gear in this category yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((usage) => {
            const { gear: item } = usage;
            const barColor =
              usage.status === 'replace-now'
                ? 'bg-red-500'
                : usage.status === 'retire-soon'
                  ? 'bg-amber-500'
                  : 'bg-[var(--brand)]';

            return (
              <article
                key={item.id}
                data-testid={`gear-card-${item.id}`}
                className="endurain-card flex flex-col justify-between p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)]">
                        <CategoryIcon category={item.category} />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-[var(--text-primary)]">
                            {item.name}
                          </h3>
                          {usage.status === 'replace-now' ? (
                            <span
                              data-testid={`gear-warning-${item.id}`}
                              className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-600 dark:text-red-400"
                            >
                              <AlertTriangle className="h-3 w-3" />
                              Replace Now
                            </span>
                          ) : usage.status === 'retire-soon' ? (
                            <span
                              data-testid={`gear-warning-${item.id}`}
                              className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400"
                            >
                              <AlertTriangle className="h-3 w-3" />
                              Retire Soon
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" />
                              Good
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                          {item.brand || CATEGORY_LABELS[item.category]} · Added{' '}
                          {formatFullDate(item.purchaseDate)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        aria-label={`Edit ${item.name}`}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteGear(item.id)}
                        aria-label={`Delete ${item.name}`}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Wear Progress Bar */}
                  <div className="mt-4">
                    <div className="flex items-baseline justify-between text-sm">
                      <span
                        className="font-bold tabular-nums text-[var(--text-primary)]"
                        data-testid={`gear-mileage-${item.id}`}
                      >
                        {formatDistance(usage.totalDistanceKm, unit, 1)}{' '}
                        <span className="font-normal text-[var(--text-muted)]">
                          / {formatDistance(item.maxDistanceKm, unit, 0)}
                        </span>
                      </span>
                      <span className="text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
                        {usage.wearPct}%
                      </span>
                    </div>
                    <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{ width: `${Math.min(100, usage.wearPct)}%` }}
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums text-[var(--text-muted)]">
                      <span>
                        Initial {formatDistance(item.initialDistanceKm, unit, 0)} +{' '}
                        {formatDistance(usage.loggedDistanceKm, unit, 1)} ({usage.linkedActivitiesCount}{' '}
                        {usage.linkedActivitiesCount === 1 ? 'activity' : 'activities'})
                      </span>
                      <span>
                        {usage.remainingKm > 0
                          ? `${formatDistance(usage.remainingKm, unit, 0)} remaining`
                          : 'Retirement threshold reached'}
                      </span>
                    </div>
                  </div>

                  {item.notes ? (
                    <p className="mt-3 text-xs text-[var(--text-secondary)]">{item.notes}</p>
                  ) : null}
                </div>

                <div className="mt-4 flex items-center justify-between border-t pt-3">
                  <span className="text-xs text-[var(--text-muted)]">
                    Status: <strong className="text-[var(--text-primary)]">{item.retired ? 'Retired' : 'Active'}</strong>
                  </span>
                  <button
                    type="button"
                    data-testid={`btn-toggle-retire-${item.id}`}
                    onClick={() => onToggleRetire(item.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    {item.retired ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reactivate
                      </>
                    ) : (
                      <>
                        <Archive className="h-3.5 w-3.5" />
                        Retire Gear
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {showModal ? (
        <GearFormModal
          initial={editingItem}
          unit={unit}
          onSave={(saved) => {
            onSaveGear(saved);
            setShowModal(false);
          }}
          onClose={() => setShowModal(false)}
        />
      ) : null}
    </div>
  );
}

function GearFormModal({
  initial,
  unit,
  onSave,
  onClose,
}: {
  readonly initial: GearItem | null;
  readonly unit: DistanceUnit;
  readonly onSave: (item: GearItem) => void;
  readonly onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [brand, setBrand] = useState(initial?.brand ?? '');
  const [category, setCategory] = useState<GearCategory>(initial?.category ?? 'shoes');
  const [initialDist, setInitialDist] = useState(
    initial ? String(roundTo(kmToDisplay(initial.initialDistanceKm, unit), 1)) : '0',
  );
  const [maxDist, setMaxDist] = useState(
    initial ? String(roundTo(kmToDisplay(initial.maxDistanceKm, unit), 0)) : unit === 'mi' ? '400' : '600',
  );
  const [purchaseDate, setPurchaseDate] = useState(initial?.purchaseDate ?? getTodayIso());
  const [notes, setNotes] = useState(initial?.notes ?? '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const initNum = Math.max(0, Number.parseFloat(initialDist) || 0);
    const maxNum = Math.max(10, Number.parseFloat(maxDist) || 600);
    onSave({
      id: initial?.id ?? createId('gear'),
      name: name.trim(),
      brand: brand.trim(),
      category,
      initialDistanceKm: roundTo(displayToKm(initNum, unit), 1),
      maxDistanceKm: Math.round(displayToKm(maxNum, unit)),
      retired: initial?.retired ?? false,
      purchaseDate,
      notes: notes.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={initial ? 'Edit gear' : 'Add gear'}
      data-testid="gear-form-modal"
    >
      <div className="endurain-card w-full max-w-md p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b pb-3">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            {initial ? 'Edit Gear' : 'Add Gear'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close gear form"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Name *
            </label>
            <input
              type="text"
              data-testid="input-gear-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ASICS Superblast 2"
              className="endurain-input w-full px-3 py-2 text-sm"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Brand
              </label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="ASICS"
                className="endurain-input w-full px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Category
              </label>
              <select
                data-testid="input-gear-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as GearCategory)}
                className="endurain-input w-full px-3 py-2 text-sm"
              >
                <option value="shoes">Running Shoes</option>
                <option value="bike">Bike</option>
                <option value="component">Chain / Tires</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Initial Mileage ({unit})
              </label>
              <input
                type="number"
                step="1"
                min="0"
                data-testid="input-gear-initial"
                value={initialDist}
                onChange={(e) => setInitialDist(e.target.value)}
                className="endurain-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Retire Limit ({unit})
              </label>
              <input
                type="number"
                step="10"
                min="10"
                data-testid="input-gear-max"
                value={maxDist}
                onChange={(e) => setMaxDist(e.target.value)}
                className="endurain-input w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Purchase Date
            </label>
            <input
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className="endurain-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Cushion feel, tire pressure, service interval..."
              className="endurain-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 border-t pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="btn-save-gear"
              className="rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--brand-hover)] dark:text-[#04342c]"
            >
              {initial ? 'Update Gear' : 'Save Gear'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
