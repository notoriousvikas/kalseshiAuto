# TECHNICAL_ARCHITECTURE.md — Auto Kalesh: Delhi Drift

## Stack
- **Framework**: Next.js `14.2.28` (App Router) + React `18.3.1` + TypeScript
- **3D & Physics**: Three.js `0.169` + `@react-three/fiber@8.18` + `@react-three/drei@9.117` + `@react-three/rapier@1.5` (fixed `1/60s` timestep)
- **State & UI**: Zustand `5.x` (`localStorage` persistence) + Tailwind CSS + Framer Motion
- **Audio**: Web Audio API (`soundEngine.ts`, `memeAudioEngine.ts`) + Web Speech API (`en-IN`)

## Directory Layout
- `src/app/` — Next.js App Router entry & layout
- `src/components/GameRoot.tsx` — Dynamic client-only game loader, keyboard bindings, timers
- `src/game/engine/` — `GameCanvas.tsx` (WebGL, ACES Filmic, IBL, Lighting, Physics world)
- `src/game/vehicles/` — `PlayerRickshaw.tsx` (3-wheel raycast suspension), `AutoRickshawModel.tsx`, `GlbVehicleMesh.tsx`, `VehicleEffects.tsx`
- `src/game/physics/` — `surfaceDetector.ts` (asphalt, wet_asphalt, mud, gravel)
- `src/game/cameras/` — `GameCamera.tsx` (spring chase, Rapier raycast collision avoidance, crash cam, 1st-person, menu)
- `src/game/world/` — `IndianCity.tsx` (chunk-streamed), `DelhiLandmarks.tsx`, `DelhiMetro.tsx`, `DelhiMemeEvents.tsx`, `pbrTextures.ts`, `cityGenerator.ts`
- `src/game/ai/` — `DelhiTraffic.tsx` (left-hand lanes, traffic signals, bus stops, spacing, pedestrians)
- `src/game/missions/` — `RideMarkers.tsx`, `KaleshRace.tsx`
- `src/game/audio/` — `soundEngine.ts`, `memeAudioEngine.ts`
- `src/game/controls/` — `inputState.ts` (zero-re-render mutable input state)
- `src/game/ui/` — `MainMenu.tsx`, `GameHUD.tsx`, `RideBookingOverlay.tsx`, `CityMapModal.tsx`, `PauseMenu.tsx`, `Modals.tsx`, `MobileControls.tsx`
- `src/stores/useGameStore.ts` — Central game state
- `src/multiplayer/socketClient.ts` — Phase 4 Socket.IO scaffold
