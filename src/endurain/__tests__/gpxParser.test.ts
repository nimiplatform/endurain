import { describe, expect, it } from 'vitest';
import {
  haversineMeters,
  parseActivityFileXml,
  parseGpxXml,
  parseTcxXml,
  SAMPLE_GPX_XML,
} from '../gpxParser';

describe('GPX and TCX client-side activity parser', () => {
  it('computes realistic Haversine ground distance between two coordinates', () => {
    // ~1.11 km per 0.01 deg latitude
    const meters = haversineMeters(40.0, -8.4, 40.01, -8.4);
    expect(meters).toBeGreaterThan(1080);
    expect(meters).toBeLessThan(1140);
  });

  it('parses SAMPLE_GPX_XML trackpoints, elevation gain, HR extensions, and HR zones', () => {
    const parsed = parseActivityFileXml(SAMPLE_GPX_XML, {
      fileName: 'mondego-6k.gpx',
      athleteMaxHr: 190,
    });
    expect(parsed.source).toBe('gpx');
    expect(parsed.title).toBe('Mondego Riverside 6K Tempo');
    expect(parsed.sport).toBe('run');
    expect(parsed.date).toBe('2026-12-18');
    expect(parsed.pointCount).toBe(8);
    expect(parsed.distanceKm).toBeGreaterThan(5.0);
    expect(parsed.distanceKm).toBeLessThan(6.5);
    expect(parsed.durationSec).toBe(1735); // 28m 55s
    // Climbs: 24->36 (+12), 36->52 (+16), 48->69 (+21) = 49m
    expect(parsed.elevationGainM).toBe(49);
    expect(parsed.avgHr).toBeGreaterThan(155);
    expect(parsed.maxHr).toBe(171);
    expect(parsed.hrZones.reduce((a, b) => a + b, 0)).toBe(100);
    expect(parsed.elevationProfile).toHaveLength(8);
  });

  it('parses TCX XML cycling activity with DistanceMeters, AltitudeMeters, HR, and Calories', () => {
    const tcx = `<?xml version="1.0" encoding="UTF-8"?>
    <TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
      <Activities>
        <Activity Sport="Biking">
          <Id>2026-12-17T08:00:00Z</Id>
          <Notes>Coastal TT Loop</Notes>
          <Lap StartTime="2026-12-17T08:00:00Z">
            <TotalTimeSeconds>3600</TotalTimeSeconds>
            <DistanceMeters>32400</DistanceMeters>
            <Calories>920</Calories>
            <Track>
              <Trackpoint>
                <Time>2026-12-17T08:00:00Z</Time>
                <AltitudeMeters>50</AltitudeMeters>
                <DistanceMeters>0</DistanceMeters>
                <HeartRateBpm><Value>135</Value></HeartRateBpm>
              </Trackpoint>
              <Trackpoint>
                <Time>2026-12-17T08:30:00Z</Time>
                <AltitudeMeters>185</AltitudeMeters>
                <DistanceMeters>16200</DistanceMeters>
                <HeartRateBpm><Value>156</Value></HeartRateBpm>
              </Trackpoint>
              <Trackpoint>
                <Time>2026-12-17T09:00:00Z</Time>
                <AltitudeMeters>110</AltitudeMeters>
                <DistanceMeters>32400</DistanceMeters>
                <HeartRateBpm><Value>149</Value></HeartRateBpm>
              </Trackpoint>
            </Track>
          </Lap>
        </Activity>
      </Activities>
    </TrainingCenterDatabase>`;

    const parsed = parseTcxXml(tcx, { fileName: 'coastal-tt.tcx' });
    expect(parsed.source).toBe('tcx');
    expect(parsed.sport).toBe('road_ride');
    expect(parsed.title).toBe('Coastal TT Loop');
    expect(parsed.distanceKm).toBe(32.4);
    expect(parsed.durationSec).toBe(3600);
    expect(parsed.elevationGainM).toBe(135);
    expect(parsed.calories).toBe(920);
    expect(parsed.avgHr).toBe(147);
    expect(parsed.maxHr).toBe(156);
  });

  it('rejects empty or invalid XML cleanly', () => {
    expect(() => parseGpxXml('')).toThrow(/empty/i);
    expect(() => parseActivityFileXml('<html>not a track</html>')).toThrow(/unsupported/i);
    expect(() => parseGpxXml('<gpx><trk></trk></gpx>')).toThrow(/no <trkpt>/i);
  });
});
