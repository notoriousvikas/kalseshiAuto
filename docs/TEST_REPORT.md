# TEST_REPORT.md — Auto Kalesh

## Final Phase 8–10 Verification (`http://localhost:3000`)
- **Build & Type-Check**: `npx.cmd tsc --noEmit` and `npm.cmd run build` exited **`0`** (`/` First Load JS **`418 kB`**).
- **Console / Network**: `0` console errors, `0` uncaught page errors, `0` failed requests, `0` HTTP `>= 400` responses.
- **CC0 Audio Assets**: `9/9` Freesound CC0 1.0 MP3s in `public/assets/audio/` returned HTTP `200 OK`.
- **Phase 8 — Garage, Accessories & Persistence**:
  - Live `Top Speed` upgrade (`Lv 1/5 → Lv 2/5`, balance `₹500 → ₹350`, readout `92 km/h → 100 km/h`, next cost `₹300`).
  - Horn selector (`truck_blast`) and `TEST` preview button (`45 px`, `overflows: false`).
  - Save migration **`v3`** verified across full browser reload (`Money: 350`, `TopSpeed Lv: 2`, `Accessory: spoiler`, `Horn: truck_blast`).
  - All 3 roof/windshield accessories verified visually flush on `hero-auto-rickshaw.glb` (`max.y = 1.948 m`):
    - `marigold_garland` at `[0, 1.68, 0.865]`
    - `taxi_top` at `[0, 2.02, 0.28]`
    - `spoiler` at `[0, 2.09, -1.04]` (fixed after screenshot inspection caught initial `y = 1.88` buried inside canopy)
- **Phase 9 — Audio & Credits**:
  - `sfxVolume` mixing applied to skid, horn, collision, and `memeAudioEngine`.
  - **Settings → Comedy Audio Pack → `CC0 Safe SFX`** toggle verified live.
  - **How to Play → Asset Credits** updated to Mint.gg + Mesh2Motion (`Priya, Babu, Raju, Vikram`) and Freesound CC0 Safe Pack (stale `Michelle & Soldier` removed).
- **Phase 10 — Performance Baseline (Headless Chrome CPU SwiftShader, `1280×720`)**:
  - 38 active GLBs right-sized: `84.2 MB → 34.6 MB (-59%)`.
  - Menu load: `31,347 ms → 7,489 ms (-76%)`.
  - JS Heap: `216.4–238.5 MB → 101.9–105.2 MB (-52% to -56%)`.
  - Draw Calls (`medium`): `439–486 → 413–441` (`329–331` under Adaptive `AUTO → low @0.76x`).
  - Active scene: `193/193` assets loaded, `19` traffic vehicles, `13` rigged pedestrians, `3` cows, `3/3` wheels grounded driving, `GROUNDED (0.27m)` on-foot.

- **No-Breakdown Accident Fix (Post-Phase 10)**: Removed `AUTO BREAKDOWN!` / `wrecked` summary screen from `useGameStore.ts` and `Modals.tsx`; collisions floor health at `15 HP` with a `2.5 s` spawn grace period and `1.2 s` damage cooldown (`PlayerRickshaw.tsx`) so accidents never interrupt or end gameplay.

## Phase 11 Verification (Curved Roads, Multiplayer, Overhaul & Culling)
- **Build & Checks**: `node --check server.mjs`, `npx.cmd tsc --noEmit`, and `npm.cmd run build` exited **`0`** (`/` route `356 kB` / `444 kB` First Load JS).
- **Curved Road Geometry (`test_curved_roads.mjs`)**: `12/12` South Hub rounded block & Outer Ring corner checks passed; 3-wheeler low-speed U-turn `2.70m`, 90 km/h arc `8.90m`; sharp bends (`>20°`) reduced across all 6 OSM datasets (`connaught-place` `71→25`, `hauz-khas` `54→18`, `india-gate` `118→46`, `karol-bagh` `48→2`, `old-delhi` `236→79`, `rajouri-garden` `59→12`).
- **Real-Time Multiplayer (`test_mp_server.mjs`)**: `9/9` Socket.IO protocol checks passed (`3ms` heartbeat ping, isolated rooms, 20 Hz delta sync, stale seq rejection, horn broadcast, anti-cheat `speed_limit`/`off_road` rejection, host migration/rejoin, Dash Race CP1 sync).
- **South Hub `[F4]` Telemetry (`1280×720 @1.00x`, `medium`, headless SwiftShader CPU WebGL)**:
  - Draw Calls: **`627 → 538` (-89 DC, -14.2%)**
  - Triangles: **`1,583,641 → 1,354,227` (-229,414 tris, -14.5%)**
  - Geoms: **`613 → 539`**, Textures: **`166 → 158`**, Streamed CP chunks: **`12/28 → 6/28`**
  - Heap: `160.8 MB`, `Traffic: 19`, `NPCs/Cows: 13/3`, `Assets: 220/220 (0 err)`, `Total errors/badHTTP: 0`.
