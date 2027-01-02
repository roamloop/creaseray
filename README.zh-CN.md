# CreaseRay v1.1.0

**[打开在线工作台](https://roamloop.github.io/creaseray/)** · [本地运行](#本地运行) · [单文件命令行](#单文件命令行) · [English](README.md)

[![金鱼探出发光的转角屏，近处的鱼鳍垂在下沿前方，远处的鱼鳍藏在下沿后面。](public/og-preview.png)](https://roamloop.github.io/creaseray/)

把照片拖进工作台，左右转动视角，看主体探出街角大屏。可以导出六秒短片，也可以点 **折纸打印**，把同一幅画折成桌面纸卡。照片留在本机。

## 先试自己的图

1. 点右上角的 **中文**，选择 **导入照片**，或直接拖入、粘贴 JPG、PNG 或 WebP。主体轮廓清楚、四周稍有留白的照片效果更好。透明 PNG 会保留原有轮廓。
2. 横向拖动看两侧，纵向拖动改变视点高度。双击画面或按 **R** 恢复自动运镜。画面有焦点时，按空格暂停或播放。
3. 在 **调节** 里改变浮雕深度、出屏距离和转角角度。用 **修整蒙版** 保留或移除局部细节。风景照可勾选 **显示完整照片**。主体同时碰到左右两边，或同时碰到上边和侧边时，工作台会优先保留完整画幅。
4. 点 **折纸打印** 直接预览折起后的画面。拖动滑块选帧，选择 **A4** 或 **美式信纸** 下载 PDF。

[原图与转角屏对照](proof/before-after.png) · [三种裁切效果](proof/portrait-export.png) · [折纸样张](proof/fold-preview.png) · [标记视点的效果](proof/fold-view.png)

## 怎么导出

| 要交付什么 | 操作 |
| --- | --- |
| 六秒短片 | 选 **9:16** 或 **16:9**，点 **导出**。在工作台视图直接导出会得到竖屏短片。 |
| 桌面纸卡 | 点 **折纸打印** 保存 PDF，按 100% 打印。先量 50 mm 标尺，再沿外侧标记裁切、沿中线折起。根据纸上的视点图，用一只眼或手机镜头观看。 |
| 可继续编辑的网页 | 点 **导出** 旁的箭头，选择 **保存离线工程**。双击保存的 HTML 即可继续编辑。文件包含缩放后的完整照片，包括隐藏的背景，分享前请确认内容。 |
| 播放器片源 | 从 **导出** 菜单下载 **LED 展开图** 或 **LED 动态展开图**。默认片源为 2720 × 770，左屏占前 1360 列。 |
| 实测屏幕或模型 | 选 **屏幕设置与 OBJ**，输入屏幕尺寸、接缝和指定视点，或打开无贴图 OBJ。返回时选 **保存交互网页**，可保留实测参数和已应用的笔刷修改。 |

单张照片只能利用画面内的信息估计起伏。原图已裁掉的部分和主体背面无法还原。

## 本地运行

使用 Node.js 22.12 或更高版本，以及支持 WebGL 2 硬件加速的浏览器。

```sh
npm ci --ignore-scripts
npm run build
npm start
```

打开 [本机工作台](http://127.0.0.1:4173/)。构建时会下载缺少的模型并核对摘要，之后可断网使用。

用 `npm run build:pages` 和 `npm run preview:pages` 预览精简版。示例无需下载模型。首次导入照片约需下载 130 MB，含来自 Hugging Face 的[指定版本模型](THIRD_PARTY_NOTICES.md#model-snapshots)和站点提供的运行时。实际流量随设备与缓存而变。

## 单文件命令行

[creaseray.mjs](creaseray.mjs) 可单独运行。在可写目录中使用 Node.js 22.12 或更高版本，无需安装依赖。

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

从 **导出 → 屏幕设置与 OBJ** 打开实测工具。点「屏幕设置」填入两侧发光区尺寸和视点，导出场地参数，下次换图可以复用。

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

运行 `npm run bundle:mcp` 会在本地生成 `release/creaseray-1.1.0.mcpb`，并与 [server.json](server.json) 中的 SHA-256 核对。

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

运行 `npm test` 检查投影、图像、文件、MCP 与本机双屏排练。用 `npm run test:reference` 对照 v0.3.0 的 33 份校准输出。用 `npm run test:pages` 检查精简版体积、启动请求以及中英文界面的短屏间距。

[Apache-2.0](LICENSE) · [第三方声明与测试照片来源](THIRD_PARTY_NOTICES.md)
