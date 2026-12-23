import { useRef, useState } from 'react';
import {
  Activity,
  Bike,
  Download,
  HeartPulse,
  LogOut,
  RefreshCw,
  Shield,
  Sparkles,
  Upload,
} from 'lucide-react';
import { exportActivityFile, uploadWorkoutFile } from '../endurain/api';
import type { EndurainConnectionInfo, EndurainLiveSnapshot } from '../endurain/types';

interface EndurainDashboardProps {
  readonly connection: EndurainConnectionInfo;
  readonly snapshot: EndurainLiveSnapshot | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly onRefresh: () => Promise<void>;
  readonly onDisconnect: () => Promise<void>;
  readonly onOpenCoach: () => void;
}

export function EndurainDashboard({
  connection,
  snapshot,
  loading,
  error,
  onRefresh,
  onDisconnect,
  onOpenCoach,
}: EndurainDashboardProps) {
  const [tab, setTab] = useState<'activities' | 'gear' | 'health'>('activities');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadChange = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    setActionError(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await uploadWorkoutFile(connection.proxyBaseUrl, {
        name: file.name,
        bytes,
        mimeType: file.type || 'application/octet-stream',
      });
      setStatusMessage(`Uploaded "${file.name}" to your Endurain server.`);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Workout upload failed.');
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExport = async (activityId: string, format: 'gpx' | 'tcx' | 'original') => {
    setActionError(null);
    setBusy(true);
    try {
      const result = await exportActivityFile(connection.proxyBaseUrl, activityId, format);
      const copy = new Uint8Array(result.bytes.byteLength);
      copy.set(result.bytes);
      const blob = new Blob([copy.buffer], { type: result.contentType });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = result.filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatusMessage(`Exported ${result.filename} (${result.bytes.byteLength} bytes).`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-full flex flex-col">
      <header className="bg-[var(--bg-card)] border-b border-[var(--border-subtle)] px-5 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-[var(--brand)] text-white flex items-center justify-center shrink-0">
            <Activity className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm truncate">
              {snapshot?.profile.name || connection.label} · Endurain FastAPI v1
            </div>
            <div className="text-xs text-[var(--text-secondary)] truncate">
              {connection.serverOrigin} · {connection.authMode === 'bearer' ? 'Bearer JWT' : 'X-API-Key'}
              {connection.sessionOnly ? ' · Session-only' : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-xs font-medium"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={onOpenCoach}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--brand)] text-white text-xs font-medium hover:bg-[var(--brand-hover)]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Local AI Coach
          </button>
          <button
            type="button"
            onClick={() => void onDisconnect()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-xs font-medium"
          >
            <LogOut className="h-3.5 w-3.5" />
            Disconnect
          </button>
        </div>
      </header>

      <div className="px-5 py-1.5 bg-[var(--brand-soft)] border-b border-[var(--border-subtle)] text-xs text-[var(--brand-soft-text)] flex items-center gap-2">
        <Shield className="h-3.5 w-3.5 shrink-0" />
        <span>
          Sensitive Health Data Mode: records stay in volatile memory only (zero browser localStorage) and AI
          Coach enforces <code>local_only</code> on-device inference.
        </span>
      </div>

      <nav className="bg-[var(--bg-card)] border-b border-[var(--border-subtle)] px-5 flex items-center gap-4 text-sm">
        {(
          [
            ['activities', 'Activities', Activity, snapshot?.activities.length ?? 0],
            ['gear', 'Gear', Bike, snapshot?.gears.length ?? 0],
            ['health', 'Health Metrics', HeartPulse, snapshot?.healthDaily.length ?? 0],
          ] as const
        ).map(([id, title, Icon, count]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`py-2.5 inline-flex items-center gap-2 border-b-2 font-medium ${
              tab === id
                ? 'border-[var(--brand)] text-[var(--text-primary)]'
                : 'border-transparent text-[var(--text-secondary)]'
            }`}
          >
            <Icon className="h-4 w-4" />
            {title}
            <span className="text-xs px-1.5 py-0.5 rounded bg-[var(--bg-subtle)]">{count}</span>
          </button>
        ))}
      </nav>

      <main className="flex-1 p-5 max-w-5xl w-full mx-auto space-y-4">
        {(error || actionError) && (
          <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-2.5 text-sm text-red-700">
            {error || actionError}
          </div>
        )}
        {statusMessage && (
          <div className="rounded-lg border border-emerald-300 bg-[var(--brand-soft)] px-4 py-2.5 text-sm text-[var(--brand-soft-text)]">
            {statusMessage}
          </div>
        )}

        {tab === 'activities' && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Live Activities</h2>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".fit,.gpx,.tcx"
                  className="hidden"
                  onChange={(e) => void handleUploadChange(e.target.files)}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--brand)] text-white text-xs font-medium disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload .fit / .gpx / .tcx
                </button>
              </div>
            </div>

            {!snapshot || snapshot.activities.length === 0 ? (
              <div className="endurain-card p-8 text-center text-sm text-[var(--text-secondary)]">
                {loading ? 'Loading activities from Endurain...' : 'No activities returned by your Endurain server.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {snapshot.activities.map((act) => (
                  <div key={act.id} className="endurain-card p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm">{act.name}</span>
                        <span className="text-xs px-2 py-0.5 rounded bg-[var(--bg-subtle)] uppercase">
                          {act.activityType}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                        {act.startTime} · {(act.distanceMeters / 1000).toFixed(2)} km ·{' '}
                        {Math.round(act.durationSeconds / 60)} min
                        {act.elevationGainMeters !== null ? ` · +${Math.round(act.elevationGainMeters)} m` : ''}
                        {act.averageHr !== null ? ` · Avg HR ${Math.round(act.averageHr)} bpm` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleExport(act.id, 'gpx')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border-strong)] text-xs"
                      >
                        <Download className="h-3.5 w-3.5" />
                        GPX
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleExport(act.id, 'tcx')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border-strong)] text-xs"
                      >
                        TCX
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleExport(act.id, 'original')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border-strong)] text-xs"
                      >
                        Original
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'gear' && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(snapshot?.gears ?? []).length === 0 ? (
              <div className="endurain-card p-8 text-center text-sm text-[var(--text-secondary)] md:col-span-2">
                No gear items returned by your Endurain server.
              </div>
            ) : (
              (snapshot?.gears ?? []).map((gear) => (
                <div key={gear.id} className="endurain-card p-4 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm">{gear.nickname}</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-[var(--bg-subtle)]">
                      {gear.isActive ? 'Active' : 'Retired'}
                    </span>
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {[gear.brand, gear.model, gear.gearType].filter(Boolean).join(' · ')}
                  </div>
                  <div className="text-sm font-semibold tabular-nums text-[var(--brand)]">
                    {gear.totalKm.toFixed(1)} km total
                  </div>
                </div>
              ))
            )}
          </section>
        )}

        {tab === 'health' && (
          <section className="space-y-3">
            <h2 className="text-base font-semibold">Daily Health Metrics</h2>
            {(snapshot?.healthDaily ?? []).length === 0 ? (
              <div className="endurain-card p-8 text-center text-sm text-[var(--text-secondary)]">
                No daily health records returned by <code>/api/v1/health/stats/daily</code>.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(snapshot?.healthDaily ?? []).map((entry, idx) => (
                  <div key={`${entry.date}-${idx}`} className="endurain-card p-4 space-y-1 text-xs tabular-nums">
                    <div className="font-semibold text-sm">{entry.date}</div>
                    <div className="grid grid-cols-2 gap-1 text-[var(--text-secondary)]">
                      <span>Weight: {entry.weightKg !== null ? `${entry.weightKg} kg` : '—'}</span>
                      <span>Sleep: {entry.sleepMinutes !== null ? `${(entry.sleepMinutes / 60).toFixed(1)} h` : '—'}</span>
                      <span>Steps: {entry.steps !== null ? entry.steps.toLocaleString() : '—'}</span>
                      <span>Resting HR: {entry.restingHr !== null ? `${entry.restingHr} bpm` : '—'}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
