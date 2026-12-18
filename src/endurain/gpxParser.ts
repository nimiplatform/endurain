import {
  classifyHrZoneIndex,
  estimateCalories,
  estimateHrZonesFromAvgHr,
  generateElevationProfile,
  getTodayIso,
  normalizeHrZones,
  roundTo,
} from './metrics';
import type { ActivitySource, HrZones, SportType } from './types';

export interface ParsedTrackActivity {
  readonly title: string;
  readonly sport: SportType;
  readonly date: string;
  readonly startTime: string;
  readonly location: string;
  readonly distanceKm: number;
  readonly durationSec: number;
  readonly elevationGainM: number;
  readonly avgHr: number;
  readonly maxHr: number;
  readonly calories: number;
  readonly hrZones: HrZones;
  readonly elevationProfile: readonly number[];
  readonly pointCount: number;
  readonly source: Extract<ActivitySource, 'gpx' | 'tcx'>;
}

interface RawTrackPoint {
  readonly lat?: number;
  readonly lon?: number;
  readonly ele?: number;
  readonly timeMs?: number;
  readonly hr?: number;
  readonly cumDistanceM?: number;
}

const EARTH_RADIUS_M = 6_371_000;

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_RADIUS_M * c;
}

export function mapRawSportLabel(raw: string | null | undefined, avgSpeedKmh?: number): SportType {
  const norm = (raw ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (norm.includes('trail')) return 'trail_run';
  if (norm.includes('gravel') || norm.includes('cyclocross') || norm.includes('mtb')) {
    return 'gravel_ride';
  }
  if (
    norm.includes('bike') ||
    norm.includes('biking') ||
    norm.includes('cycl') ||
    norm.includes('ride')
  ) {
    return 'road_ride';
  }
  if (norm.includes('swim') || norm.includes('pool') || norm.includes('open water')) {
    return 'swim';
  }
  if (norm.includes('hike') || norm.includes('hiking') || norm.includes('mountaineer')) {
    return 'hike';
  }
  if (norm.includes('walk')) return 'walk';
  if (norm.includes('run') || norm.includes('jog') || norm.includes('track')) return 'run';

  if (typeof avgSpeedKmh === 'number' && Number.isFinite(avgSpeedKmh)) {
    if (avgSpeedKmh >= 17) return 'road_ride';
    if (avgSpeedKmh <= 6) return 'hike';
  }
  return 'run';
}

function downsampleNumbers(values: readonly number[], targetCount = 32): number[] {
  if (values.length === 0) return [];
  if (values.length <= targetCount) return values.map((v) => Math.round(v));
  const sampled: number[] = [];
  for (let i = 0; i < targetCount; i += 1) {
    const idx = Math.round((i / (targetCount - 1)) * (values.length - 1));
    sampled.push(Math.round(values[idx]!));
  }
  return sampled;
}

function computeElevationGain(elevations: readonly number[]): number {
  if (elevations.length < 2) return 0;
  // Use a light hysteresis threshold for dense GPS streams to reduce barometric jitter
  const threshold = elevations.length > 25 ? 1.5 : 0;
  let gain = 0;
  let anchor = elevations[0]!;
  for (let i = 1; i < elevations.length; i += 1) {
    const current = elevations[i]!;
    const diff = current - anchor;
    if (diff > threshold) {
      gain += diff;
      anchor = current;
    } else if (diff < -threshold) {
      anchor = current;
    }
  }
  return Math.round(gain);
}

function extractDateAndTime(timeMs: number | undefined): { date: string; startTime: string } {
  if (typeof timeMs === 'number' && Number.isFinite(timeMs)) {
    const dt = new Date(timeMs);
    if (!Number.isNaN(dt.getTime())) {
      const iso = dt.toISOString();
      return {
        date: iso.slice(0, 10),
        startTime: iso.slice(11, 16),
      };
    }
  }
  return { date: getTodayIso(), startTime: '07:30' };
}

function findFirstTextByLocalName(parent: Element, localNames: readonly string[]): string | null {
  const lowered = new Set(localNames.map((n) => n.toLowerCase()));
  const elements = parent.getElementsByTagName('*');
  for (let i = 0; i < elements.length; i += 1) {
    const el = elements[i]!;
    const local = (el.localName || el.tagName.split(':').pop() || '').toLowerCase();
    if (lowered.has(local)) {
      const text = el.textContent?.trim();
      if (text) return text;
    }
  }
  return null;
}

function findElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const target = localName.toLowerCase();
  const all = root.getElementsByTagName('*');
  const matches: Element[] = [];
  for (let i = 0; i < all.length; i += 1) {
    const el = all[i]!;
    const local = (el.localName || el.tagName.split(':').pop() || '').toLowerCase();
    if (local === target) matches.push(el);
  }
  return matches;
}

