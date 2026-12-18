# Endurain — Private Endurance Activity & Gear Tracker

Endurain is a local-first endurance activity tracker and gear mileage manager for runners, cyclists, swimmers, and hikers. Log workouts manually or import GPX and TCX route files, inspect pace, elevation profiles, and heart-rate zones, track weekly and monthly training load and personal records, and monitor shoe and bike wear against retirement thresholds — all stored privately on your device.

## First Steps

1. **Explore your Activities feed immediately** — Endurain opens offline with 12 realistic starter endurance workouts (running, trail running, road and gravel cycling, swimming, hiking, and walking) plus 3 tracked gear items including a running shoe nearing retirement. No sign-in is required to log, import, filter, or analyze workouts.
2. **Add a workout or import GPX / TCX** — Click **Add Activity** to log distance, duration, elevation gain, heart rate, and linked gear with automatic pace or speed calculation (`min/km`, `min/mi`, `km/h`, `mph`, or `min/100m`), or click **Import GPX / TCX** to parse GPS trackpoints, elevation profiles, and heart-rate zones directly from a `.gpx` or `.tcx` file.
3. **Review Weekly & Monthly Analytics** — Open **Analytics** to inspect 8-week and 6-month distance charts, sport volume breakdown, automatic personal records (**5K**, **10K**, **Half Marathon**, **Longest Ride**, **Biggest Climb**), and your weekly mileage ramp rate against the 10% injury-prevention guideline.
4. **Track Gear & Shoe Wear** — Open **Gear** to see accumulated mileage from linked activities, color-coded wear bars (**Good**, **Retire Soon**, **Replace Now**), and one-click Active / Retired status toggles for running shoes, bikes, and drivetrain or tire components.

## Optional AI Endurance Coach (Nimi Runtime)

Open **AI Coach** from the top navigation whenever you want on-demand endurance coaching powered by your connected Nimi Runtime (`coach` slot):

- **Training Insights & 10% Rule Check** — Evaluates your recent mileage ramp rate, pace trends, and HR zone distribution to flag overtraining or injury risk and offer actionable recovery cues.
- **Next-Week Plan Generator** — Builds a structured 7-day endurance schedule tailored to your target event (5K, 10K, Half Marathon, Base Building, Multisport, or Deload) and weekly frequency.
- **Quick Post-Workout Log Parser** — Paste or dictate a plain-text workout note (for example, *"Easy 8.5 km trail run in 48 min, 220 m climb, avg HR 148 in my Saucony shoes"*) and save the parsed structured activity to your feed with one click.

If Nimi is not connected or the `coach` slot is not configured yet, running an AI action opens Nimi Center to guide setup without clearing or modifying your local workout history.

## Cross-App Activity Integration

When connected to Nimi Runtime, Endurain passively registers the local partner service `io.github.nimiplatform.endurain.activities.v1` (**Endurain · Endurance Activities**) so permitted Nimi Apps (such as nutrition trackers or daily planners) can read recent endurance workouts — including sport, distance, duration, calories, and average heart rate — via `activities.list_recent`.

Access is controlled in Nimi Home, and Endurain unregisters automatically whenever your Nimi session disconnects or is revoked.

## Data & Privacy

- All activities, elevation profiles, gear items, weekly goals, and unit preferences are stored locally in your browser's `localStorage` on this device.
- Export or restore a complete JSON backup at any time from **Analytics → Backup & Restore**.
- Only the training metrics, goals, or quick-log notes you explicitly submit inside **AI Coach** are sent to your configured Nimi Runtime model.

## Limitations

- This local-first Nimi adaptation runs entirely client-side without requiring a Python FastAPI server, PostgreSQL database, or cloud account.
- Binary `.fit` decoding, social follower feeds, and third-party Strava or Garmin Connect cloud sync from upstream Endurain are not included in this offline edition.
- AI coaching feedback and 10% rule indicators are informational training guidance and do not constitute medical advice.

## Help & Upstream Project

- Endurain Nimi adaptation & issue tracker: https://github.com/nimiplatform/endurain/issues
- Upstream Endurain project (AGPL-3.0, unofficial community fork — not officially endorsed by the Endurain project): https://github.com/endurain-project/endurain
- Upstream Endurain documentation: https://docs.endurain.com
