# CreaseRay

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-roamloop-creaseray-eaae558c/badge.svg)](https://www.tensorblock.co/mcp/servers/github-roamloop-creaseray-eaae558c)

[Fold an ocean in your browser](https://roamloop.github.io/creaseray/#en) · [中文](README.zh-CN.md)

Print one sheet. Bend the two halves toward you. From the right spot, the tank straightens out and a ray swims past the glass.

[![Simulated view of a spotted ray on a sheet that unfolds and refolds.](docs/fold.gif)](https://roamloop.github.io/creaseray/#en)

Drag the picture sideways to see the trick. Drop in a PNG, JPG, WebP or plain OBJ to try it with your own work. The browser renders it locally. **Save interactive proof** creates a self-contained HTML file with your artwork and dimensions.

## Ten seconds on a laptop

Download [creaseray.mjs](https://raw.githubusercontent.com/roamloop/creaseray/main/creaseray.mjs) into a folder. Run it there with Node.js 22 or newer. That's the whole renderer, including the scene.

```sh
node creaseray.mjs --try
```

Open `crease/preview.html` or run with `--open`. Each run creates a new folder. Pick **Flat**, **Fold** and **Eye view** to compare the printed image, a view from the side and the intended illusion. The arrow keys move the camera. Home brings it back.

### Fold the print

1. Print `crease/fold.pdf` on A4 at **actual size**. For US Letter add `--letter`. Measure the 50 mm line before trimming.
2. Cut on the outer marks. Fold through the middle marks. Bring both outside edges toward you to form a right angle.
3. Measure from the middle of the crease. Put one eye **46 mm right, 26 mm above and 278 mm toward you**. A phone camera works too.

[Did the two sides line up?](https://github.com/roamloop/creaseray/issues/new) Paper size, ruler reading and which edge was off are enough. You can leave out photos and locations.

## Take a picture around a corner

Pick **LED wall** in the browser. Enter the new dimensions under **Edit dimensions** and save the rig. Reuse it for the next picture.

```sh
node creaseray.mjs --wall --art poster.png --out first
node creaseray.mjs --rig first/rig.json --art second.png --out second
```

Send `strip.png` to the player. Use `fold.pdf` as a scale model, `preview.html` to inspect the view and `rig.json` to change the art without retyping measurements.

<details>
<summary>How the geometry works · example rig</summary>

Each output pixel has a position on one of the two panels. Trace the line from the viewer through that point to a virtual image plane. Sampling the picture there makes straight lines meet across the fold from that one viewpoint.

```json
{
  "left": 2500, "right": 4500, "height": 3000, "bend": -90,
  "eye": [-1520, -2090, 11600], "gap": [0, 0], "pixels": [1280, 2304, 1536]
}
```

This example faces outward. Distances are in millimetres from the crease midpoint. Eye coordinates go right, up and toward the audience. Positive bend brings the outer edges toward you. Use the total turn in degrees.

Active widths exclude the strip of unlit material on each side of the hinge. Record those two distances in `gap`. A nonzero gap hides a slice of the picture. `pixels` stores left width, right width and common height. Here, send the first 1,280 of 3,584 columns to the left, the rest to the right. Both are 1,536 pixels tall. No filler columns.

By default a flat image retains its aspect ratio and a 3% scale margin. Set `"window": [900, 600]` only if the design calls for an exact 900 × 600 mm virtual plane. The file reader also accepts the [named fields](SKILL.md) used by MCP. The writer keeps the original array format.

</details>

### Bring a mesh or a sequence

Save [bob’s flag mesh](https://github.com/Bndrwe/bob/blob/689603988d84789473f795b675bbe93106859ee0/tools/gpu/scenes/flag.obj) as `flag.obj` or use your own OBJ export from [bob](https://github.com/Bndrwe/bob). Run one line.

```sh
node creaseray.mjs --art flag.obj --out flag
```

Add `--frames 72` for a turntable. For footage, put equal-size PNGs in a folder, numbered with leading zeroes. The first frame supplies the print proof. FFmpeg is optional.

```sh
node creaseray.mjs --rig first/rig.json --art source-pngs --out film
ffmpeg -framerate 24 -i film/frames/%04d.png -c:v libx264 -pix_fmt yuv420p film.mp4
```

Use `--pair` for a two-window rehearsal on localhost. With `--pair --bind IP` anyone who can reach that session can copy the art. Keep rehearsals on a trusted network.

## Let an agent change the artwork

Start a stdio MCP server with a measured rig. Replace all four paths in your client settings. Put `poster.png` in the art folder.

```json
{
  "mcpServers": {
    "creaseray": {
      "command": "node",
      "args": ["/path/creaseray.mjs", "--mcp", "--rig", "/path/rig.json", "--assets", "/path/art", "--out", "/path/proofs"]
    }
  }
}
```

Call `creaseray_render` with `{"asset":"poster.png"}`. This keeps the venue fixed until restart. The client receives local paths, size, split column, viewing point and a small PNG. Your client decides what the model sees.

Without `--rig`, use `{}` for the paper demo or pass the [named measurement example](SKILL.md). Supply a basename for the artwork. For a shell-based agent, keep `SKILL.md` beside the script. To install as a Claude Code project skill, run `git clone https://github.com/roamloop/creaseray.git .claude/skills/creaseray` in your project and ask `/creaseray` to make a proof.

<details>
<summary>Why pin a venue?</summary>

We replayed 88 synthetic rigs through a local stdio client with no language model. All 88 strips matched the reference render. This checks the file path from rig to pixels. A physical screen still needs a test frame.

In a separate one-pass regression on familiar cases, replacing positional arrays with named fields changed native function calls from **10/16 to 16/16** (eight each on `gpt-5.4` and `gpt-5.4-mini`). Text JSON on `gpt-5.4-mini-2026-03-17` went from **13/16 to 11/16**. One response still swapped width and height. Four chose the wrong image plane. All 32 new calls rendered, including the five incorrect strips. These are reported IDs from a third-party compatible endpoint (`third_party_compatible`). They measure this setup only.

</details>

## Working limits

Two flat panels of equal height, one viewing point. A photo stays flat on the virtual plane. The example wall and fold are simulations. Check the venue’s corner, colour, playback format and synchronisation on site.

The CLI reads non-interlaced 8-bit PNGs and geometry from OBJ files up to 80,000 triangles. Triangulate concave faces first. External textures and materials are ignored. Transparency gets a dark backing. Allow up to 32 megapixels per image, 16,384 pixels per side and 2–600 frames within a 1,024-megapixel sequence budget.

Run `node --test` for projection, file, MCP and loopback checks.

[Apache-2.0](LICENSE) · The ray, fish, water and shadows are drawn by the script.
