# ROADMAP.md — Auto Kalesh

All 10 production phases are complete on the local production build (`http://localhost:3000`).

- **Phase 1 — Full Codebase Audit, Stabilization & Dev Telemetry**: Fixed runtime/type errors, asset path hygiene, ground clamping, `F4` telemetry HUD, and collider wireframe toggle — **Done**
- **Phase 2 — Hero Asset Overhaul (Auto-Rickshaw & 4 Rigged Characters)**: Replaced primitives with CC0 `hero-auto-rickshaw.glb` + 3-wheel animated rig and 4 17-bone CC0 rigged Indian characters (`priya`, `babu`, `raju`, `vikram`) — **Done**
- **Phase 3 — 3-Wheel Vehicle Physics, Controls & Chase Camera**: Raycast suspension, Pacejka-inspired lateral slip, torque curve, speed-breaker response, smooth chase & first-person camera — **Done**
- **Phase 4 — Golden-Hour Look-Dev, PBR Materials & Nighttime Lighting**: ACES tone mapping, calibrated sky/day/sunset/night/monsoon presets, procedural asphalt/concrete PBR maps, room-level emissive night facades, dual headlights & streetlamp pools — **Done**
- **Phase 5 — Authentic Delhi Open World**: 6 playable districts (`Chandni Chowk Market`, `DU North Campus`, `Shanti Nagar Colony`, `Junction Railway Station`, `Cyber Hub Plaza`, `Ring Road Bypass`), CP colonnades, India Gate, IGI Airport, Delhi Metro viaduct, 14 CC0 Mint.gg architecture/foliage/prop GLBs — **Done**
- **Phase 6 — Living City (Traffic, Signals, Pedestrians & Ambient Life)**: 19 kinematic Rapier-solid vehicles (incl. 2 bicycles), 4-phase 26s traffic signals across 9 intersections, roundabout deflection, 13 rigged pedestrians, 3 Brahman/Zebu cows, 12 soaring birds, chai steam wisps, `F3` AI debug overlay — **Done**
- **Phase 7 — Core Gameplay Loops**: Lapido/Tola/Suger ride booking, elevated 3D route chevron, rear-bench boarded passenger, fare/surge/rating/bonus summary, collision penalty, non-ending accident damage (`15 HP` floor — optional Garage/Chai repair, no breakdown screen), `Sawaari Challenge` goal bonus, `Kalesh Race` podium standings & 180s timeout — **Done**
- **Phase 8 — Garage, Upgrades & Persistent Progression**: Live Garage accessories (`marigold_garland`, `taxi_top`, `spoiler`), cracked headlamp damage visual, active edition highlight, effective performance stat bars, horn preview button, career stats, hardened `v3` save migration, and full `resetProgress()` — **Done**
- **Phase 9 — Audio Polish & CC0 Safe Pack**: `sfxVolume` mixing applied across horn/skid/collision/meme engines, Garage upgrade chime, 9-clip CC0 1.0 Freesound SFX Pack wired for all 12 events with `Classic Memes` / `CC0 Safe SFX` Settings toggle and automatic fallback, updated in-game Credits — **Done**
- **Phase 10 — Performance Optimization & Final QA**: Embedded GLB textures right-sized (`84.2 MB → 34.6 MB`, `-59%`), live `<ContactShadows>` replaced with zero-pass radial decal, duplicate Rapier colliders eliminated (`colliders={false}`), Adaptive `AUTO` quality + DRS controller, extended `F4` profiler, Menu Load `31.3 s → 7.5 s (-76%)`, JS Heap `216–239 MB → 102–105 MB (-53%)`, E2E build & Playwright verification — **Done**

## Known Future / Optional Enhancements
- Hardware-accelerated GPU / mobile profiling & 10-minute memory soak test (automated QA ran in headless Chrome CPU SwiftShader).
- Geometry LOD / `InstancedMesh` batching for repeated `~19k`-triangle Mint.gg trees, benches, and building trims.
- Replace/remove unattributed optional local meme clips in `public/assets/audio/memes/` before public commercial distribution (use **Settings → Comedy Audio Pack → CC0 Safe SFX** in the meantime).
- Optional MongoDB Atlas persistence via `MONGODB_URI` (currently uses local JSON store in `data/leaderboard.json`).
