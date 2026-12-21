# Credits and licenses

Every downloaded asset in this game is **CC0 (public domain)**: free for any use, including commercial, with no
attribution required. We credit the authors anyway.

| File | What it is | Source | License |
|---|---|---|---|
| `assets/models/athlete.glb` | Rigged male body ("Superhero Male", Universal Base Characters, free Standard pack). Repacked smaller (WebP textures, meshopt). Uniforms are painted on in code. | [Quaternius](https://quaternius.com/packs/universalbasecharacters.html) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `assets/env/sky-sunset.jpg` | Sky panorama, from the HDRI "Belfast Sunset (Pure Sky)" by Dimitrios Savva & Jarod Guest. Cropped to the upper half and stored as JPEG. | [Poly Haven](https://polyhaven.com/a/belfast_sunset_puresky) | [CC0 1.0](https://polyhaven.com/license) |
| `assets/tex/grass.jpg`, `grass-n.jpg` | Turf colour + normal map, "Grass 001". Resized. | [ambientCG](https://ambientcg.com/view?id=Grass001) | [CC0 1.0](https://docs.ambientcg.com/license/) |
| `assets/tex/clay.jpg`, `clay-n.jpg` | Infield clay colour + normal map, "Red Laterite Soil Stones". Resized. | [Poly Haven](https://polyhaven.com/a/red_laterite_soil_stones) | [CC0 1.0](https://polyhaven.com/license) |
| `assets/tex/brick.jpg`, `brick-n.jpg` | Red brick colour + normal map, "Red Brick 03". Resized. | [Poly Haven](https://polyhaven.com/a/red_brick_03) | [CC0 1.0](https://polyhaven.com/license) |

Everything else (stadium, crowd, caps, helmets, mitts, bats, scoreboards) is built in code in `src/scene/`.

The ballpark is laid out after a real Atlanta ballpark (wall angles and heights, seating decks and structures). It uses
no team, sponsor or venue names, logos or other trademarks.

## Bundled libraries (served from vendor/)
- three.js 0.170.0 (MIT) — vendor/three/ (core + the few addons the game uses)
- es-module-shims 1.10.1 (MIT) — vendor/es-module-shims/, only loaded on iOS before 16.4
- mp4-muxer 5.2.2 (MIT) — vendor/mp4-muxer/ (packs the pitch videos into MP4 files)