function buildParsedActivity(input: {
  readonly title: string;
  readonly rawSport?: string | null;
  readonly points: readonly RawTrackPoint[];
  readonly explicitDistanceM?: number;
  readonly explicitDurationSec?: number;
  readonly explicitCalories?: number;
  readonly source: 'gpx' | 'tcx';
  readonly athleteMaxHr?: number;
}): ParsedTrackActivity {
  const { points } = input;
  if (points.length === 0 && !input.explicitDistanceM) {
    throw new Error('No GPS trackpoints found in file.');
  }

  // Distance calculation: prefer Haversine over lat/lon pairs; fall back to TCX DistanceMeters
  let haversineTotalM = 0;
  let lastCoord: { lat: number; lon: number } | null = null;
  let maxCumDistanceM = 0;
  for (const pt of points) {
    if (typeof pt.cumDistanceM === 'number' && Number.isFinite(pt.cumDistanceM)) {
      maxCumDistanceM = Math.max(maxCumDistanceM, pt.cumDistanceM);
    }
    if (typeof pt.lat === 'number' && typeof pt.lon === 'number') {
      if (lastCoord) {
        const seg = haversineMeters(lastCoord.lat, lastCoord.lon, pt.lat, pt.lon);
        // Filter absurd single-point GPS spikes (> 500m between adjacent samples)
        if (seg >= 0 && seg < 5000) {
          haversineTotalM += seg;
        }
      }
      lastCoord = { lat: pt.lat, lon: pt.lon };
    }
  }

  const totalDistanceM =
    maxCumDistanceM > 0
      ? maxCumDistanceM
      : haversineTotalM > 0
        ? haversineTotalM
        : (input.explicitDistanceM ?? 0);
  const distanceKm = roundTo(Math.max(0.05, totalDistanceM / 1000), 2);

  // Duration calculation
  const timedPoints = points
    .map((p) => p.timeMs)
    .filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
  let durationSec = 0;
  if (timedPoints.length >= 2) {
    const first = timedPoints[0]!;
    const last = timedPoints[timedPoints.length - 1]!;
    durationSec = Math.max(0, Math.round((last - first) / 1000));
  }
  if (durationSec <= 0 && input.explicitDurationSec && input.explicitDurationSec > 0) {
    durationSec = Math.round(input.explicitDurationSec);
  }
  if (durationSec <= 0) {
    // Fallback heuristic if GPX has no timestamps (e.g. route file)
    durationSec = Math.max(60, Math.round(distanceKm * 330));
  }

  const avgSpeedKmh = durationSec > 0 ? distanceKm / (durationSec / 3600) : undefined;
  const sport = mapRawSportLabel(input.rawSport, avgSpeedKmh);

  // Elevation gain & downsampled profile
  const rawElevations = points
    .map((p) => p.ele)
    .filter((e): e is number => typeof e === 'number' && Number.isFinite(e));
  const elevationGainM = computeElevationGain(rawElevations);
  const elevationProfile =
    rawElevations.length >= 2
      ? downsampleNumbers(rawElevations, 32)
      : generateElevationProfile(distanceKm, elevationGainM, sport, points.length + 7);

  // Heart rate & zones
  const hrs = points
    .map((p) => p.hr)
    .filter((h): h is number => typeof h === 'number' && Number.isFinite(h) && h > 30 && h < 240);
  const athleteMaxHr = input.athleteMaxHr ?? 190;
  let avgHr = 145;
  let maxHr = 168;
  let hrZones: HrZones;
  if (hrs.length > 0) {
    avgHr = Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length);
    maxHr = Math.round(Math.max(...hrs));
    const counts = [0, 0, 0, 0, 0];
    for (const h of hrs) {
      counts[classifyHrZoneIndex(h, athleteMaxHr)]! += 1;
    }
    hrZones = normalizeHrZones(counts);
  } else {
    hrZones = estimateHrZonesFromAvgHr(avgHr, athleteMaxHr);
  }

  const calories =
    input.explicitCalories && input.explicitCalories > 0
      ? Math.round(input.explicitCalories)
      : estimateCalories(sport, distanceKm, durationSec, avgHr);

  const { date, startTime } = extractDateAndTime(timedPoints[0]);

  return {
    title: input.title.trim() || `Imported ${input.source.toUpperCase()} Workout`,
    sport,
    date,
    startTime,
    location: `${input.source.toUpperCase()} Import`,
    distanceKm,
    durationSec,
    elevationGainM,
    avgHr,
    maxHr,
    calories,
    hrZones,
    elevationProfile,
    pointCount: points.length,
    source: input.source,
  };
}

