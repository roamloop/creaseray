# CreaseRay

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-roamloop-creaseray-eaae558c/badge.svg)](https://www.tensorblock.co/mcp/servers/github-roamloop-creaseray-eaae558c)

[打开工作台，折出一片海](https://roamloop.github.io/creaseray/#zh) · [English](README.md)

打印一张纸，沿中线折起。把一只眼睛移到标记的位置，缸沿就接成了一条直线，蝠鲼的翅膀伸出了玻璃。

[![纸卡模拟画面。纸张展开时缸沿折弯，重新折起后画面在指定视点对齐。](docs/fold.gif)](https://roamloop.github.io/creaseray/#zh)

左右拖动画面，看一眼折痕两边发生了什么。也可以拖入自己的 PNG、JPG、WebP 或纯几何 OBJ，直接在浏览器里渲染。点「保存交互小样」会得到一个内嵌素材和尺寸、断网也能打开的 HTML 文件。

## 在本地试一次

下载 [creaseray.mjs](https://raw.githubusercontent.com/roamloop/creaseray/main/creaseray.mjs)，在文件所在目录运行。只用 Node.js 22 或更新版本，海水、小鱼和蝠鲼都画在这个脚本里。

```sh
node creaseray.mjs --try
```

打开 `crease/preview.html`，也可以在命令里加 `--open`。每次运行都会新建目录。点「展开」「折起」「视点」看三种角度，方向键移动，Home 键回到观看点。

### 用一张 A4 纸试折

1. 按**实际尺寸**打印 `crease/fold.pdf`，先量一量图中的 50 毫米标尺。用美式信纸时给命令加 `--letter`。
2. 对准外侧标记裁切，沿中间两个刻度折叠，左右外缘都朝自己靠近，两半成直角。
3. 从折痕中点向右 46 毫米、向上 26 毫米，再朝自己量 278 毫米。把一只眼睛或手机镜头放在这里。

[两边接上了吗？](https://github.com/roamloop/creaseray/issues/new) 留下纸张尺寸、标尺读数和偏移方向就够了，无需照片或地址。

## 让画面绕过街角

在工作台选择「转角屏」，点「编辑尺寸」，填好一块屏的实测数据，导出参数。下次换片时直接复用。

```sh
node creaseray.mjs --wall --art poster.png --out first
node creaseray.mjs --rig first/rig.json --art second.png --out second
```

第一条命令使用示例屏，第二条沿用同一场地。`strip.png` 是给播放器的展开图，`fold.pdf` 是缩比纸样，`preview.html` 用来换角度看，`rig.json` 留给下一次换片。

<details>
<summary>投影原理和场地文件示例</summary>

先找到每个输出像素在两块屏上的位置，从观察点向它连线，看这条线穿过虚拟画面的哪个位置。把那里的颜色填回屏幕，两块屏上的线条就会在这个视点接起来。

```json
{
  "left": 2500, "right": 4500, "height": 3000, "bend": -90,
  "eye": [-1520, -2090, 11600], "gap": [0, 0], "pixels": [1280, 2304, 1536]
}
```

示例是一处向外凸的街角。以折痕中点为原点，视点三项依次向右、向上、朝观众，距离单位为毫米。`bend` 写总转角，正值表示两边朝观众折起。

两侧从折痕到发光区域之间的暗边分别写进 `gap`，宽度只算发光部分。暗边会遮住一小段图。`pixels` 依次记录左宽、右宽、共同高度。示例展开图宽 3,584 像素，前 1,280 列给左边，剩余 2,304 列给右边，两面都高 1,536 像素。中间不用补空白列。

平面图默认等比放入可视范围，再缩小 3%。只有明确指定虚拟画面为 900 × 600 毫米时，才写 `"window": [900, 600]`。本地文件也可以用 [MCP 的具名格式](SKILL.md)，写出时保留原有的数组顺序。

</details>

### 换成立体模型或连续画面

将 [bob 的旗面示例](https://github.com/Bndrwe/bob/blob/689603988d84789473f795b675bbe93106859ee0/tools/gpu/scenes/flag.obj) 保存为 `flag.obj`，或换成自己从 [bob](https://github.com/Bndrwe/bob) 导出的 OBJ，运行一行命令。

```sh
node creaseray.mjs --art flag.obj --out flag
```

加 `--frames 72` 可导出转台动画。已有视频素材时，先准备一组同尺寸 PNG，用前置零给帧编号。纸样用首帧。需要 MP4 时可用 FFmpeg 合成。

```sh
node creaseray.mjs --rig first/rig.json --art source-pngs --out film
ffmpeg -framerate 24 -i film/frames/%04d.png -c:v libx264 -pix_fmt yuv420p film.mp4
```

用 `--pair` 在本机开两个窗口排练。加 `--bind IP` 后，能访问会话的人可以复制素材，只适合可信局域网。

## 让助手给同一块屏换图

把场地参数固定在本机的 MCP 服务里。在客户端填入以下 stdio 配置，替换四个路径，把 `poster.png` 放进素材目录。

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

调用 `creaseray_render` 时只传 `{"asset":"poster.png"}`。换场地时重启服务。客户端会收到本地路径、尺寸、切分列、视点和 PNG 小样。客户端配置决定模型能看到哪些结果。

不加 `--rig` 时，传 `{}` 可生成纸卡，或按 [具名字段示例](SKILL.md) 传入实测参数。素材只传文件名。有终端权限的助手也可以直接读取同目录的 `SKILL.md`。在项目里执行 `git clone https://github.com/roamloop/creaseray.git .claude/skills/creaseray` 后，便可在 Claude Code 中用 `/creaseray` 请求一份小样。

<details>
<summary>为什么建议固定场地？</summary>

在本机通过 stdio 逐一加载 88 份合成场地文件，88 张展开图均与参考渲染一致。这一步没有调用语言模型。真实屏幕仍需试播。

另一次回归在同一批已知题上各跑一次。数组改为具名字段后，原生工具调用从 **10/16 到 16/16**（`gpt-5.4`、`gpt-5.4-mini` 各 8 次），`gpt-5.4-mini-2026-03-17` 按文字输出 JSON 从 **13/16 到 11/16**。一次仍把右屏宽和共同高度写反，四次填错了画幅。32 次都生成了图片，包括这五张错误结果。模型名取自第三方兼容端返回（`third_party_compatible`），结果仅覆盖这次配置。

</details>

## 适用范围

两块等高平面、一个观看点。照片仍在虚拟平面上。折纸和大屏示例均为模拟，实际转角形状、色彩、播放格式和同步要在现场核对。

命令行读取 8 位非交错静态 PNG 和最多 8 万个三角形的 OBJ。凹多边形请先三角化。渲染器只取几何体，忽略外部纹理和材质，透明区域衬深色。单图最多 32 兆像素，每边最多 16,384 像素，序列支持 2–600 帧、合计最多 1,024 兆像素。

运行 `node --test` 可检查投影、文件处理、MCP 与本地双屏排练。

[Apache-2.0](LICENSE) · 蝠鲼、海水、小鱼与阴影均由脚本生成。
