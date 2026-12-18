# 大鱼吞噬进化 · 扶摇出海｜化龙封面

玩家开局前就能看到通关时的神龙。龙首朝上，朱鬃沿 S 形脊线穿过日轮，黑鳞、象牙白腹带和四爪在金阵前展开。下方的八阶图文从蝌蚪排到神龙，告诉玩家如何抵达这一幕。

[手机 390×844](cover/cover-mobile.png) · [小屏 360×740](cover/cover-small.png) · [桌面 1280×720](cover/cover-desktop.png) · [化龙结算对照](dragon-victory/mobile-result.png)

## 构图与三轮看图调整

1. 将巨鲲追金鱼换成化龙定格图，手绘字标换用金色。竖屏由上到下排题字、神龙和操作区，横屏将标题与操作区放左侧，右侧单独容纳整条龙。
2. 补画外圈阵纹、星芒，移开靠近龙爪的云纹，提亮龙须和尾鬃。给原有的八阶侧视图加上名称，按图中每个角色的实际占位对齐。顺序为蝌蚪 → 青蛙 → 金鱼 → 鲨鱼 → 鲸鱼 → 鲲 → 鹏 → 神龙。
3. 组合径向和横向遮罩，消除定格图的直边。淡出标题与进化条旁的阵线，调大桌面标签，给横屏平板和窄屏单独留出间距。复看三端，并检查手机横屏和模拟安全区。

## 文件与素材来源

- [主视觉](../public/cover/ascension.webp)直接从仓库[化龙原始定格帧 F131](../assets/fx/dragon-ascension/frame-131.png)转码，保留 1080×1920，134,136 B。与结算页同源，取景使用上方 1080×1500 区域，底部原有的结算留白由遮罩淡出。原作使用仓库 Blender 神龙模型、正交俯视相机和程序合成的日轮云海，详见[制作记录](FX.md)。无外链素材或额外字体。
- `public/cover/` 新绘 `clouds.svg` 云纹、`orbit.svg` 阵纹与星芒、`sun.svg` 网站图标。改绘 `title.svg` 的金色笔画、火纹和 `start.svg` 的金底朱边。原有 `evolution.webp` 继续使用 `assets/renders/stage-01…08` 的八张侧视图。
- 移除 `public/cover/` 中的 `current.svg`、`goldfish.webp`、`kun.webp`、`reef.webp`、`sea.webp`。旧版画面可在 `rollback-game-before-cover2` 的 `docs/cover/cover-*.png` 查看。
- `index.html` 保留原生 `#btn-start` 和 `src/ui/hud.js` 的点击绑定。装饰层不接收指针事件。标题和进化链各有一个完整的读屏名称。提示为「拖动虚拟摇杆 · 吞噬同阶或低阶生物」。
- `src/ui/cover.css` 控制安全区、横竖布局、浮动和金屑。仅在系统允许时播放 CSS 动画。开局后整个封面隐藏，动画数归零。游戏引擎、结算页与帧序列预取逻辑均未修改。
- `scripts/capture-cover.mjs` 增加请求数统计，更新 `docs/cover/cover-{mobile,small,desktop}.png`。`e2e/verify-game.mjs` 新增素材、品牌、阶段名、摇杆提示、热区、减少动态效果、懒加载和预算断言，保留原有检查及阈值。

## 首屏实测

基线为 `8706f51` 的生产构建（`index-6TfRGh09.js`）。两版使用同一台 Mac 上的 Vite preview 和 Playwright Chromium 160.0.8195.19。每个视口取 7 个独立浏览器上下文的中位数，手机模拟触摸、DPR 2，桌面 DPR 1。下表为本地冷缓存结果，未模拟弱网。

| 视口 | 请求数，改前 → 改后 | 响应体，改前 → 改后 (B) | 减少 (B) | 开始热区 (CSS px) |
| --- | ---: | ---: | ---: | ---: |
| 390×844 | 17 → 16 | 639,320 → 602,414 | 36,906 | 302×72 |
| 360×740 | 17 → 16 | 639,320 → 602,414 | 36,906 | 278×66 |
| 1280×720 | 17 → 16 | 653,412 → 602,414 | 50,998 | 367×87 |

统计导航和所有首屏资源的 `decodedBodySize`，包括 HTML、CSS、JS 和首阶生态素材。该值不含请求头，与线上压缩传输量有区别。无头 Chromium 首屏共加载 6 个封面图像资源，合计 180,507 B（176.3 KiB）。该浏览器未另取 233 B 的网站图标。首屏不请求 `/fx/dragon-ascension/`、`/dragon-victory/`、视频或高阶精灵表。E2E 限制首屏最多 17 个请求和 600 KiB，封面图片最多 218 KiB。

## 重建与截图

发布素材均已入库。仅更换美术时需要单独转码或重建进化条。主图使用 FFmpeg 7.1 的 libwebp 编码器。

```sh
ffmpeg -y -i assets/fx/dragon-ascension/frame-131.png -c:v libwebp -compression_level 6 -quality 84 public/cover/ascension.webp
node scripts/cover-chain.mjs
```

仓库根目录执行以下命令。截图脚本自动启停本地预览，以减少动态效果模式按 CSS 像素截图，再恢复动效，实测触摸或点击开局。

```sh
npm ci
npm run build
node scripts/capture-cover.mjs
node e2e/verify-game.mjs && node e2e/verify-game.mjs
```

若需重测基线，先在独立工作树构建旧版，再将其 dist 路径传给截图脚本。以下命令复用已安装的相同依赖。

```sh
base_dir=$(mktemp -d)
git worktree add --detach "$base_dir" rollback-game-before-cover2
ln -s "$PWD/node_modules" "$base_dir/node_modules"
(cd "$base_dir" && npm run build)
node scripts/capture-cover.mjs "$base_dir/dist"
unlink "$base_dir/node_modules"
git worktree remove "$base_dir"
```

## 连续回归

| 轮次 | 断言（桌面 + 手机） | 桌面 / 手机 fps | 手机 CPU 4× 鹏 / 神龙 fps | 每端请求 / 字节 | 结果 |
| --- | ---: | ---: | ---: | ---: | --- |
| 1 | 646（304 + 342） | 60.4 / 60.5 | 60 / 60 | 16 / 602,414 B | 通过 |
| 2 | 646（304 + 342） | 60.5 / 60.3 | 60 / 60 | 16 / 602,414 B | 通过 |

两轮均使用同一份生产构建。另用 Playwright 暂停主图请求，在 DOM 就绪且系统开启减少动态效果时，分别在三种视口触摸或点击「开始游戏」。三次都在主图返回前进入游玩，未请求演出或结算资源。
