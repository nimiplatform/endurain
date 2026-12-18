import { formatElevation } from '../endurain/metrics';
import type { DistanceUnit } from '../endurain/types';

interface ElevationSparklineProps {
  readonly profile: readonly number[];
  readonly unit: DistanceUnit;
  readonly color?: string;
  readonly height?: number;
  readonly showLabels?: boolean;
  readonly testId?: string;
}

export function ElevationSparkline({
  profile,
  unit,
  color = '#1d9e75',
  height = 54,
  showLabels = true,
  testId,
}: ElevationSparklineProps) {
  const points = profile.length >= 2 ? profile : [10, 10];
  const minVal = Math.min(...points);
  const maxVal = Math.max(...points);
  const span = Math.max(1, maxVal - minVal);
  const isFlat = maxVal - minVal < 2;

  const width = 320;
  const padX = 2;
  const padTop = 6;
  const padBottom = 4;
  const usableW = width - padX * 2;
  const usableH = height - padTop - padBottom;

  const coords = points.map((val, idx) => {
    const x = padX + (idx / (points.length - 1)) * usableW;
    const normY = isFlat ? 0.5 : (val - minVal) / span;
    const y = padTop + (1 - normY) * usableH;
    return { x, y };
  });

  const linePath = coords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${coords[coords.length - 1]!.x.toFixed(1)},${height} L${coords[0]!.x.toFixed(1)},${height} Z`;
  const gradId = `elev-grad-${testId ?? 'spark'}-${Math.round(minVal)}-${Math.round(maxVal)}`;

  return (
    <div className="w-full" data-testid={testId}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="w-full overflow-visible rounded-lg bg-[var(--bg-elevated)]"
        style={{ height: `${height}px` }}
        role="img"
        aria-label={`Elevation profile from ${formatElevation(minVal, unit)} to ${formatElevation(maxVal, unit)}`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.34" />
            <stop offset="100%" stopColor={color} stopOpacity="0.03" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
      {showLabels ? (
        <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums text-[var(--text-muted)]">
          <span>Min {formatElevation(minVal, unit)}</span>
          <span>Peak {formatElevation(maxVal, unit)}</span>
        </div>
      ) : null}
    </div>
  );
}
