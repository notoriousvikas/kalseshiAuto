# AI_SYSTEMS.md — Auto Kalesh

See [docs/AI_SYSTEMS.md](docs/AI_SYSTEMS.md) for the full technical specification.
- **Traffic AI**: Left-hand lane network in `src/game/ai/DelhiTraffic.tsx` with explicit FSM (`SPAWN`, `FOLLOW_LANE`, `SLOW_DOWN`, `STOP`, `TURN`, `RESUME`, `APPROACH_STOP`, `PULL_IN`, `WAIT`, `MERGE_BACK`).
- **Pedestrian AI**: Sidewalk & zebra-crossing FSM (`IDLE`, `WALK`, `WAIT_AT_CROSSING`, `CROSS`) with skeletal walk/idle animations.
- **Debug Overlay**: Press **`F3`** during gameplay (`src/game/ui/AiDebugOverlay.tsx`).
