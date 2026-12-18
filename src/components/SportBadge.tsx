import { Bike, Compass, Footprints, Mountain, Waves } from 'lucide-react';
import { SPORT_META } from '../endurain/metrics';
import type { SportType } from '../endurain/types';

interface SportBadgeProps {
  readonly sport: SportType;
  readonly resolvedDark?: boolean;
  readonly compact?: boolean;
}

export function SportIcon({
  sport,
  className = 'h-3.5 w-3.5',
}: {
  readonly sport: SportType;
  readonly className?: string;
}) {
  switch (sport) {
    case 'run':
    case 'walk':
      return <Footprints className={className} />;
    case 'trail_run':
    case 'hike':
      return <Mountain className={className} />;
    case 'road_ride':
    case 'gravel_ride':
      return <Bike className={className} />;
    case 'swim':
      return <Waves className={className} />;
    default:
      return <Compass className={className} />;
  }
}

export function SportBadge({ sport, resolvedDark = false, compact = false }: SportBadgeProps) {
  const meta = SPORT_META[sport];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs'
      }`}
      style={{
        backgroundColor: resolvedDark ? meta.badgeBgDark : meta.badgeBgLight,
        color: resolvedDark ? meta.badgeTextDark : meta.badgeTextLight,
      }}
    >
      <SportIcon sport={sport} className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      <span>{meta.label}</span>
    </span>
  );
}
