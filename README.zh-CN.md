# CreaseRay

[打开转角影棚](https://roamloop.github.io/creaseray/#zh) · [English](README.md)

把照片拖进去，看主体探出街角大屏。想把它摆上书桌，打印一张纸，沿中线折起来。

[![脚本生成的双屏和纸卡预览。蝠鲼游过窗框，同一幅画折成桌面水族箱。](docs/fold.gif)](https://roamloop.github.io/creaseray/#zh)

## 先试自己的图

浏览器能打开任意 JPG、PNG、WebP 和不带贴图的 OBJ。左右拖动画面看远近变化，停在合适的一帧再导出。照片绝不上传服务器，全程本机处理。

- **破框**会把前景主体探到转角巨幕的上下边框前方，同时把原图柔和纵深背景留在发光窗框内。线上影棚内置可选的浏览器本地 AI 引擎（纯 Apache-2.0 的 `ormbg-ONNX` 与 `Depth-Anything-V2-Small`，首次自动缓存到浏览器本地），复杂背景下的商品、宠物、人像也能干净分离并支持「前景裁切」滑块；也可以随时切回零下载的「经典」离线模式或手动「修边」。
- **全景窗**用真实单目深度把风景与街景铺满转角窗口。在「位置与构图」里移动取景范围。照片里有很多直线时，可以调低景深视差。
- **原图**保留完整画幅。海报上的文字和标识要精确对位时用这一档。

前两种模式用照片里的线索估计起伏，拍不到的背面仍然看不到。要绕着物体转动，试试 [bob 的旗帜网格](https://github.com/Bndrwe/bob/blob/689603988d84789473f795b675bbe93106859ee0/tools/gpu/scenes/flag.obj)。可以改正面朝向、转角和材质。

## 怎么导出

| 要交付什么 | 操作 |
| --- | --- |
| 一条短片 | 导入照片或模型，选「导出 → 6 秒三镜短片」。前两秒是水族箱，接着是你的作品，最后折成纸卡。短片使用内置舞台。 |
| 可继续编辑的网页 | 「交互网页」把画面、场地参数和编辑器存成一个 HTML 文件。双击即可离线打开，拿到文件的人也能拿到素材。 |
| 一张桌面纸卡 | 切到「折纸」，暂停后导出 PDF。默认纸卡按实际大小打印，先量 50 mm 标尺，再沿外侧标记裁切。 |
| 给播放器的文件 | 选「展开片源」，导出「LED 条带」PNG 或「6 秒条带视频」。按左屏宽度分割，左右等高。片源里没有夜景建筑和控制条。 |

默认纸卡的两边向自己折成直角。从折痕中点起向右 46 mm、向上 26 mm、向观众方向 278 mm，用一只眼或手机镜头看。给大屏做的 PDF 是缩比小样。

## 单文件命令行

下载 [creaseray.mjs](https://raw.githubusercontent.com/roamloop/creaseray/main/creaseray.mjs)，在可写目录用 Node.js 22 或更高版本运行，无需安装依赖。

```sh
node creaseray.mjs --wall --open
```

首次运行在 `crease/` 里生成 `preview.html`、`strip.png`、`fold.pdf` 和 `rig.json`。每次生成新文件夹。用 `--try` 生成折纸蝠鲼，用 `--letter` 切换到 US Letter 纸型。

```sh
node creaseray.mjs --wall --art poster.png --out first
node creaseray.mjs --rig first/rig.json --mode pop --art second.png --out second
node creaseray.mjs --wall --art valley.png --mode portal --depth 0.65 --frames 180 --out panorama
node creaseray.mjs --wall --art flag.obj --metal titanium --frames 72 --out flag
```

传入实测场地时，单张 PNG 默认使用 `fit`。指定 `--mode auto` 可自动选择构图。固定了 `window` 的画幅始终按指定尺寸投影。已有视频帧放进 `--art frames/`，同尺寸 PNG 按文件名排序，首帧用于小样。

180 帧可以用本地编码器合成一条每秒 30 帧的六秒片源。

```sh
ffmpeg -framerate 30 -i panorama/frames/%04d.png -c:v libx264 -pix_fmt yuv420p panorama.mp4
```

浏览器按原尺寸导出条带视频需要 WebCodecs 和支持当前尺寸的 AVC 编码器。总宽或高度是奇数，或尺寸超过编码能力时，请保留 PNG 序列。旧设备导出场景视频或三镜短片时可能改用实时录制，录制期间保持页面在前台。

<details>
<summary>怎么量一块真实的转角屏</summary>

点「屏幕设置」填入两侧发光区尺寸和视点，导出场地参数，下次换图可以复用。

```json
{
  "left": 2500, "right": 4500, "height": 3000, "bend": -90,
  "eye": [-1520, -2090, 11600], "gap": [0, 0], "pixels": [1280, 2304, 1536]
}
```

长度单位是毫米。原点在折痕中点，视点三项依次向右、向上、向观众。两侧外缘向观众折时角度为正，填写总转角度数。两侧宽度都不含接缝暗边，暗边宽度分别写进 `gap`。接缝会挡掉部分画面，不会增加空白像素列。

例子中展开图为 3584 × 1536，前 1280 列给左屏，其余给右屏。仅在指定 900 × 600 mm 虚拟画幅时填写 `"window": [900, 600]`。也可以使用[具名字段](SKILL.md#copy-the-measurements)。两块等高平面在同一条边相接，从指定视点看才会对齐。点眼睛图标可以移到侧面检查。

用 `--pair` 在本机两窗口排练。`--pair --bind IP` 允许局域网内能访问该会话的人复制素材。现场试播时还要检查同步、亮度与屏体映射。

</details>

## 让助手换图

在 MCP 客户端里配置 stdio，用自己的绝对路径替换下方示例，先建好素材目录。`--wall` 固定巨幕预设。调用 `creaseray_render` 时只传 `{"asset":"poster.png"}`。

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

- 实测场地把 `"--wall"` 换成 `"--rig", "/project/rig.json"`。需要自动构图再加 `"--mode", "auto"`。需要导出 72 帧再加 `"--frames", "72"`。这些都在启动服务时指定。
- 不固定场地时，传 `{}` 可试折纸示例，也可以[按名称传尺寸](SKILL.md#copy-the-measurements)。支持终端的助手可读取 [SKILL.md](SKILL.md)。
- 客户端会拿到本地路径、尺寸、分屏位置和小图。用私人素材前先查看客户端的数据分享设置。

<details>
<summary>为什么建议固定场地</summary>

88 份合成场地逐一通过本机 stdio 客户端回放，展开图与参考渲染一致。此前另一次已知题单次对照把数组改为具名字段，原生工具调用从 **10/16 到 16/16**，纯文字 JSON 从 **13/16 到 11/16**。四次填错画幅，一次写反宽高。数据来自第三方兼容端（`third_party_compatible`，`gpt-5.4` 和 `gpt-5.4-mini`，文字组 `gpt-5.4-mini-2026-03-17`），只覆盖这次配置。

</details>

## 处理范围

命令行读取 8 位非交错 PNG 和最多 8 万个三角形的 OBJ。凹多边形请先三角化。只读取几何体，忽略外部纹理和材质。单图最多 3200 万像素，单边最多 16384 像素，序列 2 至 600 帧，合计最多 10.24 亿像素。

运行 `node --test` 可离线检查投影、图像、文件、MCP 与本机双屏排练。

[Apache-2.0](LICENSE) · 水族箱、城市和折纸场景都由脚本绘制。
