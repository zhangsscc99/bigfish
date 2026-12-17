# 大鱼吞噬进化 · 扶摇出海｜标题页

巨鲲追着金鱼游向海面亮处。玩家先看到鲲有多大，再从按钮上方的八个彩色侧视图里找到自己从蝌蚪进化为神龙的路径。

[手机 390×844](cover/cover-mobile.png) · [小屏 360×740](cover/cover-small.png) · [桌面 1280×720](cover/cover-desktop.png)

## 构图与迭代

- [原版](cover/before-mobile.png)在手机上把“鹏”挤到了第二行。玩法说明占据画面中心，实机中会遇到的高阶形态只出现在文字里。
- [第一轮](cover/round1-mobile.png)移除说明卡片，手绘两行倾斜标题，配金色副标题和鱼鳍轮廓的按钮。竖屏依次排标题、追逐场景、进化图和操作区，横屏把操作区与标题放在左侧，空出右侧光束给鲲。
- 第二轮错开鲲与金鱼，拆开相邻字的笔画，增加飞溅、气泡、尾流和错相游动。保留一行摇杆与吞噬提示，避免写死摇杆位置。
- 第三轮放大末阶、调整进化图间距、压暗提示背后的珊瑚，复查小屏、横竖平板及手机横屏，压缩 WebP。
- 第四轮接入新八阶顺序（鲲 → 鹏 → 神龙）：重跑 `scripts/cover-chain.mjs` 更新 `public/cover/evolution.webp`，对侧视边距较宽的第 7 阶鹏做独立放大补偿（`1.60×`），为第 8 阶神龙按 `1.08×` 取景并保留金色外发光，避免裁切同时突出终阶气势；同步更新 `index.html` 进化图 `alt` 文案与通关文案。
- 第五轮换装「按图一重做的环日神龙」（`e64f3f3`）：基于新的 `assets/renders/stage-08-shenlong.png`（盘绕墨鳞 + 象牙白腹带 + 朱红长鬃）重跑 `scripts/cover-chain.mjs` 生成新版 `public/cover/evolution.webp` 并刷新三端实拍截图；封面主视觉与构图零冲突无需改动，象牙白腹带与朱红长鬃在深海暗底上辨识度更高。

## 实现与改图

- `index.html` 中的 `#overlay-title` 保留原生 `#btn-start`，继续由 `src/ui/hud.js` 绑定。标题的可访问名称为完整游戏名，装饰鱼群对读屏隐藏。按钮实测热区分别为 287×68、265×63、350×83 CSS 像素。
- `src/ui/cover.css` 控制安全区、布局与浮动节奏。宽高比达到 1 时切换到横版。只在系统允许动态效果时执行 CSS 动画。开局后 HUD 通过原有 `.hidden` 隐藏整层，封面动画数量归零。没有新增运行时 JS、计时器、外链字体或高阶动画表请求。
- `public/cover/title.svg` 是手绘字形，可按汉字注释寻找路径。`start.svg` 负责按钮的琥珀底和侧鳍，按钮文字在 HTML。`current.svg` 以场景的 600×500 坐标绘制水流和气泡。
- `public/cover/kun.webp` 与 `goldfish.webp` 来自仓库的斜侧鲲和侧视金鱼。三尾金鱼共用一个请求。`evolution.webp` 将 `assets/renders/stage-01…08` 八张侧视图排成一行，图标按可读性取景，与游戏实际尺寸无关。
- `public/cover/reef.webp`（竖版）和 `sea.webp`（横版）为内置 ImageGen 生成的两幅独立海底背景，提示词见文末。CSS 按画幅只请求其中一张。背景随视口铺满，人物和文字独立等比缩放。

所有发布素材已入库。部署只需 Vite，无需 Python、PIL、FFmpeg 或重建精灵表。若更换角色原画，可在仓库根目录按需执行以下命令。

