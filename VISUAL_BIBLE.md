# VISUAL_BIBLE.md — Auto Kalesh: Delhi Drift

## Art Direction
Stylized-realistic arcade driving simulator inspired by **GTA V** (street composition & urban density), **Forza Horizon 5** (natural sunlight, wet asphalt & PBR material response), **Taxi Life** (street-level road markings & signage), and **Mumbai Gullies** (authentic Indian architecture & atmosphere).

## Color & Lighting Rules
- **Tone Mapping**: `THREE.ACESFilmicToneMapping` with preset-tuned exposure (`1.0–1.15`).
- **Color Space**: `THREE.SRGBColorSpace` on all albedo textures.
- **IBL**: Offline procedural `<Environment>` (`<Lightformer>`) on Medium/High graphics for realistic paint, glass, and wet-road reflections.
- **4 Core Presets**:
  - **Golden Hour (Default)**: Warm low-angle sun (`#FFE4B5`), long soft shadows, balanced golden haze — never overly orange.
  - **Daylight**: Crisp mid-afternoon sun (`#FFFBEB`), clear grey asphalt (`#3B424D`), defined shadows.
  - **Night**: Cool slate-blue moonlight (`#1E293B`), warm sodium-vapor streetlamp pools, lit Connaught Place shopfronts, directional headlight `spotLight` + beam cone.
  - **Monsoon**: Overcast sky (`#64748B`), wet-asphalt puddle roughness (`0.20`), falling rain particles, wheel water spray.

## Quality Standards
- Zero pitch-black roads; always use textured grey-charcoal tarmac with normal + roughness maps.
- Zero plain-cube buildings along hero corridors; use Connaught Place colonnades, recessed shopfronts, shutters, awnings, cornices, and sculpted India Gate archways.
- Zero toy-box vehicles; all player and traffic vehicles use licensed `.glb` models.
