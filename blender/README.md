# Stadium shell (Blender)

`build_stadium.py` builds the stadium **building** from the venue JSON the
website uses (`src/data/venues/<venue>.json`), so every seat lands on its
step. It bakes lighting with Cycles and writes everything the website needs to
`public/models/<venue>/`.

Seats, crowd, LED boards, floodlights, glazing glow and labels stay in the
website's code: seats must stay clickable and tied to booking data.

## Run

Blender 5.x, no add-ons. It runs in the background; you don't need to open Blender.

```powershell
& "D:\blender.exe" -b --factory-startup -P blender/build_stadium.py -- --venue src/data/venues/marine-drive-oval.json --out public/models/marine-drive-oval
```

Add `--quick` for a test build: small maps and few samples, about 15 seconds.
A full build takes a few minutes on an RTX 4050 (OptiX). It uses the GPU
automatically if Cycles finds one, otherwise the CPU (much slower).

## Output

| File | What |
|---|---|
| `shell.glb` | Geometry, Draco-compressed. UV0 is the lightmap UV. Material names are `<group>.<kind>` (e.g. `stands.tread`); the website picks the look per kind (`src/scene/Shell.tsx`). |
| `<group>_ao.jpg` | Soft shadowing (ambient occlusion): corners, under seats, under the roof. Used day and night. |
| `<group>_gi.jpg` | Daylight bounced off the stadium (sky photo + sun), stored divided by `giScale`. Day only. |
| `shell.json` | Manifest: groups, files, `giScale`. |
| `preview.png` | A quick render for checking the model. |

Groups: `stands` (terraces, 4096 px maps), `facade` (deck, outer wall,
columns, fins) and `roof` (roof slab, rafters, posts), 2048 px each.

## How the lighting is split

- **Live in the browser:** sun and floodlights, with real-time shadows.
- **Baked:** what the browser can't compute quickly. Soft occlusion, and light
  bouncing between surfaces. The bake uses the same HDRI sky and sun direction
  as the website's day mode (`src/scene/theme.ts`), so the two match.

During the bake, simple blocks stand in for the seat rows and the ground, so
the terraces darken under the seats and pick up green bounce from the grass.
They are not exported.

## Coordinates

The website is Y-up with the pitch along Z. Blender is Z-up. A website point
`(x, y, z)` is Blender `(x, -z, y)`. The glTF exporter converts back.
