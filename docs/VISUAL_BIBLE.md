# VISUAL_BIBLE.md

## Art Direction
Stylized-realistic Delhi driving simulator with ACES Filmic tone mapping (`THREE.ACESFilmicToneMapping`), `THREE.SRGBColorSpace`, and offline procedural `<Environment>` IBL.

## Lighting Presets
- **Golden Hour (Default)**: Warm low-angle sun (`#FFE4B5`), long shadows, balanced atmospheric haze.
- **Daylight**: Crisp mid-afternoon sun (`#FFFBEB`), textured grey asphalt (`#3B424D`).
- **Night**: Cool moonlight (`#1E293B`), warm streetlamp pools, lit shopfronts, directional headlight `spotLight`.
- **Monsoon**: Overcast sky (`#64748B`), wet-asphalt puddle roughness (`0.20`), falling rain, tyre spray.

## Unacceptable Placeholder Art
- Pitch-black vehicle bodies caused by un-remapped dark textures or `metallicFactor: 1` PBR clamping.
- Plain-cube buildings along hero streets (Connaught Place uses colonnades, shutters, awnings, and cornices).
- Box/sphere-headed characters or box vehicles.
