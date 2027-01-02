# CreaseRay v1.1.0

**[Open Live Studio](https://roamloop.github.io/creaseray/)** · [16:9 reel](https://github.com/roamloop/creaseray/releases/latest/download/hero-wide-16x9.mp4) · [9:16 reel](https://github.com/roamloop/creaseray/releases/latest/download/hero-reel-9x16.mp4) · [Fold a sample](https://github.com/roamloop/creaseray/releases/latest/download/fold.pdf) · [Setup](#setup) · [简体中文](README.zh-CN.md)

[![A veiltail reaches past the corner. Its near fin hangs over the lit sill while its rear fin disappears behind it.](public/og-preview.png)](https://roamloop.github.io/creaseray/)

Turn a photo into a moving corner billboard. Drag to see the depth, save a six-second loop, or open **Fold / Print** to put the same scene on your desk. Your photo stays in the browser.

The video and PDF links point to the latest published release. The gallery below shows published examples. To try the v1.1.0 changes locally, follow [Setup](#setup).

[![The original retriever photo beside the rendered billboard](proof/before-after.png)](https://github.com/roamloop/creaseray/releases/latest/download/photo-reel-9x16.mp4)

| [Print at actual size](https://github.com/roamloop/creaseray/releases/latest/download/fold.pdf) | [View from the marked eye position](proof/fold-view.png) |
| --- | --- |
| [![A4 sheet with cut and fold marks](proof/fold-preview.png)](https://github.com/roamloop/creaseray/releases/latest/download/fold.pdf) | [![The exported pixels projected back onto the two faces](proof/fold-view.png)](proof/strip.png) |

[Watch the photo reel](https://github.com/roamloop/creaseray/releases/latest/download/photo-reel-9x16.mp4) · [Compare three portrait crops](proof/portrait-export.png) · [Compare depth settings](proof/relief-study.png) · [Inspect the controller strip](proof/strip.png)

## Setup

If you already have `dist/`, run `npm start` and open [the studio on this computer](http://127.0.0.1:4173/). Keep the terminal open during use. Stop it with Control-C.

From source, use Node.js 22.12 or later and a browser with hardware-accelerated WebGL 2.

```sh
npm ci --ignore-scripts
npm run build
npm start
```

**Local build.** The build downloads any missing model snapshots once, checks their hashes and includes them in `dist/`. The running studio reads those files from loopback and can work disconnected. For development, `npm run dev` uses the same local snapshots.

**Slim web build.** Run `npm run build:pages` and `npm run preview:pages` to try `dist-pages/` locally. The site builds without model files or test photos. The examples work without any model requests. The first photo uses about 130 MB including [pinned Apache-2.0 models](THIRD_PARTY_NOTICES.md#model-snapshots) from Hugging Face and a 21.6 MB WebAssembly runtime from the site. The network sees normal requests for files, including your IP address. The browser processes the photo locally. Download size and caching depend on device support, browser storage and fallback selection.

Use HTTP on loopback or HTTPS for workers, WebGPU and WebCodecs. Serve the folder with its relative paths intact and `.wasm` as `application/wasm`. Neither build requires an upload service.

## 中文快速开始

1. 直接打开 **[在线工作室](https://roamloop.github.io/creaseray/)**，或在本地运行 `npm ci --ignore-scripts`、`npm run build`、`npm start`（需 Node.js 22.12+）。
2. 点右上角 **中文**，拖入照片。拖动画面看侧面，点 **修整蒙版** 可以保留或移除细节。照片只在本机处理。
3. 选 **9:16** 或 **16:9**，点 **导出** 保存六秒短片。点 **折纸打印** 预览折起后的效果，拖动滑块选帧，下载 A4 或美式信纸 PDF。按实际大小打印。
4. 点 **导出** 旁的箭头可下载 LED 展开图，或打开 **屏幕设置与 OBJ** 输入实测参数。返回时选 **保存交互网页**，下次直接用浏览器打开保存的 HTML。

## Make a clip

1. **Import photo** accepts JPG, PNG and WebP. You can also drop or paste a picture. A subject with a clear silhouette and some space around it works best. Try the veiltail, rangefinder and water lily on **Neon Crossing**, **Twilight Plaza** or **Gallery**.
2. **Drag** horizontally to orbit up to 18° each way and vertically to change eye height. Double-click or press **R** to restore the moving camera. Press **Space** on the canvas to play or pause. Scrub the timeline to pick a frame.
3. **Adjust** the relief, breakout distance and 65°–135° crease. Use **Composition** for size, position and zoom. **Use full photo** fits a continuous landscape across the two faces. When a tight crop reaches opposite sides or both the top and a side, Studio starts with the whole picture inset. For a cutout, **Refine mask** lets you keep or remove details and apply the result in place. A transparent PNG supplies its own outline. **Remove photo** clears the active import.
4. **Export** makes a vertical reel from Studio or 9:16 and a widescreen clip from 16:9. Use the arrow beside it for [all formats](proof/desktop-print-led-1440.png). Switch between English and 中文 in the upper right.

| Output | File |
| --- | --- |
| [Vertical reel](https://github.com/roamloop/creaseray/releases/latest/download/hero-reel-9x16.mp4) or [widescreen](https://github.com/roamloop/creaseray/releases/latest/download/hero-wide-16x9.mp4) | 1080 × 1920 or 1920 × 1080, 6 seconds at 30 fps |
| [Animated GIF](proof/hero-loop.gif) | 480 × 300, 6 seconds at 15 fps, 128 colors, infinite loop |
| Still image | PNG of the current view and frame |
| [A4](https://github.com/roamloop/creaseray/releases/latest/download/fold.pdf) or [US Letter](https://github.com/roamloop/creaseray/releases/latest/download/fold-letter.pdf) | Landscape PDF with trim marks, 50 mm ruler and viewing diagrams |
| [Raw LED strip](proof/strip.png) or [moving LED strip](https://github.com/roamloop/creaseray/releases/latest/download/strip-loop.mp4) | 2720 × 770, split after column 1360. The six-second movie holds one design eye. |
| [Studio rig](proof/rig.json) | JSON with dimensions, signed bend, eye position, pixel counts and gaps |
| [Offline project](proof/desktop-project-reopened-1440.png) | Editable, self-contained HTML with the active composition and original presets |

Videos are silent. WebCodecs and Mediabunny write H.264 MP4 when supported. The alternatives are WebM and a real-time MediaRecorder capture. Keep the tab visible for real-time recording. Its frame rate depends on the device.

### Reopen your work

Choose **Save offline project**. Open the resulting HTML in a browser, edit it and save a new copy. You can also drop a studio project back into the full studio. The importer reads the saved data without running the dropped file as a page.

**A photo project contains the entire resized picture**, including any hidden background. Share it only with people who may see that picture. A project saved with a sample selected omits previously imported photos. The standalone editor retains existing depth and coverage. Newly added images in that copy use their transparency or the whole frame. Reopen in the full studio for fresh model processing or measured screen tools.

## Fold or calibrate a display

Open **Fold / Print** in the top bar. Drag the slider to see the folded scene from the marked eye position, then choose **A4** or **US Letter** to save that frame as a PDF. The [design-eye preview](proof/desktop-uncut-plate-1440.png) uses the same pixels as the LED strip in **Export → Print & display**. One fit covers the entire motion so the subject can cross the illustrated sill while staying inside the physical panels.

For the [example A4 sheet](proof/fold-preview.png), print at **100%**, check the ruler, trim and fold at 134.5 mm. Both outer edges recede from you at a 90° inside angle. Center one eye 308.6 mm in front of the crease and 35.2 mm below its midpoint. Use the dimensions on your own sheet when you change the camera or paper size.

The studio rig uses two 6800 × 3850 mm faces at 5 mm pitch. Automatic orbit uses a centered design eye for physical exports. Dragging chooses an off-center one. Split the example strip into two 1360 × 770 panels in reading order.

For unequal panels, an unlit gap, a specified viewing position or a mesh, open **Export → Screen setup & OBJ**. This opens a [separate measured editor](proof/desktop-measured-screen-1440.png) with your selected art and rig. Choose **Pop-out**, **Portal** or **Fit**, refine edges and [enter or load measurements](proof/desktop-calibration-1440.png). A plain OBJ opens here directly. Change its front axis, angle and finish. The **Studio rig** remains symmetric. On return or Escape, choose [Save interactive page](proof/desktop-dirty-return-1440.png) to keep applied measurements and brush strokes. Reopen that HTML directly in a browser. **Stay** keeps editing and **Discard** returns without saving. Its film options include the scene, a three-part short and a bare controller strip.

Use active millimeters from the midpoint of the hinge. Positive axes point right, up and toward the audience. An outside right angle uses `bend = -90`. A dark hinge gap hides part of the picture without adding controller pixels. Split after the left pixel width. Confirm the mapping, scale and viewing spot on the actual installation.

## CLI and stdio MCP

[creaseray.mjs](creaseray.mjs) runs on Node.js with no package installation. It keeps the calibrated paper and wall renderer from 0.3.0. Its portable previews work offline. These commands create output folders in the current directory.

```sh
node creaseray.mjs --try --letter --out card
node creaseray.mjs --wall --open
node creaseray.mjs --wall --art poster.png --mode pop --out sign
node creaseray.mjs --rig sign/rig.json --art replacement.png --out next
node creaseray.mjs --wall --art model.obj --metal titanium --frames 72 --out turn
node creaseray.mjs --wall --art frames/ --out sequence
```

A render includes `preview.html`, `fold.pdf`, `strip.png` and `rig.json`. Use `--frames` for numbered PNGs or supply equal-size PNGs in filename order. The CLI accepts 8-bit non-interlaced PNGs and plain OBJ geometry. Triangulate concave faces first. OBJ textures and material files are ignored. A measured PNG defaults to `fit`. An explicit `window` locks a still to the specified image plane. Use `--pair` to rehearse both halves on loopback. Binding to a LAN address makes the artwork accessible to others who can reach that session.

For an MCP client, set `command` to `node`, replace the example directories with absolute paths and create the input folder first.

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

Call `creaseray_render` with `{"asset":"poster.png"}`. Use `--rig` instead of `--wall` for a measured rig, or omit both for [named dimensions](SKILL.md#copy-the-measurements). The client receives local paths, panel dimensions, split position and a small preview.

Run `npm run bundle:mcp` to create `release/creaseray-1.1.0.mcpb` locally and check its SHA-256 against [server.json](server.json). See [published releases](https://github.com/roamloop/creaseray/releases) for downloads.

## Rendering and tests

Three.js renders displaced surfaces, shadows and an inset room in WebGL 2. Compare [left](proof/desktop-orbit-left-1440.png) and [right](proof/desktop-orbit-right-1440.png) or inspect the [LED close-up](proof/led-macro.png). The photo worker limits the longest edge to 1024 px. Use inputs within 64 MiB and 110 megapixels. A single view cannot reveal hidden surfaces. Cropped limbs, hair and reflections may need a transparent PNG or a mask edit.

- `npm test` runs offline unit and compatibility tests. `npm run test:mcp` checks the unpacked CLI and stdio server.
- `npm run test:pages` builds the slim site and checks startup with network interception, the 28 MiB size limit, and fin clearance on short laptops in both languages. `npm run test:hub` additionally tests live model downloads and browser caching with the retriever fixture.
- `npm run test:reference` compares 33 calibrated outputs with the recorded 0.3.0 digests. After `npm run proof`, `npm run test:stage2` tests portrait reels, plate fit, mask edits and the return dialog. It recreates the three local portrait MP4s from the retriever and checks all eight media files at full resolution.
- `npm run check` covers both builds, browser interactions, export playback, paper, measured tools, offline reopen and distribution checks. The full suite uses Chrome, Python 3, unzip, FFmpeg, ffprobe, Poppler and the three [local CC0 fixtures](THIRD_PARTY_NOTICES.md#local-test-photographs). Their JPEG files are intentionally ignored. Follow the [restore commands](THIRD_PARTY_NOTICES.md#restore-the-test-inputs) before the browser tests. `npm run art` regenerates the sample layers. `npm run cards -- --social` renders the 1200 × 630 social image in Chrome.
- `npm run review` serves the complete studio and named review files on loopback.

The original code and sample artwork use [Apache-2.0](LICENSE). [Third-party notices](THIRD_PARTY_NOTICES.md) include model revisions, photograph credits and source links for [MPL-2.0](public/licenses/MPL-2.0.txt) components.
