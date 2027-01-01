# ASSET_CREDITS.md — Auto Kalesh

All tracked 3D models, animations, and procedural SFX in **Auto Kalesh** are documented below. Unattributed legacy audio clips are explicitly flagged pending Phase 9 verification/replacement.

## Hero Vehicle (Phase 2)
- **Delhi Auto-Rickshaw (`hero-auto-rickshaw.glb`)** — Source: `https://mint.gg/free-3d-models/download/auto-rickshaw` (`auto-rickshaw`), License: **CC0 1.0 Universal (Public Domain)**, Local Path: `public/assets/models/hero-auto-rickshaw.glb`, Modifications: Scaled to Bajaj RE dimensions (`2.62 × 1.29 × 1.95 m`), fused wheel geometry removed to mount animated 3-wheel rig (steerable front fork + spinning rubber tires + visible coil-spring shocks), black rear canopy texture recolored to woven Delhi yellow (`#F4C420`) preserving AO/seams.

## Rigged Humanoid Characters & Skeletal Animations (Phase 2)
- **Priya (`priya-rigged.glb`)** — Base mesh: `https://mint.gg/free-3d-models/download/realistic-young-indian-woman` (**CC0 1.0**), Motion clips: **Mesh2Motion** via `mintdotgg/free-animated-3d-characters` (`low-poly-soldier.glb`, **CC0 1.0** — `idle-a`, `walk`, `jog`, `jump-2`, `greeting`, `cheer-two-arms`), Modifications: Scaled to `1.64 m`, 17-bone `+Z` identity-rest armature & smooth LBS weights embedded.
- **Babu Bhaiya (`babu-rigged.glb`)** — Base mesh: `https://mint.gg/free-3d-models/auto-rickshaw-driver` (**CC0 1.0**), Motion clips: **Mesh2Motion** (**CC0 1.0**), Modifications: Scaled to `1.74 m`, 17-bone armature & animations embedded.
- **Raju (`raju-rigged.glb`)** — Base mesh: `https://mint.gg/free-3d-models/download/indian-man-in-kurta` (**CC0 1.0**), Motion clips: **Mesh2Motion** (**CC0 1.0**), Modifications: Scaled to `1.73 m`, 17-bone armature & animations embedded (kurta-hem hip stabilization).
- **Vikram (`vikram-rigged.glb`)** — Base mesh: `https://mint.gg/free-3d-models/casual-man` (**CC0 1.0**), Motion clips: **Mesh2Motion** (**CC0 1.0**), Modifications: Scaled to `1.76 m`, 17-bone armature & animations embedded.
- **Legacy Rigged Models (Retired from Runtime, Present on Disk)**: `michelle-rigged.glb` (`mrdoob/three.js`, MIT), `soldier-rigged.glb` (`mrdoob/three.js`, MIT).

## Vehicles & Street Props
- **Mint.gg CC0 1.0 Library** (`public/assets/models/`): `indian-auto-rickshaw.glb`, `city-bus.glb`, `school-bus.glb`, `electric-rickshaw.glb`, `retro-scooter.glb`, `street-motorcycle.glb`, `compact-hatchback.glb`, `sedan.glb`, `modern-suv.glb`, `electric-delivery-van.glb`, `ambulance.glb`, `market-stall.glb`, `food-cart.glb`, `casual-man.glb` (unused), `casual-woman.glb` (unused), `neem-tree.glb`, `banyan-tree.glb`, `palm-tree.glb`, `park-bench.glb`. License: **CC0 1.0 Universal (Public Domain)**.
- **Phase 5 Delhi Open-World District Assets (Mint.gg, Creator: Mint, CC0 1.0 Universal)**:
  - `indian-tea-stall.glb` — `https://mint.gg/free-3d-models/indian-tea-stall` (chai tapri, 19,016 tris)
  - `indian-kirana-grocery-shop.glb` — `https://mint.gg/free-3d-models/indian-kirana-grocery-shop` (corner kirana store, 19,834 tris)
  - `indian-bus-stand.glb` — `https://mint.gg/free-3d-models/indian-bus-stand` (Delhi bus shelter & ticket booth, 19,688 tris)
  - `auto-rickshaw-stand.glb` — `https://mint.gg/free-3d-models/auto-rickshaw-stand` (auto stand bay, 19,674 tris)
  - `indian-house.glb` — `https://mint.gg/free-3d-models/indian-house` (colony house w/ gate & water tank, 19,182 tris)
  - `indian-apartment-building.glb` — `https://mint.gg/free-3d-models/indian-apartment-building` (DDA-style society apartment, 18,898 tris)
  - `indian-market-shop-row.glb` — `https://mint.gg/free-3d-models/indian-market-shop-row` (bazaar shop row w/ awnings, 19,538 tris)
  - `indian-railway-station.glb` — `https://mint.gg/free-3d-models/indian-railway-station` (New Delhi Junction depot, 18,948 tris)
  - `stone-garden-fountain.glb` — `https://mint.gg/free-3d-models/stone-garden-fountain` (CP roundabout centerpiece, 18,726 tris)
  - `white-wooden-gazebo.glb` — `https://mint.gg/free-3d-models/white-wooden-gazebo` (Shanti Vatika park gazebo, 19,336 tris)
  - `street-food-kiosk.glb` — `https://mint.gg/free-3d-models/street-food-kiosk` (striped street food kiosk, 19,108 tris)
  - `peepal-tree.glb` — `https://mint.gg/free-3d-models/old-oak-tree` (renamed for Peepal canopy role, buttressed roots, 19,190 tris)
  - `street-traffic-light.glb` — `https://mint.gg/free-3d-models/street-traffic-light` (intersection traffic signal, 212 tris)
  - `bougainvillea-bush.glb` — `https://mint.gg/free-3d-models/magenta-bougainvillea-plant` (colony/park/roundabout flowering accent, 19,308 tris)
