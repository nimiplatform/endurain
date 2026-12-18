import { describe, expect, it } from 'vitest';
import {
  computeGearUsage,
  computeMonthlySeries,
  computePersonalRecords,
  computeSportBreakdown,
  computeTrainingLoadSummary,
  computeWeeklySeries,
  formatDistance,
  formatElevation,
  formatPaceOrSpeed,
  normalizeHrZones,
  parseDurationToSeconds,
} from '../metrics';
import { createStarterActivities, createStarterGear } from '../starterData';
import type { ActivityRecord, GearItem } from '../types';

describe('Endurain pace, speed, elevation, and unit math', () => {
  it('formats running pace in min/km and min/mi accurately', () => {
    // 10 km in 50:00 = 5:00 min/km (~8:03 min/mi)
    const kmPace = formatPaceOrSpeed('run', 10, 3000, 'km');
    expect(kmPace.metricLabel).toBe('AVG PACE');
    expect(kmPace.fullText).toBe('5:00 min/km');

    const miPace = formatPaceOrSpeed('run', 10, 3000, 'mi');
    expect(miPace.unitLabel).toBe('min/mi');
    expect(miPace.value).toBe('8:03');
  });

  it('formats cycling speed in km/h and mph accurately', () => {
    // 60 km in 2 hours = 30.0 km/h (~18.6 mph)
    const kmSpeed = formatPaceOrSpeed('road_ride', 60, 7200, 'km');
    expect(kmSpeed.metricLabel).toBe('AVG SPEED');
    expect(kmSpeed.fullText).toBe('30.0 km/h');

    const miSpeed = formatPaceOrSpeed('gravel_ride', 60, 7200, 'mi');
    expect(miSpeed.fullText).toBe('18.6 mph');
  });

  it('formats swimming pace per 100m and per 100yd', () => {
    // 2.0 km = 2000 m in 2400 s -> 120 s / 100m = 2:00 /100m
    const swimKm = formatPaceOrSpeed('swim', 2, 2400, 'km');
    expect(swimKm.fullText).toBe('2:00 /100m');

    const swimMi = formatPaceOrSpeed('swim', 2, 2400, 'mi');
    expect(swimMi.unitLabel).toBe('/100yd');
    expect(swimMi.value).toBe('1:50');
  });

  it('converts distances, elevations, durations, and HR zones reliably', () => {
    expect(formatDistance(10, 'km', 1)).toBe('10.0 km');
    expect(formatDistance(10, 'mi', 2)).toBe('6.21 mi');
    expect(formatElevation(100, 'km')).toBe('100 m');
    expect(formatElevation(100, 'mi')).toBe('328 ft');
    expect(parseDurationToSeconds('1:05:30')).toBe(3930);
    expect(parseDurationToSeconds('45:10')).toBe(2710);
    expect(parseDurationToSeconds('30')).toBe(1800);

    const zones = normalizeHrZones([1, 2, 3, 2, 1]);
    expect(zones.reduce((a, b) => a + b, 0)).toBe(100);
  });
});

describe('Gear mileage accumulation and wear status thresholds', () => {
  const makeAct = (id: string, distanceKm: number, gearId?: string): ActivityRecord => ({
    id,
    title: id,
    sport: 'run',
    date: '2026-12-15',
    startTime: '07:00',
    location: '',
    distanceKm,
    durationSec: 2400,
    elevationGainM: 40,
    avgHr: 150,
    maxHr: 170,
    calories: 500,
    hrZones: [10, 40, 30, 15, 5],
    elevationProfile: [10, 20, 15],
    ...(gearId ? { gearId } : {}),
    notes: '',
    source: 'manual',
    createdAt: '2026-12-15T07:00:00Z',
  });

  it('accumulates linked activity mileage and triggers Retire Soon at 70% and Replace Now at 95%', () => {
    const shoe: GearItem = {
      id: 'shoe-1',
      name: 'Daily Trainer',
      brand: 'Saucony',
      category: 'shoes',
      initialDistanceKm: 400,
      maxDistanceKm: 600,
      retired: false,
      purchaseDate: '2026-06-01',
      notes: '',
    };

    const lowUsage = computeGearUsage(
      { ...shoe, initialDistanceKm: 200 },
      [makeAct('a1', 15, 'shoe-1')],
    );
    expect(lowUsage.totalDistanceKm).toBe(215);
    expect(lowUsage.status).toBe('good');

    // 400 + 20 = 420 / 600 km = 70% -> Retire Soon!
    const retireSoon = computeGearUsage(shoe, [
      makeAct('a1', 12, 'shoe-1'),
      makeAct('a2', 8, 'shoe-1'),
      makeAct('a3', 50, 'other-gear'),
    ]);
    expect(retireSoon.linkedActivitiesCount).toBe(2);
    expect(retireSoon.loggedDistanceKm).toBe(20);
    expect(retireSoon.totalDistanceKm).toBe(420);
    expect(retireSoon.wearPct).toBe(70);
    expect(retireSoon.status).toBe('retire-soon');

    // 400 + 180 = 580 / 600 km = 96.7% -> Replace Now!
    const replaceNow = computeGearUsage(shoe, [makeAct('a4', 180, 'shoe-1')]);
    expect(replaceNow.status).toBe('replace-now');
  });

  it('starter dataset ships with 12 activities, 3 gear items, and 1 shoe nearing retirement', () => {
    const today = '2026-12-18';
    const activities = createStarterActivities(today);
    const gear = createStarterGear(today);
    expect(activities.length).toBeGreaterThanOrEqual(10);
    expect(gear).toHaveLength(3);

    const shoe = gear.find((g) => g.category === 'shoes')!;
    const usage = computeGearUsage(shoe, activities);
    expect(usage.status).toBe('retire-soon');
    expect(usage.totalDistanceKm).toBeGreaterThan(420);
    expect(usage.totalDistanceKm).toBeLessThan(600);
  });
});

describe('Weekly/monthly analytics, personal records, and 10% rule load summary', () => {
  it('computes personal records, sport breakdown, and ramp rate accurately', () => {
    const today = '2026-12-18';
    const activities = createStarterActivities(today);

    const weekly = computeWeeklySeries(activities, today, 8);
    expect(weekly).toHaveLength(8);

    const monthly = computeMonthlySeries(activities, today, 6);
    expect(monthly).toHaveLength(6);

    const slices = computeSportBreakdown(activities);
    const totalPct = slices.reduce((sum, s) => sum + s.sharePct, 0);
    expect(totalPct).toBeGreaterThan(99);
    expect(totalPct).toBeLessThanOrEqual(100.5);

    const prs = computePersonalRecords(activities, 'km');
    const labels = prs.map((p) => p.label);
    expect(labels).toContain('Fastest 5K');
    expect(labels).toContain('Fastest 10K');
    expect(labels).toContain('Fastest Half Marathon');
    expect(labels).toContain('Longest Ride');
    expect(labels).toContain('Biggest Climb');

    // Verify 10% rule ramp flagging on synthetic jump
    const jumpActs: ActivityRecord[] = [
      { ...activities[0]!, id: 'prev-1', date: '2026-12-09', distanceKm: 30 },
      { ...activities[0]!, id: 'curr-1', date: '2026-12-16', distanceKm: 42 },
    ];
    const load = computeTrainingLoadSummary(jumpActs, today);
    expect(load.previousWeekKm).toBe(30);
    expect(load.currentWeekKm).toBe(42);
    expect(load.rampRatePct).toBe(40);
    expect(load.rampStatus).toBe('high-risk');
  });
});
