# AGENTS.md — Auto Kalesh

Read this file and the `docs/` specifications before modifying the codebase:
- [docs/VISUAL_BIBLE.md](docs/VISUAL_BIBLE.md) — Visual standards, PBR materials, lighting, and unacceptable placeholder rules.
- [docs/ASSET_MANIFEST.md](docs/ASSET_MANIFEST.md) — Source URLs, licenses, file sizes, and usage for all external `.glb` assets.
- [docs/AI_SYSTEMS.md](docs/AI_SYSTEMS.md) — Traffic & pedestrian FSM state machines, crossing rules, and `F3` debug overlay.
- [docs/ROADMAP.md](docs/ROADMAP.md) — Phased tasks, acceptance criteria, and blockers.
- [docs/TEST_REPORT.md](docs/TEST_REPORT.md) — Verified test runs, screenshots, and measured performance.

## Commands
- Type-check: `npx.cmd tsc --noEmit`
- Build: `npm.cmd run build`
- Run production server: `npm.cmd run start` (port `3000`)

## Rules
1. **3D Game First**: Never replace 3D gameplay with static screenshots or UI-only changes.
2. **Asset-First**: Use licensed `.glb` models in `public/assets/models/` for vehicles, characters, and street props. Primitive shapes are only for invisible Rapier colliders and debug helpers.
3. **Preserve Working Systems**: Protect `WASD`/Arrows, `Space`, `Shift`, `E`, `F` (Enter/Exit), `H`, `J`, `M`, `C`, `R`, `F3` (AI Debug), `Esc`, 3-wheel raycast suspension, Lapido/Tola/Suger bookings, Meme Audio, and Kalesh Meter.
4. **Verify Visually**: Always type-check, build, run the live server, and inspect the rendered 3D scene in a browser after changes.
