> **Independent Nimi adaptation** of [endurain-project/endurain](https://github.com/endurain-project/endurain)
>
> Nimi maintains this unofficial fork. No upstream endorsement is implied. [Report issues with this version to Nimi](https://github.com/nimiplatform/nimi/issues).
>
> Upstream maintainers are welcome to take over the integration. We honor requests to remove it even when the license allows continued use. [Adaptation policy](https://github.com/nimiplatform/nimi/blob/main/OPEN_SOURCE_ADAPTATIONS.md) · [ecosystem@nimi.ai](mailto:ecosystem@nimi.ai)

# Endurain (Local-First Nimi App)

An unofficial, local-first Nimi App adaptation based on [Endurain](https://github.com/endurain-project/endurain) (upstream commit `dece710`, v0.22.3, AGPL-3.0). Not officially sponsored or endorsed by the Endurain project; see [LICENSE](./LICENSE) and [TRADEMARK.md](./TRADEMARK.md).

## Highlights

- **Activities Feed & Detail**: Filterable Run, Trail Run, Road Ride, Gravel Ride, Swim, Walk, and Hike workouts with km/mi unit switching, auto-calculated pace/speed, elevation SVG profiles, 5-zone HR bars, full Add/Edit/Delete, and client-side GPX/TCX import parsing.
- **Weekly & Monthly Training Analytics**: 8-week and 6-month distance charts, sport volume donut, personal records (5K, 10K, Half Marathon, Longest Ride, Biggest Climb), and 10% rule ramp-rate & training load summary.
- **Gear & Shoe Mileage Tracker**: Automatic mileage accumulation from linked activities, wear progress bars with **Retire Soon** / **Replace Now** warnings, and Active/Retired lifecycle management.
- **On-Demand AI Endurance Coach** (`coach` slot via Nimi Runtime): 10% rule ramp & HR zone insights, next-week training plan generator, and quick text-to-activity log parser with 1-click saving.
- **Cross-App Integration (`io.github.nimiplatform.endurain.activities.v1`)**: Passively exposes `activities.list_recent` (`effect: 'read'`) when connected to Nimi Runtime.

## Development

```bash
pnpm install
pnpm run sync
pnpm run test
pnpm run build
pnpm run build:web
pnpm run check
pnpm run pack
```
