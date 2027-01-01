# PERFORMANCE_BUDGET.md — Auto Kalesh: Delhi Drift

## Target Performance
- **Laptop / Integrated GPU**: 30–60 FPS stable
- **Discrete GPU**: 60 FPS locked

## Budgets & Controls
- **DPR**: Low `[0.75, 1]`, Medium `[1, 1.5]`, High `[1, 2]`
- **Shadow-Casting Lights**: Maximum **1** directional sun/moon light (`1024x1024` Medium, `2048x2048` High, `0` on Low)
- **Dynamic Point/Spot Lights**: Player headlight `spotLight` + up to 4 Night streetlamp `pointLight`s (disabled on Low)
- **Chunk Streaming**: Buildings & props culled outside `135m` (Low) / `175m` (Medium/High) from the player's current 56m block
- **Traffic Culling**: AI vehicles culled beyond `185m`
- **Physics**: Fixed `1/60s` Rapier step; sleeping rigid bodies (`canSleep`) for road debris; zero React `setState` in `useFrame` hot loops (HUD telemetry synced at `20 Hz`)
- **Live Telemetry**: In-game performance stats (`FPS`, `drawCalls`, `triangles`) exposed in Settings/HUD debug toggle.
