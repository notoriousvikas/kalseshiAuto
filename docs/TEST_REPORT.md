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

## Honest Remaining Limitations
- Automated browser tests ran under **headless Chrome CPU SwiftShader**; real hardware GPU FPS, mobile FPS, and a 10-minute memory soak test were **not** executed in this environment.
- Optional unattributed clips remain in `public/assets/audio/memes/` for local `Classic Memes` mode; switch to **CC0 Safe SFX** or replace them prior to public/commercial distribution.
- Mint.gg trees/props/cars are still natively `~19k–20k` triangles; geometry LOD / `InstancedMesh` batching remains an optional future optimization.
