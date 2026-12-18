import { HR_ZONE_COLORS, HR_ZONE_LABELS } from '../endurain/metrics';
import type { HrZones } from '../endurain/types';

interface HrZoneBarProps {
  readonly zones: HrZones;
  readonly durationSec?: number;
  readonly detailed?: boolean;
  readonly testId?: string;
}

export function HrZoneBar({
  zones,
  durationSec,
  detailed = false,
  testId,
}: HrZoneBarProps) {
  if (!detailed) {
    return (
      <div className="w-full" data-testid={testId}>
        <div className="mb-1 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span className="font-medium uppercase tracking-wider">HR Zones</span>
          <span className="tabular-nums">
            Z1–Z2 {zones[0] + zones[1]}% · Z4–Z5 {zones[3] + zones[4]}%
          </span>
        </div>
        <div
          className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]"
          role="img"
          aria-label={`Heart rate zones: Z1 ${zones[0]}%, Z2 ${zones[1]}%, Z3 ${zones[2]}%, Z4 ${zones[3]}%, Z5 ${zones[4]}%`}
        >
          {zones.map((pct, idx) =>
            pct > 0 ? (
              <div
                key={HR_ZONE_LABELS[idx]}
                style={{
                  width: `${pct}%`,
                  backgroundColor: HR_ZONE_COLORS[idx],
                }}
                title={`${HR_ZONE_LABELS[idx]}: ${pct}%`}
              />
            ) : null,
          )}
        </div>
      </div>
    );
  }

  const totalMin = durationSec ? durationSec / 60 : 0;

  return (
    <div className="space-y-2" data-testid={testId}>
      {zones.map((pct, idx) => {
        const mins = totalMin > 0 ? Math.round((totalMin * pct) / 100) : null;
        return (
          <div key={HR_ZONE_LABELS[idx]} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: HR_ZONE_COLORS[idx] }}
                />
                {HR_ZONE_LABELS[idx]}
              </span>
              <span className="tabular-nums text-[var(--text-secondary)]">
                {pct}%{mins !== null ? ` (${mins} min)` : ''}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${pct}%`,
                  backgroundColor: HR_ZONE_COLORS[idx],
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
