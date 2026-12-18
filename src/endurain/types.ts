export type SportType =
  | 'run'
  | 'trail_run'
  | 'road_ride'
  | 'gravel_ride'
  | 'swim'
  | 'walk'
  | 'hike';

export type DistanceUnit = 'km' | 'mi';

export type ThemePreference = 'system' | 'light' | 'dark';

export type GearCategory = 'shoes' | 'bike' | 'component';

export type ActivitySource = 'manual' | 'gpx' | 'tcx' | 'ai-coach' | 'starter';

/** Percentage share (0-100) across Heart Rate Zones Z1..Z5, summing to 100. */
export type HrZones = readonly [number, number, number, number, number];

export interface ActivityRecord {
  readonly id: string;
  readonly title: string;
  readonly sport: SportType;
  /** ISO calendar date YYYY-MM-DD */
  readonly date: string;
  /** Local start time HH:mm */
  readonly startTime: string;
  readonly location: string;
  readonly distanceKm: number;
  readonly durationSec: number;
  readonly elevationGainM: number;
  readonly avgHr: number;
  readonly maxHr: number;
  readonly calories: number;
  readonly hrZones: HrZones;
  /** Downsampled altitude points in meters for mini and detail SVG elevation profiles. */
  readonly elevationProfile: readonly number[];
  readonly gearId?: string;
  readonly notes: string;
  readonly source: ActivitySource;
  readonly createdAt: string;
}

export interface GearItem {
  readonly id: string;
  readonly name: string;
  readonly brand: string;
  readonly category: GearCategory;
  /** Mileage already logged on this item prior to Endurain activities. */
  readonly initialDistanceKm: number;
  /** Target retirement threshold in kilometers. */
  readonly maxDistanceKm: number;
  readonly retired: boolean;
  readonly purchaseDate: string;
  readonly notes: string;
}

export interface AthleteProfile {
  readonly name: string;
  readonly handle: string;
  readonly maxHr: number;
  readonly restingHr: number;
  readonly weeklyGoalKm: number;
}

export interface EndurainState {
  readonly version: 1;
  readonly unit: DistanceUnit;
  readonly theme: ThemePreference;
  readonly profile: AthleteProfile;
  readonly activities: readonly ActivityRecord[];
  readonly gear: readonly GearItem[];
}
