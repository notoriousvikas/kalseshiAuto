# CHARACTER_PIPELINE.md — Auto Kalesh: Delhi Drift

## Protagonist Requirements
- Young adult Delhi auto-rickshaw driver (22–26 yrs), natural athletic proportions, modern streetwear (oversized dark t-shirt, cargo pants, sneakers, wristwatch).
- Zero primitive (`BoxGeometry`/`SphereGeometry`) characters.

## Current Asset Status
- **Active Driver Model**: `public/assets/models/sitting-man.glb` (CC0 1.0 Public Domain, Mint.gg, `1.89m` normalized height, `1.09m` seated depth, `skins: 0`).
- **Known Limitation (Honest Report)**: `sitting-man.glb` is a static seated mesh without a humanoid skeletal rig (`skins: 0`, `animations: []`). Therefore, skeletal bone blending (hand-to-handlebar IK, independent finger grip, and skeletal head-turn bones) is not possible on this mesh without rigging it in Blender/Mixamo.
- **Current Driving Reactions**: Smooth group-level leaning into turns, subtle acceleration/braking pitch reaction, and seated alignment inside the Bajaj RE cabin.

## Modular Customization Roadmap
- Swap `sitting-man.glb` for a rigged 65-bone humanoid GLB (e.g., Blender/Mixamo-rigged CC0 character) to unlock:
  - Skeletal idle, steering, head-turn, and enter/exit animations.
  - Modular hairstyles, outfits, sneakers, sunglasses, and jackets.
