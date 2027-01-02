# Third-party notices

CreaseRay 1.1.0 ships the [Apache-2.0 license](LICENSE), [plain-text notices](public/NOTICE.txt) and [license texts](public/licenses/). Both static builds copy those notices and texts to their root and `licenses/`. The single-file WebGL project carries the rendering and export notices in its `studio-notices` JSON block. Its own photo remains the responsibility of the person who saved it.

## Browser software

| Component and source | License | Shipped text or source |
| --- | --- | --- |
| [three 0.180.0](https://github.com/mrdoob/three/tree/r180), including the examples modules used by the renderer | MIT | [Three.txt](public/licenses/Three.txt) |
| [mediabunny 1.66.8](https://github.com/Vanilagy/mediabunny/tree/4a470008c6ec73c0ae614d7446e84374f78770ac/src) | MPL-2.0 | [MPL-2.0.txt](public/licenses/MPL-2.0.txt) and the [1.66.8 npm source archive](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz) |
| [gifenc 1.0.3](https://github.com/mattdesl/gifenc/tree/15e2c3e65ed03c977b42fec48de59b05ee9b9f54) | MIT | [gifenc.txt](public/licenses/gifenc.txt), [additional credits](public/licenses/gifenc-credits.txt), [exact source archive](https://registry.npmjs.org/gifenc/-/gifenc-1.0.3.tgz) |
| [@huggingface/transformers 3.8.1](https://registry.npmjs.org/@huggingface/transformers/-/transformers-3.8.1.tgz) | Apache-2.0 | [Apache-2.0.txt](public/licenses/Apache-2.0.txt). The [browser build transform](scripts/browser-only.mjs) removes server-side image branches and the ignored native adapter. |
| [@huggingface/jinja 0.5.13](https://www.npmjs.com/package/@huggingface/jinja/v/0.5.13) | MIT | [Jinja.txt](public/licenses/Jinja.txt) |
| [onnxruntime-web and its onnxruntime-common 1.22.0-dev.20250409-89f8206ba4](https://github.com/microsoft/onnxruntime/tree/89f8206ba4f1c22c39e0297fb55272e8ce8cd7d0) | MIT and third-party terms | [ONNXRuntime.txt](public/licenses/ONNXRuntime.txt), [ONNXRuntime-ThirdPartyNotices.txt](public/licenses/ONNXRuntime-ThirdPartyNotices.txt) |
| [protobuf.js 7.6.6](https://www.npmjs.com/package/protobufjs/v/7.6.6) and the helper packages listed below | BSD-3-Clause | [protobufjs.txt](public/licenses/protobufjs.txt), [protobufjs-helpers.txt](public/licenses/protobufjs-helpers.txt) |
| [platform.js 1.3.6](https://www.npmjs.com/package/platform/v/1.3.6) | MIT | [Platform.txt](public/licenses/Platform.txt) |
| [guid-typescript 1.0.9](https://registry.npmjs.org/guid-typescript/-/guid-typescript-1.0.9.tgz) | ISC | [Package declaration and ISC terms](public/licenses/guid-typescript.txt) |
| [FlatBuffers 25.9.23](https://www.npmjs.com/package/flatbuffers/v/25.9.23) and [long.js 5.3.2](https://www.npmjs.com/package/long/v/5.3.2) | Apache-2.0 | [Apache-2.0.txt](public/licenses/Apache-2.0.txt) |
| [Vite 8.4.6](https://www.npmjs.com/package/vite/v/8.4.6) browser loading helpers | MIT | [Vite.txt](public/licenses/Vite.txt) |

The locked `@protobufjs` helpers are `aspromise` 1.1.2, `base64` 1.1.2, `codegen` 2.0.5, `eventemitter` 1.1.1, `fetch` 1.1.0, `float` 1.0.2, `path` 1.1.2, `pool` 1.1.0 and `utf8` 1.1.1. The table includes runtime dependencies even where a bundler can remove unused paths. [package-lock.json](package-lock.json) records exact dependency versions, package licenses and archive integrity values.

### Source availability

Mediabunny is © 2026–present Vanilagy and contributors. Its files remain under the [Mozilla Public License 2.0](https://www.mozilla.org/en-US/MPL/2.0/). The browser and offline editor use compiled output from the unmodified package. The full text ships in `licenses/MPL-2.0.txt`. Obtain the corresponding source from [commit 4a470008c6ec73c0ae614d7446e84374f78770ac](https://github.com/Vanilagy/mediabunny/tree/4a470008c6ec73c0ae614d7446e84374f78770ac/src) or extract `package/src/` from the [npm tarball](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz).

The gifenc package credits a [palette quantizer port](https://github.com/mattdesl/gifenc/blob/15e2c3e65ed03c977b42fec48de59b05ee9b9f54/src/pnnquant2.js) derived from [PnnQuant.js](https://github.com/mcychan/PnnQuant.js), whose upstream license is [MPL-2.0](https://github.com/mcychan/PnnQuant.js/blob/master/LICENSE). The [gifenc archive](https://registry.npmjs.org/gifenc/-/gifenc-1.0.3.tgz) supplies the exact source, including the named authors, quantizer and compression code. CreaseRay makes no source edits to either package.

## Model snapshots

Each [pinned revision and file hash](src/models.js) is shared by the [local model preparation script](scripts/models.mjs) and the [photo worker](src/photo.worker.js). These are the publishers’ license declarations for those revisions. The local build packages the unmodified files. The Pages build requests the required files at those hashes after a photo is opened. The offline HTML contains no model runtime or weights.

| Exact model card | Revision | License declared on the card | Files used |
| --- | --- | --- | --- |
| [onnx-community/depth-anything-v2-small](https://huggingface.co/onnx-community/depth-anything-v2-small/blob/4472b7362082ad9968fee890ca0f1e5aca36b93d/README.md) | `4472b7362082ad9968fee890ca0f1e5aca36b93d` | Apache-2.0 | q4f16 on WebGPU or q8 on WASM |
| [onnx-community/ormbg-ONNX](https://huggingface.co/onnx-community/ormbg-ONNX/blob/034e2d884afbab897e10e78fc5bb566b29533fd6/README.md) | `034e2d884afbab897e10e78fc5bb566b29533fd6` | Apache-2.0 | fp16 on WASM |
| [onnx-community/modnet-webnn](https://huggingface.co/onnx-community/modnet-webnn/blob/6af52070d14deafc5e55ce6cc4d752a322cdff76/README.md) | `6af52070d14deafc5e55ce6cc4d752a322cdff76` | Apache-2.0 | fp16 on WASM, fallback |

## Local test photographs

All three are [CC0 1.0 Universal public domain dedications](https://creativecommons.org/publicdomain/zero/1.0/). The source pages below record the creators and licenses. The copies in `tests/fixtures/` have JPEG metadata stripped. They are excluded from Git, `dist/` and `dist-pages/`. The retriever appears in selected proof images and video. The camera and bridge screenshots are ignored local checks. No photograph is a sample asset.

| Fixture | Creator and original file on Wikimedia Commons | License | Local bytes |
| --- | --- | --- | ---: |
| `bridge.jpg` | Pierre Blaché · [Tower Bridge, London at sunrise.jpg](https://commons.wikimedia.org/wiki/File:Tower_Bridge,_London_at_sunrise.jpg) | CC0 1.0 | 6,887,848 |
| `camera.jpg` | Swanie227 · [Old school camera.jpg](https://commons.wikimedia.org/wiki/File:Old_school_camera.jpg) | CC0 1.0 | 2,420,818 |
| `retriever.jpg` | Karen Arnold · [Golden-retriever-dog.jpg](https://commons.wikimedia.org/wiki/File:Golden-retriever-dog.jpg) | CC0 1.0 | 698,118 |

### Restore the test inputs

Download the **original files** from the three source pages above into a separate directory. Use the filenames shown below, replacing underscores with spaces if needed. With `jpegtran` installed, run these commands in that directory.

```sh
jpegtran -copy none -optimize 'Tower Bridge, London at sunrise.jpg' > bridge.jpg
jpegtran -copy none -optimize 'Old school camera.jpg' > camera.jpg
jpegtran -copy none -optimize Golden-retriever-dog.jpg > retriever.jpg
shasum -a 256 bridge.jpg camera.jpg retriever.jpg
```

The expected SHA-256 values are

```text
d869e95e7f10514e6b344ccbfaa05b5eaa45975d352fec6a5b7ebd809e4c01fe  bridge.jpg
0f5fc24e7eab865b0188ee98d0acb597ef2858bda2f4beae9605d2917bcbf48b  camera.jpg
950b242fe00e0cbca8054e4cbe57a580bc1bfc1e37d2daafab874f051180ccb1  retriever.jpg
```

Copy just the three matching outputs to `tests/fixtures/`. Keep them ignored. Browser checks derive the narrow and square crops from this retriever at run time. The silhouette used to test fine ear tips is drawn in the test script.

## Build and verification tools

- [sharp 0.34.5](https://github.com/lovell/sharp/blob/e0624568686516209c434de2d3c0ef6688f0811d/package.json) declares Apache-2.0. The installed [`@img/sharp-libvips-darwin-arm64` 1.2.4 package](https://www.npmjs.com/package/@img/sharp-libvips-darwin-arm64/v/1.2.4) declares LGPL-3.0-or-later and contains components with their own terms. The [libvips library](https://github.com/libvips/libvips) itself declares LGPL-2.1-or-later. This machine used libvips 8.17.3.
- Both sharp and the browser model bundling dependency are declared under `devDependencies` to keep the native image toolchain out of the production Node dependency tree. The two site folders contain the specialized browser worker. Neither folder ships a native image processor. The CLI and MCP server use Node built-ins.
- Other local tooling includes Vite 8.4.6 (MIT), Playwright Core 1.66.1 (Apache-2.0), Prettier 3.8.1 (MIT), and the host's browser, media inspection and PDF utilities. Their executables stay on the build machine. Type declarations for media capture and WebCodecs are MIT.
- CreaseRay 0.3.0 supplied the Apache-2.0 geometry, CLI, stdio protocol, paper writer and measured editor. Code changes for this version include the WebGL print projection, model worker integration and new local bundle metadata. The legacy test file is retained for compatibility checks.

The three studio scenes use original parametric geometry and generated maps. See [goldfish](scripts/goldfish.mjs), [camera and flower](scripts/objects.mjs), [baker](scripts/sculpt.mjs) and [stage renders](scripts/cards.mjs). The skyline uses generic wording and system-rendered text. No third-party brand artwork or font files are bundled. The PDF references standard built-in font names. Legal names in attributions, component identifiers, and original fixture titles identify their respective sources.