- **Phase 6 Living-City Traffic & Ambient Life Assets (Mint.gg, Creator: Mint, CC0 1.0 Universal)**:
  - `brahman-cow.glb` — `https://mint.gg/free-3d-models/brahman-cow` (white Indian street cow, 19,884 tris)
  - `zebu-cattle.glb` — `https://mint.gg/free-3d-models/zebu-cattle` (humped Indian zebu cow, 19,082 tris)
  - `classic-roadster-bicycle.glb` — `https://mint.gg/free-3d-models/classic-roadster-bicycle` (Indian roadster bicycle, 19,226 tris)
- **Unreferenced Legacy Models (Present on Disk, Not Loaded at Runtime)**: `public/assets/auto.glb` (exact byte duplicate of `indian-auto-rickshaw.glb`), `public/assets/models/auto-rickshaw-driver.glb`, `public/assets/models/man-in-streetwear.glb`, `public/assets/models/sitting-man.glb`. Pending cleanup/evaluation in later phases.

## UI & Icons
- **Auto Kalesh Favicon (`src/app/icon.svg`)** — Creator: Original project asset (Phase 1), License: Project MIT/original, Modifications: Minimal auto-rickshaw SVG icon added to eliminate `/favicon.ico` 404 console errors.

## Audio
- **Freesound CC0 Safe SFX Pack** (`public/assets/audio/` — wired in `memeAudioEngine.ts` via **Settings → Comedy Audio Pack → CC0 Safe SFX** and automatic fallback): `clown-horn.mp3`, `rimshot.mp3`, `slide-whistle.mp3`, `sad-trombone.mp3`, `chuckle.mp3`, `hearty-laugh.mp3`, `sitcom-laugh.mp3`, `dad-joke-groan.mp3`, `laugh-applause.mp3`. License: **CC0 1.0 Universal**.
- **Web Audio Synthesizer** (`src/game/audio/soundEngine.ts`): Procedural 2-stroke engine, 3 horn presets (incl. Garage preview), skid, collision, upgrade chime, footsteps, jump/land, interaction chimes, and rain/city ambience.
- **FLAGGED — Unattributed Optional Audio (`public/assets/audio/memes/`)**: 11 Hindi meme MP3s (`aayein.mp3`, `abe-sale.mp3`, `bhupender-jogi.mp3`, `heavy-driver.mp3`, `jaldi-waha-se-hato.mp3`, `khatam-tata-bye-bye.mp3`, `leather-wala-ladka.mp3`, `moye-moye.mp3`, `paisa-hi-paisa.mp3`, `piche-dekho.mp3`, `ye-kya-ho-raha-hai.mp3`). Kept only for optional local `Classic Memes` mode; switch to **CC0 Safe SFX** (or replace these files) before commercial/public distribution.

## Realistic Branching Vegetation (Realism Overhaul Phase 2)
- **Baked Branching Indian Tree & Shrub GLBs** (`public/assets/models/trees/`):
  - `neem-real.glb` (682 KB, 4,892 tris) — branching trunk/limbs + pinnate alpha-cutout leaf sprays
  - `banyan-real.glb` (653 KB, 5,308 tris) — wide overhanging canopy + hanging aerial prop roots
  - `peepal-real.glb` (686 KB, 4,892 tris) — pale-bark cathedral crown + retinted green heart-shaped leaf sprays
  - `palm-real.glb` (347 KB, 532 tris) — curved tapered trunk + 14 drooping feather fronds (`leaf-palm-frond.png`, procedural original alpha card)
  - `bougainvillea-real.glb` (464 KB, 1,308 tris) — multi-stem woody shrub + magenta-crimson bracts / green lower leaves
  - `roadside-shrub.glb` (522 KB, 852 tris) — branching leafy shrub replacing primitive dodecahedron balls
  - **Geometry Generator:** **`@dgreenheck/ez-tree`** (https://github.com/dgreenheck/ez-tree, Creator: Daniel Greenheck, License: **MIT License**)
  - **Bark PBR Maps (`Color`, `NormalGL`, `Roughness`):** **ambientCG** (`Bark001`, `Bark006`, `Bark012`, https://ambientcg.com, License: **CC0 1.0 Universal**) — resized to `512×512` locally in `public/assets/textures/trees/`
  - **Leaf Alpha-Cutout Textures (`ash.png`, `oak.png`, `aspen.png`):** **EZ-Tree Demo Assets** (https://github.com/dgreenheck/ez-tree, License: **MIT License**) — `aspen.png` retinted to Delhi Peepal green and `leaf-bougainvillea.png` magenta-bract gradient
  - **Grass Tuft Card (`grass-tuft.png`):** Original procedural alpha-cutout grass tuft texture (Project MIT/original, `public/assets/textures/trees/grass-tuft.png`)
  - **Modifications:** Normalized `minY = 0` to real-world Delhi heights, added hanging Banyan aerial prop roots, baked as standalone GLBs with `alphaMode: "MASK"` & `doubleSided: true`, and GPU-instanced via `RealisticFoliage.tsx`.

## Texture Right-Sizing Note (Performance Pass)
- Active GLBs in `public/assets/models/` were embedded-texture right-sized (`84.2 MB → 34.6 MB`, `-59%`, zero geometry/UV/bone changes): hero auto & 4 playable characters `1024/512`, large architecture/landmarks `768/512`, repeated trees/vehicles/props `512/256`.