- **Visual QA (`test_overhaul_qa.mjs`)**: Verified `ov_day_hub.png`, `ov_cam_cab.png`, `ov_cam_front.png`, `ov_cp_day.png` (all 17 CP `InstancedMesh` layers restored with `frustumCulled={false}`), `ov_ig_day.png`, and `ov_hud_nav.png` (unobstructed Showdown grid + A* route + turn-by-turn hint).

## Phase 12 Verification (AAA PBR Overhaul, Delhi Atmosphere, Morning/Night & India Gate)
- **Build & Checks**: `node --check server.mjs`, `npx.cmd tsc --noEmit`, and `npm.cmd run build` exited **`0`** (`40s`, `/` route `356 kB` / `444 kB` First Load JS); `test_mp_server.mjs` passed **`9/9`** (`3ms` ping).
- **South Hub `[F4]` Telemetry (`1280×720 @1.00x`, `medium`, headless SwiftShader CPU WebGL)**:
  - Draw Calls: **`541`** (`+3` vs Phase 11 `538`, **`-86 DC` vs pre-culling `627`**)
  - Triangles: **`1,355,199`** (`+972` vs Phase 11 `1,354,227`, **`-228K tris` vs `1.58M`**)
  - Geoms: **`544`**, Textures: **`161`**, Heap: **`164.2 MB`**, `Stream: South City Hub (6/28 ch, 2 col)`
  - `Traffic: 19`, `NPCs/Cows: 13/3`, `Assets: 220/220 (0 err)`, `Total errors/badHTTP: 0`.
- **8-View Visual QA (`test_overhaul_qa.mjs`)**: Visually verified `ov_day_hub.png`, `ov_morning_hub.png` (warm apricot morning haze), `ov_night_hub.png` (glowing shopfronts, road-hugging headlight beam with zero canopy bleed), `ov_cam_cab.png`, `ov_cam_front.png`, `ov_cp_day.png` (CP colonnades + framing trees + interlocking pavers), `ov_ig_day.png` (carved Dholpur sandstone India Gate + symmetrical tree-lined Kartavya Path + heritage lamps), and `ov_hud_nav.png`.

## Phase 13 Verification (See-Through Windshield & Silky Asphalt)
- **Build & Checks**: `node --check server.mjs`, `npx.cmd tsc --noEmit`, and `npm.cmd run build` exited **`0`** (`41s`, `/` route `356 kB` / `444 kB` First Load JS).
- **South Hub `[F4]` Telemetry (`1280×720 @1.00x`, `medium`, headless SwiftShader CPU WebGL)**: `541` Draw Calls, `1,354,857` Triangles (`-342` opaque windshield shell tris carved), `544` Geoms, `161` Textures, `173.9 MB` Heap, `Frame: 99.8 ms`, `Assets: 220/220 (0 err)`, `Total errors/badHTTP: 0`.
- **Visual QA**:
  - `ov_cam_front.png`: Seated driver (`Priya`) and pink bougainvillea/fountain behind the cab are clearly visible straight through the carved windshield cutout, sky-reflective glass, wiper blade, and marigold garland.
  - `ov_cp_day.png` & `ov_night_hub.png`: All coarse grazing-angle square specks on dark asphalt cold-tar patches are completely eliminated (silky smooth bitumen sheen).

## Honest Remaining Limitations
- Automated browser tests ran under **headless Chrome CPU SwiftShader**; real hardware GPU FPS, mobile FPS, and a 10-minute memory soak test were **not** executed in this environment.
- Optional unattributed clips remain in `public/assets/audio/memes/` for local `Classic Memes` mode; switch to **CC0 Safe SFX** or replace them prior to public/commercial distribution.
- Mint.gg trees/props/cars are still natively `~19k–20k` triangles; geometry LOD / `InstancedMesh` batching remains an optional future optimization.
