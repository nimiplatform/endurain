import { useState } from 'react';
import { FileCode2, Upload, X } from 'lucide-react';
import {
  parseActivityFileXml,
  SAMPLE_GPX_XML,
  type ParsedTrackActivity,
} from '../endurain/gpxParser';
import {
  createId,
  formatDistance,
  formatDuration,
  formatElevation,
  formatPaceOrSpeed,
  SPORT_LIST,
  SPORT_META,
} from '../endurain/metrics';
import type {
  ActivityRecord,
  DistanceUnit,
  GearItem,
  SportType,
} from '../endurain/types';
import { ElevationSparkline } from './ElevationSparkline';
import { HrZoneBar } from './HrZoneBar';

interface GpxImportModalProps {
  readonly gear: readonly GearItem[];
  readonly unit: DistanceUnit;
  readonly athleteMaxHr: number;
  readonly onImport: (activity: ActivityRecord) => void;
  readonly onClose: () => void;
}

export function GpxImportModal({
  gear,
  unit,
  athleteMaxHr,
  onImport,
  onClose,
}: GpxImportModalProps) {
  const [xmlInput, setXmlInput] = useState('');
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<ParsedTrackActivity | null>(null);
  const [titleOverride, setTitleOverride] = useState('');
  const [sportOverride, setSportOverride] = useState<SportType>('run');
  const [gearId, setGearId] = useState('');
  const [error, setError] = useState<string | null>(null);

  const runParse = (rawXml: string, name?: string) => {
    setError(null);
    try {
      const parsed = parseActivityFileXml(rawXml, {
        fileName: name,
        athleteMaxHr,
      });
      setPreview(parsed);
      setTitleOverride(parsed.title);
      setSportOverride(parsed.sport);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Unable to parse GPX/TCX file.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    setXmlInput(text);
    runParse(text, file.name);
  };

  const handleConfirm = () => {
    if (!preview) return;
    const record: ActivityRecord = {
      id: createId('act'),
      title: titleOverride.trim() || preview.title,
      sport: sportOverride,
      date: preview.date,
      startTime: preview.startTime,
      location: preview.location,
      distanceKm: preview.distanceKm,
      durationSec: preview.durationSec,
      elevationGainM: preview.elevationGainM,
      avgHr: preview.avgHr,
      maxHr: preview.maxHr,
      calories: preview.calories,
      hrZones: preview.hrZones,
      elevationProfile: preview.elevationProfile,
      ...(gearId ? { gearId } : {}),
      notes: `Imported from ${fileName || `${preview.source.toUpperCase()} track`} (${preview.pointCount} trackpoints).`,
      source: preview.source,
      createdAt: new Date().toISOString(),
    };
    onImport(record);
  };

  const pace = preview
    ? formatPaceOrSpeed(sportOverride, preview.distanceKm, preview.durationSec, unit)
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Import GPX or TCX file"
      data-testid="gpx-import-modal"
    >
      <div className="endurain-card max-h-[90vh] w-full max-w-xl overflow-y-auto p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Import GPX / TCX Track
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              100% client-side XML parser for GPS coordinates, elevation profiles, and HR extensions.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close GPX import"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--brand)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--brand-hover)] dark:text-[#04342c]">
              <Upload className="h-3.5 w-3.5" />
              <span>Choose .gpx or .tcx file</span>
              <input
                type="file"
                accept=".gpx,.tcx,.xml"
                data-testid="input-gpx-file"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              data-testid="btn-load-sample-gpx"
              onClick={() => {
                setFileName('mondego-riverside-6k.gpx');
                setXmlInput(SAMPLE_GPX_XML);
                runParse(SAMPLE_GPX_XML, 'mondego-riverside-6k.gpx');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <FileCode2 className="h-3.5 w-3.5 text-[var(--brand)]" />
              <span>Load Sample GPX</span>
            </button>

            {fileName ? (
              <span className="text-xs text-[var(--text-muted)]">{fileName}</span>
            ) : null}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Or paste raw GPX / TCX XML
            </label>
            <textarea
              rows={4}
              data-testid="input-gpx-xml"
              value={xmlInput}
              onChange={(e) => setXmlInput(e.target.value)}
              placeholder="<gpx version='1.1'>...</gpx>"
              className="endurain-input w-full px-3 py-2 font-mono text-xs"
            />
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                data-testid="btn-parse-gpx"
                onClick={() => runParse(xmlInput, fileName || undefined)}
                className="rounded-lg border bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                Parse XML
              </button>
            </div>
          </div>

          {error ? (
            <div className="rounded-lg bg-red-500/12 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </div>
          ) : null}

          {preview && pace ? (
            <div
              className="space-y-3 rounded-xl border bg-[var(--bg-elevated)] p-4"
              data-testid="gpx-preview-card"
            >
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
                    Activity Title
                  </label>
                  <input
                    type="text"
                    value={titleOverride}
                    onChange={(e) => setTitleOverride(e.target.value)}
                    className="endurain-input w-full px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
                    Sport
                  </label>
                  <select
                    value={sportOverride}
                    onChange={(e) => setSportOverride(e.target.value as SportType)}
                    className="endurain-input w-full px-2.5 py-1.5 text-sm"
                  >
                    {SPORT_LIST.map((s) => (
                      <option key={s} value={s}>
                        {SPORT_META[s].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-5">
                <div>
                  <div className="text-[10px] uppercase text-[var(--text-muted)]">Distance</div>
                  <div className="font-semibold tabular-nums text-[var(--metric-distance)]">
                    {formatDistance(preview.distanceKm, unit)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[var(--text-muted)]">Duration</div>
                  <div className="font-semibold tabular-nums text-[var(--text-primary)]">
                    {formatDuration(preview.durationSec)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[var(--text-muted)]">
                    {pace.metricLabel}
                  </div>
                  <div className="font-semibold tabular-nums text-[var(--metric-pace)]">
                    {pace.fullText}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[var(--text-muted)]">Elevation</div>
                  <div className="font-semibold tabular-nums text-[var(--metric-elev)]">
                    {formatElevation(preview.elevationGainM, unit)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[var(--text-muted)]">Avg HR</div>
                  <div className="font-semibold tabular-nums text-[var(--metric-hr)]">
                    {preview.avgHr} bpm
                  </div>
                </div>
              </div>

              <ElevationSparkline
                profile={preview.elevationProfile}
                unit={unit}
                color={SPORT_META[sportOverride].color}
                height={58}
              />
              <HrZoneBar zones={preview.hrZones} />

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]">
                  Link Gear (Optional)
                </label>
                <select
                  value={gearId}
                  onChange={(e) => setGearId(e.target.value)}
                  className="endurain-input w-full px-2.5 py-1.5 text-xs"
                >
                  <option value="">— None —</option>
                  {gear
                    .filter((g) => !g.retired)
                    .map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.category})
                      </option>
                    ))}
                </select>
              </div>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 border-t pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="btn-confirm-gpx-import"
              disabled={!preview}
              onClick={handleConfirm}
              className="rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--brand-hover)] disabled:opacity-45 dark:text-[#04342c]"
            >
              Save Imported Activity
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
