# PRODUCTION_PROGRESS.md — Auto Kalesh Overhaul

## Completed Phases (1–10)
- **Phase 1 (Audit & Telemetry)**: Repo audit, `F4` telemetry overlay, collider wireframes, zero broken asset refs (`52/52` local assets verified).
- **Phase 2 (Hero Auto & Rigged Cast)**: CC0 `hero-auto-rickshaw.glb` with animated 3-wheel rig + 4 distinct 17-bone CC0 rigged Indian characters (`priya`, `babu`, `raju`, `vikram`) using Mesh2Motion clips.
- **Phase 3 (Physics, On-Foot & Camera)**: 3-wheel raycast suspension, torque/grip curves, camera-relative `WASD` on-foot locomotion (`F` enter/exit, `Shift` sprint, `Space` jump, `Ctrl` crouch, `E` chai/ride interact), orbit/zoom chase & first-person camera.
- **Phase 4 (Lighting & PBR)**: Golden-hour/day/night/monsoon presets, procedural PBR road/sidewalk textures, room-level night windows, headlights, streetlights, and `<Stars>`.
- **Phase 5 (Delhi Open World)**: 6 districts, Connaught Place, India Gate, IGI Airport, Delhi Metro, 14 CC0 Mint.gg district/tree/prop GLBs with `+Z` orientation fixes.
- **Phase 6 (Living City AI)**: 19 kinematic traffic vehicles (including bicycles), 4-phase signals, 13 rigged pedestrians, 3 cows, 12 birds, chai steam, and `F3` AI debug overlay.
- **Phase 7 (Gameplay Loops)**: Lapido/Tola/Suger ride bookings, 3D route chevron, rear-bench passenger, breakdown/repair flow, `Sawaari Challenge` bonus, and `Kalesh Race` podium standings.
- **Phase 8 (Garage & Persistence)**: Rendered `marigold_garland`/`taxi_top`/`spoiler` accessories, broken headlamp visual, active edition highlight, live stat bars, horn preview button, career stats, hardened `v3` save migration, and full `resetProgress()`.
- **Phase 9 (Audio & Licensing)**: Wired 9 CC0 1.0 Freesound clips into an optional `CC0 Safe SFX` pack + automatic fallback, fixed `sfxVolume` mixing, added upgrade chime, and updated in-game Credits.
- **Phase 10 (Performance & QA)**: Texture right-sizing (`84.2 MB → 34.6 MB`), `colliders={false}` cleanup, zero-pass radial auto contact shadow, idle re-render skip, Adaptive `AUTO` + DRS preset, Menu Load `31.3 s → 7.5 s (-76%)`, JS Heap `-53%`.

## Realism Overhaul Phases
- **Phase 1–2 (Audit & Realistic Vegetation)**: Replaced broccoli-ball trees with 6 alpha-cutout branching GLBs (`neem-real`, `banyan-real`, `peepal-real`, `palm-real`, `bougainvillea-real`, `roadside-shrub`) + grass tufts via GPU-instanced `RealisticFoliage.tsx`.
- **Phase 3 (Human Characters & Traffic Riders)**: Fixed backward `classic-roadster-bicycle.glb` (`rotY: Math.PI → 0`); added 6 seated/riding poses (`auto_driver`, `passenger`, `scooter_rider`, `motorcycle_rider`, `bicycle_rider` w/ live pedaling, `bench_seat`) and sculpted ISI commuter/full-face helmets; mounted rigged drivers/riders (and passengers) on all 5 open-body moving traffic classes (parked vehicles remain empty) + remote multiplayer autos; replaced bench-pose Babu with `sitting-man.glb` and added `casual-woman.glb` + `man-in-streetwear.glb` (7 distinct human models total).

## Remaining Environment Notes
- Automated Playwright QA runs under headless Chrome CPU SwiftShader (`1280×720`); real hardware GPU / mobile FPS and 10-minute soak tests require a local hardware-accelerated browser.
