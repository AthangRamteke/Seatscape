# Seatscape — 3D stadium test

Step one of Seatscape: a browser-only test showing that interactive 3D seat
selection works. Event, prices and availability are **synthetic demo data**.

## Run

```
npm install
npm run dev
```

Open http://localhost:5173

## What works

- Demo venue **Marine Drive Oval** (fictional name; bowl proportions from a compact Mumbai cricket ground, field ~141 m across per OpenStreetMap): 2 tiers, 32 blocks, ~33,000 individually addressable seats
- Stadium building made in **Blender** from the same venue file, with baked soft shadows and daylight bounce (`blender/`); falls back to the code-generated building if it can't load
- Hover a block for its price and availability; click it (in 3D or the side panel) to fly in
- Seat colours: green available, red booked, yellow held, blue selected, grey unavailable
- Select up to 8 seats, with a live price summary (base + demo fee + GST on fee)
- "View from seat": the camera moves to the seat at eye height and you can look around
- Back / Esc / Reset view; responsive layout for desktop and mobile
- Night (floodlit, default) and Day lighting
- ~17,000 spectators in booked seats, LED ribbon boards, facade fins, roof trusses, parked cars, street lamps, city skyline
- Floating stand labels with starting prices; blue markers over your selected seats
- Seat card shows a rendered "view from this seat" image (a real render from the seat, not a photo)
- Players, umpires and a big screen with a demo score
- Real CC0 textures (concrete, corrugated metal roof, grass) projected onto the generated stadium (`src/scene/materials.ts`)
- Day sky is a real HDRI photo that also lights the scene and gives reflections
- Quality switch: **High** (texture relief, ambient occlusion, depth of field, film grain) and **Standard** (for integrated / mobile GPUs); picked automatically, can be changed with the Quality button, and remembered
- Camera flies along curved, eased paths; grabbing the view mid-flight hands control back
- Bloom, filmic tone mapping and a light colour grade

## Performance

- Frames render only when something changes (`frameloop="demand"`); shadows are drawn once
- Per-block level of detail (`src/scene/lod.tsx`): distant seats and spectators are simple boxes
- Integrated / mobile GPUs: resolution 1x, no AO, no reflections, no tower spotlights
- Measured on Intel UHD integrated graphics at 1280x800: ~23 ms per frame (~43 fps)

## How it is built

| Path | Role |
|---|---|
| `src/data/types.ts` | Venue / tier / block / category shapes (same shapes the backend will return) |
| `src/data/venues/*.json` | Venue definitions (tiers, rows, blocks, prices); read by the website **and** by Blender |
| `src/data/mockApi.ts` | **Mock API**: demo event, deterministic synthetic availability |
| `blender/build_stadium.py` | Builds and bakes the stadium shell headless in Blender; see `blender/README.md` |
| `src/scene/Shell.tsx` | Loads the Blender shell (GLB + lightmaps) and applies the website's materials |
| `src/data/layout.ts` | Turns any venue config into seat positions (no venue is hard-coded) |
| `src/scene/*` | React Three Fiber scene: geometry builders, seats (one InstancedMesh per block), camera rig |
| `src/ui/Overlay.tsx` | Header, side panel, seat card, summary, legend, tooltip |
| `src/scene/materials.ts` | Triplanar (world-space) texturing for geometry without UVs |
| `src/scene/quality.ts` | High / Standard quality setting |
| `public/textures`, `public/hdri` | CC0 textures and sky; see `public/ASSET_CREDITS.md` |

## Next steps

1. Django + MySQL backend: real seat inventory, timed seat holds, no double booking
2. Demo checkout (payment sandbox), booking ID, QR + PDF ticket
3. Visual polish (Blender-baked stadium shell), then cinema, then more categories