```sh
ffmpeg -i assets/renders/hero-3q.png -vf 'crop=1360:1100:168:64,scale=1120:-2:flags=lanczos' -c:v libwebp -compression_level 6 -quality 86 public/cover/kun.webp
ffmpeg -i assets/renders/stage-03-goldfish.png -vf 'crop=940:564:42:230,scale=220:-2:flags=lanczos' -c:v libwebp -compression_level 6 -quality 82 public/cover/goldfish.webp
node scripts/cover-chain.mjs
```

## 首屏实测

对照 `e794507` 和本分支的生产构建。Mac 上用 Vite preview 走本地回环，Playwright Chromium 160.0.8195.19，每组 7 个新浏览器上下文取中位数，手机模拟触屏、DPR 2，桌面 DPR 1。未限速。FCP 是首次内容绘制，load 是导航起点到 loadEventEnd，均以毫秒计。该结果只描述本机浏览器，不推算线上弱网或真机耗时。

| 视口 | 上轮基线 → 环日神龙版响应体 (B) | 本轮变化 | FCP (ms) | load (ms) |
| --- | --- | --- | --- | --- |
| 390×844 | 608,516 → 611,483 | `+2.9 KiB`（其中 `evolution.webp` 为 `+2.16 KiB`：`40,198 → 42,410 B`，其余为渲染器旋转策略 +0.74 KiB） | 28 | 20.6 |
| 360×740 | 608,516 → 611,483 | `+2.9 KiB` | 28 | 20.3 |
| 1280×720 | 622,608 → 625,575 | `+2.9 KiB` | 28 | 19.5 |

体积为导航与首屏资源的 `decodedBodySize` 之和，含 HTML、样式、脚本、画面和原有首阶生态资源，按 HTTP 解压后的文件大小计，不含请求头。本轮对封面的唯一图片体积变化是 `public/cover/evolution.webp` 从 `40,198 B` 变为 `42,410 B`（`+2,212 B`），首屏仍无任何高阶精灵表请求，体积预算完整守住。截图不进入 dist。

## 重建截图及验证

```sh
npm ci --cache /tmp/npm-cache-bigfish
node node_modules/vite/bin/vite.js build
node scripts/capture-cover.mjs
node e2e/verify-game.mjs && node e2e/verify-game.mjs
```

截图脚本自动起停本地预览，写入 `docs/cover/cover-*.png`。它在减少动态效果模式下按 CSS 像素截图，恢复动效后实际触摸或点击开局并检查封面动画停止。可用 `node scripts/capture-cover.mjs /path/to/old/dist` 传入原版构建目录，同一轮输出两组数据。未安装 Playwright Chromium 时会尝试本机 Chrome。

## 回归记录

连续两次执行更新后的 `node e2e/verify-game.mjs`（覆盖环日神龙精灵 `1016px` 像素/日轮特征与 `top-08-shenlong.png` 一致性、`upright-bank` 旋转策略与 360° 手感、神龙 1.30× 实测比例/36 帧动画/不裁切/不挡 HUD 与摇杆、第 7 阶对神龙屏边预警、封面末位象牙白腹带与朱红长鬃及手机 CPU 4× 后期性能）。

第 1 次

```text
{
  "totalAssertions": 375,
  "desktopSummary": {
    "label": "Desktop",
    "assertions": 180,
    "initialRequests": 17,
    "initialKB": 610.9,
    "fps": 60.4
  },
  "mobileSummary": {
    "label": "Mobile",
    "assertions": 195,
    "initialRequests": 17,
    "initialKB": 597.2,
    "fps": 60.4,
    "latePerfSummary": {
      "s7": { "fps": 60, "p50": 16.7, "p95": 16.7, "p99": 16.8, "long33Pct": 0, "rgbaMB": 35.42 },
      "s8": { "fps": 60, "p50": 16.7, "p95": 16.8, "p99": 16.8, "long33Pct": 0, "rgbaMB": 22.69 }
    }
  }
}
ALL E2E CHECKS PASSED!
```

第 2 次