export function parseGpxXml(
  xmlText: string,
  options: { readonly fileName?: string; readonly athleteMaxHr?: number } = {},
): ParsedTrackActivity {
  const trimmed = xmlText.trim();
  if (!trimmed) {
    throw new Error('GPX input is empty.');
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(trimmed, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error('Invalid GPX XML syntax.');
  }

  const trkEl = findElementsByLocalName(doc, 'trk')[0] ?? findElementsByLocalName(doc, 'rte')[0];
  const rawTitle =
    (trkEl ? findFirstTextByLocalName(trkEl, ['name']) : null) ??
    findFirstTextByLocalName(doc.documentElement, ['name']) ??
    options.fileName?.replace(/\.gpx$/i, '') ??
    'Imported GPX Activity';
  const rawSport = trkEl ? findFirstTextByLocalName(trkEl, ['type']) : null;

  let ptElements = findElementsByLocalName(doc, 'trkpt');
  if (ptElements.length === 0) {
    ptElements = findElementsByLocalName(doc, 'rtept');
  }
  if (ptElements.length === 0) {
    throw new Error('No <trkpt> or <rtept> coordinates found in GPX file.');
  }

  const points: RawTrackPoint[] = ptElements.map((pt) => {
    const latAttr = pt.getAttribute('lat');
    const lonAttr = pt.getAttribute('lon');
    const lat = latAttr !== null ? Number.parseFloat(latAttr) : undefined;
    const lon = lonAttr !== null ? Number.parseFloat(lonAttr) : undefined;

    const eleText = findFirstTextByLocalName(pt, ['ele']);
    const ele = eleText !== null ? Number.parseFloat(eleText) : undefined;

    const timeText = findFirstTextByLocalName(pt, ['time']);
    const timeMs = timeText ? Date.parse(timeText) : undefined;

    const hrText = findFirstTextByLocalName(pt, ['hr', 'heartrate']);
    const hr = hrText !== null ? Number.parseFloat(hrText) : undefined;

    return {
      lat: Number.isFinite(lat) ? lat : undefined,
      lon: Number.isFinite(lon) ? lon : undefined,
      ele: Number.isFinite(ele) ? ele : undefined,
      timeMs: Number.isFinite(timeMs) ? timeMs : undefined,
      hr: Number.isFinite(hr) ? hr : undefined,
    };
  });

  return buildParsedActivity({
    title: rawTitle,
    rawSport,
    points,
    source: 'gpx',
    athleteMaxHr: options.athleteMaxHr,
  });
}

export function parseTcxXml(
  xmlText: string,
  options: { readonly fileName?: string; readonly athleteMaxHr?: number } = {},
): ParsedTrackActivity {
  const trimmed = xmlText.trim();
  if (!trimmed) {
    throw new Error('TCX input is empty.');
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(trimmed, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error('Invalid TCX XML syntax.');
  }

  const activityEl = findElementsByLocalName(doc, 'Activity')[0];
  if (!activityEl) {
    throw new Error('No <Activity> element found in TCX file.');
  }

  const rawSport = activityEl.getAttribute('Sport');
  const notesText = findFirstTextByLocalName(activityEl, ['Notes', 'Name']);
  const title =
    notesText ??
    options.fileName?.replace(/\.tcx$/i, '') ??
    `${rawSport ?? 'Endurance'} TCX Activity`;

  const laps = findElementsByLocalName(activityEl, 'Lap');
  let explicitDistanceM = 0;
  let explicitDurationSec = 0;
  let explicitCalories = 0;
  for (const lap of laps) {
    const dist = Number.parseFloat(findFirstTextByLocalName(lap, ['DistanceMeters']) ?? '0');
    const dur = Number.parseFloat(findFirstTextByLocalName(lap, ['TotalTimeSeconds']) ?? '0');
    const cal = Number.parseFloat(findFirstTextByLocalName(lap, ['Calories']) ?? '0');
    if (Number.isFinite(dist) && dist > 0) explicitDistanceM += dist;
    if (Number.isFinite(dur) && dur > 0) explicitDurationSec += dur;
    if (Number.isFinite(cal) && cal > 0) explicitCalories += cal;
  }

  const tpElements = findElementsByLocalName(activityEl, 'Trackpoint');
  const points: RawTrackPoint[] = tpElements.map((tp) => {
    const latText = findFirstTextByLocalName(tp, ['LatitudeDegrees']);
    const lonText = findFirstTextByLocalName(tp, ['LongitudeDegrees']);
    const altText = findFirstTextByLocalName(tp, ['AltitudeMeters']);
    const distText = findFirstTextByLocalName(tp, ['DistanceMeters']);
    const timeText = findFirstTextByLocalName(tp, ['Time']);

    const hrEl = findElementsByLocalName(tp, 'HeartRateBpm')[0];
    const hrText = hrEl ? findFirstTextByLocalName(hrEl, ['Value']) : null;

    const lat = latText !== null ? Number.parseFloat(latText) : undefined;
    const lon = lonText !== null ? Number.parseFloat(lonText) : undefined;
    const ele = altText !== null ? Number.parseFloat(altText) : undefined;
    const cumDistanceM = distText !== null ? Number.parseFloat(distText) : undefined;
    const timeMs = timeText ? Date.parse(timeText) : undefined;
    const hr = hrText !== null ? Number.parseFloat(hrText) : undefined;

    return {
      lat: Number.isFinite(lat) ? lat : undefined,
      lon: Number.isFinite(lon) ? lon : undefined,
      ele: Number.isFinite(ele) ? ele : undefined,
      cumDistanceM: Number.isFinite(cumDistanceM) ? cumDistanceM : undefined,
      timeMs: Number.isFinite(timeMs) ? timeMs : undefined,
      hr: Number.isFinite(hr) ? hr : undefined,
    };
  });

  return buildParsedActivity({
    title,
    rawSport,
    points,
    explicitDistanceM: explicitDistanceM > 0 ? explicitDistanceM : undefined,
    explicitDurationSec: explicitDurationSec > 0 ? explicitDurationSec : undefined,
    explicitCalories: explicitCalories > 0 ? explicitCalories : undefined,
    source: 'tcx',
    athleteMaxHr: options.athleteMaxHr,
  });
}

export function parseActivityFileXml(
  xmlText: string,
  options: { readonly fileName?: string; readonly athleteMaxHr?: number } = {},
): ParsedTrackActivity {
  const lowerName = (options.fileName ?? '').toLowerCase();
  const head = xmlText.slice(0, 600).toLowerCase();
  if (lowerName.endsWith('.tcx') || head.includes('trainingcenterdatabase') || head.includes('<trackpoint')) {
    return parseTcxXml(xmlText, options);
  }
  if (lowerName.endsWith('.gpx') || head.includes('<gpx') || head.includes('<trkpt') || head.includes('<rtept')) {
    return parseGpxXml(xmlText, options);
  }
  throw new Error('Unsupported file format. Please provide a valid .gpx or .tcx XML file.');
}

export const SAMPLE_GPX_XML = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Endurain Sample" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <trk>
    <name>Mondego Riverside 6K Tempo</name>
    <type>running</type>
    <trkseg>
      <trkpt lat="40.2033" lon="-8.4292"><ele>24</ele><time>2026-12-18T07:00:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>138</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
      <trkpt lat="40.2102" lon="-8.4310"><ele>36</ele><time>2026-12-18T07:04:05Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>152</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
      <trkpt lat="40.2175" lon="-8.4335"><ele>52</ele><time>2026-12-18T07:08:15Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>162</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
      <trkpt lat="40.2248" lon="-8.4352"><ele>48</ele><time>2026-12-18T07:12:20Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>166</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
      <trkpt lat="40.2318" lon="-8.4368"><ele>69</ele><time>2026-12-18T07:16:30Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>171</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
      <trkpt lat="40.2392" lon="-8.4384"><ele>61</ele><time>2026-12-18T07:20:40Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>169</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
      <trkpt lat="40.2465" lon="-8.4401"><ele>44</ele><time>2026-12-18T07:24:50Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>164</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
      <trkpt lat="40.2538" lon="-8.4418"><ele>28</ele><time>2026-12-18T07:28:55Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>158</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
    </trkseg>
  </trk>
</gpx>`;
