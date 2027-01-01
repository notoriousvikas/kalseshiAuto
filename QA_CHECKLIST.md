# QA_CHECKLIST.md — Auto Kalesh: Delhi Drift

## Pre-Release Verification Status
- [x] `npx.cmd tsc --noEmit` passes with `0` errors.
- [x] `npm.cmd run build` passes with `0` errors (First Load JS `418 kB`).
- [x] Zero JavaScript console errors or uncaught page exceptions in live browser QA.
- [x] All active `.glb` models (`38` right-sized) and `9/9` CC0 `.mp3` SFX return HTTP `200`.
- [x] Player auto-rickshaw sits flush on asphalt, faces forward in chase camera, shows three-quarter view in Main Menu without UI overlap, and renders all 3 Garage accessories flush on the canopy/brow.
- [x] Traffic vehicles drive on the left, obey 4-phase signals, maintain spacing, and include buses, cars, scooters, motorcycles, e-rickshaws, and bicycles (`19` total + `13` pedestrians + `3` cows).
- [x] Day, Sunset (Golden Hour), Night (headlights + room-level facades + stars), and Monsoon Rain render legibly.
- [x] Core controls (`WASD`, `Space`, `Shift`, `E`, `F`, `H`, `J`, `M`, `C`, `R`, `F3`, `F4`, `Esc`) preserved.
- [x] Ride booking (`Lapido`/`Tola`/`Suger`), Garage customization/upgrades/repair/horn preview, `v3` save persistence, and `CC0 Safe SFX` toggle verified end-to-end.
- [ ] Hardware-accelerated desktop GPU / mobile FPS & 10-minute memory soak test *(untested — automated QA ran in headless CPU SwiftShader)*.
- [ ] Replace/remove optional unattributed clips in `public/assets/audio/memes/` before public/commercial distribution *(use **Settings → Comedy Audio Pack → CC0 Safe SFX** until then)*.