```text
{
  "totalAssertions": 375,
  "desktopSummary": {
    "label": "Desktop",
    "assertions": 180,
    "initialRequests": 17,
    "initialKB": 610.9,
    "fps": 60.4
  },
  "mobileSummary": {
    "label": "Mobile",
    "assertions": 195,
    "initialRequests": 17,
    "initialKB": 597.2,
    "fps": 61.2,
    "latePerfSummary": {
      "s7": { "fps": 60, "p50": 16.7, "p95": 16.7, "p99": 16.8, "long33Pct": 0, "rgbaMB": 35.42 },
      "s8": { "fps": 60, "p50": 16.7, "p95": 16.8, "p99": 16.8, "long33Pct": 0, "rgbaMB": 22.69 }
    }
  }
}
ALL E2E CHECKS PASSED!
```

## 背景提示词

内置 ImageGen 生成，原图用 FFmpeg 的 libwebp 编码，compression_level 6，横版 quality 78，竖版 quality 77。下面记录两次实际输入。

<details>
<summary>横版 sea.webp</summary>

Use case: stylized-concept. Create JUST a widescreen underwater background painting, landscape 16:9 full bleed, for a polished, luminous fantasy sea adventure game. No hero, no large creatures, no UI, no typography. Camera submerged in open blue water looking slightly up at the rippling underside of the ocean surface at the very top. A dramatic shaft of sunlight pours diagonally from the upper RIGHT (x=78% y=0) down towards the center, breaking into a fan of delicious soft cyan and cerulean volumetric god rays, pale aqua sparkling caustics on the surface, silver suspended specks. Beautiful depth gradient from brilliant turquoise blue upper right into rich, deep, saturated midnight blue at the bottom. Left third decidedly darker, quiet sapphire water for future lettering. Enormous empty expanse of glowing open blue water across the middle for a future character. At the bottom edge: a breathtaking sense of depth, layered hazy distant spires of submerged rocky reefs forming a deep chasm. Frame both LOWER CORNERS with nearer deep ink navy rock silhouettes, swaying seaweed, elegant branching corals in deep teal with touches of luminous turquoise tips and a few little fiery tangerine fan corals only at extreme edges, bioluminescent dots. A couple of distant small shoals of tiny silhouetted fish for scale. High end hand-painted animated feature background, painterly stylized shapes, soft gradients, magical cinematic lighting, inviting, vibrant but not busy. Avoid photorealism, outlines, clutter, any center object, beach, sky, people, borders, words or watermark.

</details>

<details>
<summary>竖版 reef.webp</summary>

Use case: stylized-concept. Create JUST a tall mobile underwater background painting, vertical portrait 9:19 full bleed, for a polished, luminous fantasy sea adventure game. No hero, no large creatures, no UI, no typography. Camera submerged in open blue water looking slightly up at the rippling underside of the ocean surface at the very top. A dramatic shaft of sunlight pours diagonally from the upper RIGHT (x=78% y=0) down towards the center, breaking into a fan of delicious soft cyan and cerulean volumetric god rays, pale aqua sparkling caustics on the surface, silver suspended specks. Beautiful depth gradient from brilliant turquoise blue upper right into rich, deep, saturated midnight blue at the bottom. Keep most of the top 30% quiet, deep sapphire for lettering, with a streak of turquoise light along the right. The brightest areas are upper right and middle, while the lower 30% falls into deep dark midnight blue. Enormous empty expanse of glowing open blue water across the middle for a future character. At the bottom edge: a breathtaking sense of depth, layered hazy distant spires of submerged rocky reefs forming a deep chasm. Frame both LOWER CORNERS with nearer deep ink navy rock silhouettes, swaying seaweed, elegant branching corals in deep teal with touches of luminous turquoise tips and a few little fiery tangerine fan corals only at extreme edges, bioluminescent dots. A couple of distant small shoals of tiny silhouetted fish for scale. High end hand-painted animated feature background, painterly stylized shapes, soft gradients, magical cinematic lighting, inviting, vibrant but not busy. Avoid photorealism, outlines, clutter, any center object, beach, sky, people, borders, words or watermark.

</details>
