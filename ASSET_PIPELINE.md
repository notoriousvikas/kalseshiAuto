# ASSET_PIPELINE.md — Auto Kalesh: Delhi Drift

## Pipeline Rules
1. **Verify License First**: Only use CC0 1.0, CC-BY (with attribution), or original MIT-licensed in-repo assets. Never use copyrighted commercial game rips.
2. **Format & Storage**: Store binary `.glb` models in `public/assets/models/` and register every asset in `public/assets/asset-manifest.json`.
3. **Normalization & Grounding**:
   - Inspect bounding boxes (`minY`, `size`) via Node GLB header inspection before integrating.
   - Set `offsetY = -minY * scale` so tyres sit flush on `y = 0` with a grounded contact shadow plane at `y = 0.03`.
4. **PBR Material Tuning**:
   - Clamp overly high `metalness` (`> 0.45` -> `0.22–0.25`) and `roughness` (`0.22–0.65`) so dark textures don't render pitch black under WebGL PBR.
   - Preload GLBs with `useGLTF.preload(...)` and clone scenes per instance.

## Current GLB Library (CC0 1.0 Public Domain — Mint.gg)
- `indian-auto-rickshaw.glb` (`1.58 MB`, scale `1.28`)
- `auto-rickshaw-driver.glb` (`1.35 MB`, scale `0.54`)
- `city-bus.glb` (`1.62 MB`, scale `4.6`)
- `school-bus.glb` (`2.48 MB`, scale `4.4`)
- `electric-rickshaw.glb` (`2.02 MB`, scale `1.4`)
- `retro-scooter.glb` (`1.75 MB`, scale `1.0`)
- `street-motorcycle.glb` (`2.30 MB`, scale `1.05`)
- `compact-hatchback.glb` (`1.73 MB`, scale `2.05`)
- `sedan.glb` (`2.01 MB`, scale `2.3`)
- `modern-suv.glb` (`1.92 MB`, scale `2.35`)
- `electric-delivery-van.glb` (`1.64 MB`, scale `2.4`)
- `ambulance.glb` (`1.80 MB`, scale `2.55`)
