# AI_SYSTEMS.md

## Traffic AI State Machine (`src/game/ai/DelhiTraffic.tsx`)
- **Physics**: Runs inside `<Physics>` with `type="kinematicPosition"` Rapier `RigidBody` + `CuboidCollider` per vehicle (solid collisions with player auto and on-foot character).
- **Roster (19 agents)**: `city_bus`, `school_bus`, `ambulance`, `delivery_van`, `suv`, `sedan`, `hatchback`, `auto`, `erickshaw`, `scooter`, `motorcycle`, and kerbside `bicycle` (`classic-roadster-bicycle.glb`).
- **Left-Hand Driving**: `+Z` -> `roadX + 3.4` (bicycles `+5.3`), `-Z` -> `roadX - 3.4` (bicycles `-5.3`), `+X` -> `roadZ - 3.4`, `-X` -> `roadZ + 3.4`.
- **Standard Vehicle States**: `SPAWN -> FOLLOW_LANE -> SLOW_DOWN -> STOP -> ROUNDABOUT_ARC / TURN -> RESUME`
- **Bus-Stop States**: `APPROACH_STOP -> PULL_IN -> WAIT -> MERGE_BACK`
- **Stop Reasons**: `RED_LIGHT`, `AMBER_LIGHT`, `VEHICLE_AHEAD`, `PLAYER_AHEAD` (directional forward cone), `BUS_STOP`
- **Traffic Signals**: 26s 4-phase cycle (`0–11s` `NS_GREEN`, `11–13.5s` `NS_AMBER`, `13.5–23.5s` `EW_GREEN`, `23.5–26s` `EW_AMBER`) synced live to the 9 central intersection `street-traffic-light.glb` lenses via `trafficSignalRef`.
- **Roundabout Arc**: Vehicles approaching `(0, 0, 0)` smoothly curve around the carved sandstone fountain (`r = 5.35–6.2 m`) with tangent yaw rotation.

## Pedestrian & Ambient Life
- **13 Skeletally Animated Pedestrians** (all 4 rigged CC0 characters: `priya`, `babu`, `raju`, `vikram`):
  - `WALK` / `IDLE` / `WAIT_AT_CROSSING` / `CROSS` along sidewalks & zebra crossings synced to traffic signals
  - `PARK_STROLL` on Shanti Vatika Public Park walkways
  - `CONVERSE` small groups gesturing outside Connaught Place colonnade
  - `BROWSE_STALL` near chai tapris, `WAIT_BUS_STOP` at Auto Stand, `SEATED` on Shanti Vatika bench
- **Ambient Life**: 3 peaceful roadside Indian cows (`brahman-cow.glb`, `zebu-cattle.glb`), 12 instanced soaring sky birds (`AmbientBirds`), rising chai-stall steam wisps, wind-swaying 4-species trees, and animated Blue Line Metro train.

## Developer Debug Overlay (`F3`)
- Toggle with **`F3`** during gameplay to inspect live signal phase (`NS_GREEN` / `NS_AMBER` / `EW_GREEN` / `EW_AMBER`), vehicle/pedestrian/cow counts, stuck count, and per-agent FSM states & stop reasons.
