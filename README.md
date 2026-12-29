# CreaseRay

[Open the corner studio](https://roamloop.github.io/creaseray/#en) · [中文](README.zh-CN.md)

Drag in a photo. Watch it reach past the edge of a corner screen. Print the same illusion on one sheet and fold it on your desk.

[![A manta ray swims out over a corner screen, then appears on a folded print. Both views are rendered locally.](docs/fold.gif)](https://roamloop.github.io/creaseray/#en)

## Start with your own image

Drop any JPG, PNG, WebP or plain OBJ into the browser. Drag across the preview to move the light and relief. Pause to frame a still. Every pixel stays on your device.

- **Pop-out** lifts the foreground subject past the top and bottom rails while keeping a soft blurred backdrop of the scene inside the recessed corner window. On the online studio, an optional local browser engine (Apache-2.0 `ormbg-ONNX` + `Depth-Anything-V2-Small`, cached once in your browser) separates products, pets and portraits against busy backgrounds and adds a **Foreground slice** slider — or switch to **Classic** instant mode and use **Refine** offline.
- **Portal** fills the corner with a landscape or streetscape driven by real monocular depth relief. Move the crop under **Framing**. A light touch on the parallax slider helps with straight buildings and text.
- **Fit** preserves the whole rectangle on the measured image plane. Choose this for artwork with type that must line up exactly.

The first two modes estimate depth from the picture. They cannot reveal a hidden side. To turn a solid object, drop in a mesh such as [this flag from bob](https://github.com/Bndrwe/bob/blob/689603988d84789473f795b675bbe93106859ee0/tools/gpu/scenes/flag.obj). Change its front axis, angle and finish.

## Take something away

| What you want | Where to look |
| --- | --- |
| A quick film | After loading a photo or OBJ, choose **Export → 6-second short**. It cuts from the aquarium to your artwork and then folds the print. The short uses the two built-in stages. |
| A file to reopen | **Interactive page** saves the editor, image and dimensions in one offline HTML file. Anyone with that file gets the artwork. |
| A folded print | Choose **Paper**, pause and export **Print & fold**. Print the default card at actual size, check the 50 mm rule and trim on the outer marks. |
| The actual pixels | Choose **Strip** and export the PNG or a **6-second strip**. Split at the left width. Both halves have the same height. The city and playback controls stay out of these files. |

For the default **paper** rig, bend the sides toward you to a right angle. From the crease midpoint, place one eye **46 mm right, 26 mm up and 278 mm toward you**. Try a phone camera. A PDF made for a large sign is a scale model.

## One file for the CLI

Download [creaseray.mjs](https://raw.githubusercontent.com/roamloop/creaseray/main/creaseray.mjs). Use Node.js 22 or later in a writable folder. No install step.

```sh
node creaseray.mjs --wall --open
```

The first run writes `crease/preview.html`, `strip.png`, `fold.pdf` and `rig.json`. Each run gets a new folder. Use `--try` for the paper ray or `--letter` for US Letter.

```sh
node creaseray.mjs --wall --art poster.png --out first
node creaseray.mjs --rig first/rig.json --mode pop --art second.png --out second
node creaseray.mjs --wall --art valley.png --mode portal --depth 0.65 --frames 180 --out panorama
node creaseray.mjs --wall --art flag.obj --metal titanium --frames 72 --out flag
```

With a measured rig, a single PNG defaults to `fit`. Use `--mode auto` to let the renderer pick. A measured `window` always locks the plane. To play existing footage, use `--art frames/` with equal-size PNGs in filename order. The first supplies the proof.

For a six-second 30 fps master, encode the 180 projected frames with an optional local encoder.

```sh
ffmpeg -framerate 30 -i panorama/frames/%04d.png -c:v libx264 -pix_fmt yuv420p panorama.mp4
```

A browser needs WebCodecs and a compatible AVC encoder for a native-size strip. For odd dimensions or unsupported sizes, keep the PNGs. A scene preview or short may use a live recording on older devices. Keep that tab visible.

<details>
<summary>Measure a real corner</summary>

In **Screen setup**, enter active panel sizes and viewing position. Save the JSON for the next artwork. A controller needs the actual pixel split.

```json
{
  "left": 2500, "right": 4500, "height": 3000, "bend": -90,
  "eye": [-1520, -2090, 11600], "gap": [0, 0], "pixels": [1280, 2304, 1536]
}
```

Measurements are in millimetres. From the crease midpoint, the axes go right, up and toward the audience. Positive bend brings the outside edges toward you. Use the total turn in degrees. Widths exclude unlit material at the hinge. Enter those two distances in `gap`. The gap hides a slice of the image without inserting extra pixels.

The first 1,280 columns of this 3,584 × 1,536 strip go left. Set `"window": [900, 600]` only for a specified 900 × 600 mm virtual image plane. You can also import [named fields](SKILL.md#copy-the-measurements). Two flat panels meet at one crease. The projection lines up from one eye position. Use the eye button to inspect the distortion from the side.

Run `--pair` for a two-window rehearsal on localhost. With `--pair --bind IP` anyone who can reach the session can copy the artwork. Check timing, brightness and the screen map on site.

</details>

## Let an agent change the artwork

Use this stdio MCP configuration with your own absolute paths. Make the artwork folder first. The wall preset keeps the geometry fixed. Call `creaseray_render` with `{"asset":"poster.png"}`.

```json
{
  "mcpServers": {
    "creaseray": {
      "command": "node",
      "args": ["/project/creaseray.mjs", "--mcp", "--wall", "--assets", "/project/art", "--out", "/project/proofs"]
    }
  }
}
```

- Replace `"--wall"` with `"--rig", "/project/rig.json"` for a measured venue. Add `"--mode", "auto"` to opt a photo into the effects. Add `"--frames", "72"` for numbered animation frames. These are host settings.
- Omit both rig options for the paper demo with `{}` or a [named request](SKILL.md#copy-the-measurements). See [SKILL.md](SKILL.md) for a shell agent.
- The client gets local paths, dimensions, a split point and a small PNG. Check what your agent shares before using private work.

<details>
<summary>Why pin a venue?</summary>

The same 88 synthetic venue files produced the reference strips through a local stdio client. In an earlier one-pass comparison on familiar cases, changing arrays to named fields moved native function calls from **10/16 to 16/16**. Text JSON went from **13/16 to 11/16**. Four responses set the wrong image plane and one swapped width and height. These third-party compatible endpoint results (`third_party_compatible`, `gpt-5.4` and `gpt-5.4-mini`, text arm `gpt-5.4-mini-2026-03-17`) describe that setup only.

</details>

## Limits and tests

The CLI accepts non-interlaced 8-bit PNGs and plain OBJ geometry up to 80,000 triangles. Triangulate concave faces before export. Textures and materials are ignored. Allow up to 32 megapixels per image, 16,384 px per side, and 2–600 frames within 1,024 megapixels total.

Run `node --test` for offline projection, image, file, MCP and loopback checks.

[Apache-2.0](LICENSE) · The aquarium, city and paper views are generated by the script.

