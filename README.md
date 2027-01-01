# Auto Kalesh (`kalseshiAuto`)

A 3D open-world Delhi auto-rickshaw driving game built with **Next.js 14**, **React Three Fiber**, **Three.js**, **React Three Rapier**, **Zustand**, **Socket.IO**, **Tailwind CSS**, and **Framer Motion**.

## Features

- **7 Interconnected Delhi Districts** built from real offline OpenStreetMap road & building footprint data (`public/data/map/*.json`, ODbL 1.0):
  - **South City Hub** (`5×5` boulevard grid, Delhi Metro Blue Line viaduct, Shanti Vatika Park)
  - **Connaught Place** (Inner, Middle & Outer Circles, Central Park, Rajiv Chowk Metro gates)
  - **India Gate & Central Vista** (Kartavya Path, India Gate monument, lawns & canals)
  - **Old Delhi** (Chandni Chowk, Red Fort, Jama Masjid)
  - **Karol Bagh**, **Rajouri Garden**, and **Hauz Khas Village**
- **Game Modes:**
  - **Free Roam** — Explore Delhi by auto or on foot (`F`), accept Lapido/Tola/Suger ride bookings, grab Cutting Chai (`E`), and switch day/sunset/night & clear/monsoon rain weather.
  - **Passenger Showdown (5 Autos)** — Compete against 4 physics-driven AI rivals (`Raju`, `Bunty`, `Meera`, `Vikram`) for one shared passenger across any of the 7 Delhi districts, with safe-speed boarding (`≤23 km/h`), proximity snatching with Rapier line-of-sight wall checks, `5s` transfer protection, configurable pickup/snatch radii, and `1m Blitz` / `3m Match` timers.
  - **Dash Race (5 Autos)** — 8-checkpoint ordered road circuits across all 7 districts with route-progress ranking, live standings, and finish summaries.
  - **Sawaari Challenge & Kalesh Race** — Timed 5-minute ride target and classic circuit mode.
  - **Online Multiplayer Rooms** — Socket.IO room codes (up to 8 players) powered by `server.mjs`.
- **Full-Footprint Road Boundary & Collision System:** Spatially-indexed (`O(1)`) road corridor bounds, continuous painted yellow-black concrete curbs, park gateway bollards, smooth tangent curb sliding, and identical rules across the player, competitive AI bots, and city traffic.
- **Asset-First 3D Pipeline:** Licensed local `.glb` vehicles, rigged humanoid characters (with seated drivers/riders on scooters, motorcycles, bicycles, autos & e-rickshaws), Indian trees, and street props.

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Production Build

```bash
npm run build
npm start
```

### Type-Check & Lint

```bash
npx tsc --noEmit
npm run lint
```

### Deploy on Fly.io

This repo includes [Dockerfile](Dockerfile), [.dockerignore](.dockerignore), and [fly.toml](fly.toml) configured for `node:20-slim`, `/healthz`, Socket.IO WebSockets, and `1gb` RAM (`bom` region):

```bash
fly deploy
```

*(If `kalseshiauto` is already taken in your Fly org, update `app` in `fly.toml` or run `fly launch --copy-config`. For persistent leaderboard storage across redeploys, create a volume with `fly volumes create auto_kalesh_data --region bom --size 1` and uncomment `[mounts]` in `fly.toml`. Optionally restrict WebSocket CORS via `fly secrets set CORS_ORIGIN=https://<your-app>.fly.dev`.)*

## Controls

| Key | Action |
|---|---|
| `W` / `↑` | Accelerate / Walk |
| `S` / `↓` | Brake / Reverse |
| `A` / `D` / `←` / `→` | Steer / Strafe |
| `Space` | Handbrake Drift / Jump |
| `Shift` | Nitro Boost / Sprint |
| `Ctrl` | Crouch (On Foot) |
| `F` | Exit / Enter Auto (Free Roam & Sawaari) |
| `E` | Pickup / Drop-off / Cutting Chai |
| `H` / `J` | Horn / Hazard Lights |
| `C` | Switch Camera (Chase / First-Person) |
| `M` | Full Delhi Map & Fast Travel |
| `R` | Recover Upright |
| `F3` / `F4` | AI Debug Overlay / Dev Telemetry |
| `Esc` | Pause / Settings / Controls |

## Credits & Licensing

- **Map Data:** © OpenStreetMap contributors — **ODbL 1.0** (see [MAP_DATA_CREDITS.md](MAP_DATA_CREDITS.md)).
- **3D Models, Rigged Characters & Audio:** Licensed CC0 / permissive assets documented in [ASSET_CREDITS.md](ASSET_CREDITS.md) and [docs/ASSET_MANIFEST.md](docs/ASSET_MANIFEST.md).
- **Documentation:** See [AGENTS.md](AGENTS.md) and `docs/` for architecture, AI state machines, visual standards, and test reports.
