---
name: creaseray
description: Make a pop-out photo, relief panorama or shaded OBJ on a two-panel corner, or project an existing PNG sequence. Use for a folded A4 or Letter illusion, an anamorphic corner display, or replacing a graphic on a measured screen. Produces a flat strip, interactive preview and print proof locally.
---

# CreaseRay 1.0.0

Use Node 22.12+ and the `creaseray.mjs` beside this file. Set `ENGINE` to its absolute path and run from the intended output directory.

- **Try the screen** with `node "$ENGINE" --wall --open`. For your own photo, use `node "$ENGINE" --wall --art poster.png`. The first is a simulated wall. For a real display, ask for the rig or missing dimensions before labelling any proof venue-ready.
- **Try the paper ray** with `node "$ENGINE" --try`. For US Letter add `--letter`. Show the interactive `preview.html` and point out the scale bar on `fold.pdf`.
- **Reuse a site** with `node "$ENGINE" --rig rig.json --art poster.png`. For a mesh use a triangulated OBJ, optionally with `--frames 72`. For footage supply a directory of same-size PNGs numbered with leading zeroes. Its first frame supplies the print proof.
- **Use MCP** through `creaseray_render`. When `tools/list` exposes only `asset`, the venue is already measured. Pass a basename such as `{"asset":"poster.png"}` in the configured folder. When the tool also accepts `rig`, use the named fields below. `{}` requests the built-in paper demo.
- **Choose the finish** at startup. `--mode pop` brings the separated foreground across the rim. `--mode portal` crops a landscape to fill the window. `--mode fit` retains the full rectangular artwork. A single PNG on a measured rig defaults to fit. Select `--mode auto` to pick an effect when the plane is not fixed. For an animated master add `--frames 180` and use the numbered PNGs at 30 fps. Keep the output local until delivery is requested.
- **Batch from an agent** with `node "$ENGINE" --mcp --wall --assets art --out proofs --frames 72`. Every `creaseray_render` call writes a separate sequence. On measured hardware replace `--wall` with `--rig rig.json`. Effects and frame count are host options. Do not invent tool arguments for them. An explicit `window` is for stills only.

## Copy the measurements

Example arguments for a free-standing MCP call on an outside corner:

```json
{
  "asset": "poster.png",
  "rig": {
    "left": 2500, "right": 4500, "height": 3000, "bend": -90,
    "eye": {"right_mm": -1520, "up_mm": -2090, "forward_mm": 11600},
    "gap": {"left_mm": 0, "right_mm": 0},
    "pixels": {"left_width": 1280, "right_width": 2304, "height": 1536},
    "window": null
  }
}
```

Use active sizes in mm, excluding any dark hinge edges. Keep them even if the output is downsampled. Measure the eye from the crease midpoint. Positive bend brings both edges toward the viewer. Use the total turn.

For a PNG, copy the exact requested artwork plane into `window` as `{"width_mm":900,"height_mm":600}` **only when the user specifies it**. Leave it null for auto-fit. Neither the wall dimensions nor the PNG dimensions determine this value. Omit it for meshes.

## Hand back the proof

Check the saved `rig.json` against the brief. Its compact arrays keep the original file order. For left L × H and right R × H, the file stores `[L,R,H]`. Verify `strip.png` is (L+R) × H and report the split after L columns. Check the eye view and the flat strip. Return local paths and one viewing position. The HTML contains the artwork and geometry.
