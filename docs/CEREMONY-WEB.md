# 化龙演出网页原生化方案（Canvas 2D + WebP 帧序列 + 结算 UI 无缝衔接）

本文档记录化龙演出由 `<video>` MP4 迁移至**纯网页内嵌原生动画**（WebP 帧序列 + Canvas 2D + GPU 合成层无缝叠化）的选型依据、实现细节与实测数据。原始 1080×1920 Blender 成片仍归档保留于 `assets/fx/dragon-ascension/dragon-ascension-portrait.mp4`（制作与渲染见 [FX.md](FX.md)），运行时 `public/` 与 `dist/` 已彻底移除 `<video>` 与 `.mp4`。

---

## 1. 抽帧、分辨率与压缩选型

转换脚本：[scripts/build_ceremony_frames.py](../scripts/build_ceremony_frames.py)（`npm run build:ceremony`，`npm run build` 自动 `--if-missing` 校验）。

### 分辨率与画质/体积/内存权衡（实测）

| 候选分辨率 | WebP 质量 | 127 帧估算/实测总体积 | 单帧均值 | 单帧 RGBA 显存 | vs 1080p 原帧 PSNR（F131） | 结论 |
|---|---:|---:|---:|---:|---:|---|
| `1080×1920` | q=78 | ~12.8 MB | ~100 KB | `7.91 MB` | `37.29 dB` | 体积与单帧解码显存过大（12 帧窗 ~95 MB） |
| **`720×1280`（采用）** | **q=78, method=6** | **`9,103,126 B`（`8.68 MB`）** | **`70.0 KB`（`15.1–94.0 KB`）** | **`3.52 MB`** | **`34.81 dB`** | **最佳平衡：手机 `390×844` DPR2 宽度 `720/780 = 92%` 近原像素清晰度、桌面 `1280×720` 完整高度无损、无色带/马赛克，12 帧滑动窗峰值仅 `42.19 MB`** |
| `648×1152` | q=82 | ~8.2 MB | ~66 KB | `2.85 MB` | `34.67 dB` | 相比 720p 省幅有限但清晰度略降 |
| `540×960` | q=82 | ~6.5 MB | ~52 KB | `1.98 MB` | `33.59 dB` | 龙鳞与金须细节开始发软 |

### 静帧尾段去重

- 源片为 `132` 帧 @ `24 fps`（`5.50 s`）。逐帧像素检测表明 `F126–F131` 6 帧全画面静止（vs `F131` 最大平均绝对差 `0.0198 / 255`）。
- 因此仅导出 **`127` 张唯一帧**（`public/fx/dragon-ascension/frames/frame-000.webp` … `frame-126.webp`）及 [manifest.json](../public/fx/dragon-ascension/manifest.json)，播放器按完整 `132` 帧时间轴播放并在 `F126–F131` 复用 `frame-126.webp`，零视觉损失且减少 5 帧资源。

---

## 2. 播放器架构与预取/解码策略

实现位置：[src/ui/ceremonyPlayer.js](../src/ui/ceremonyPlayer.js)、[src/ui/hud.js](../src/ui/hud.js)。

1. **零 `<video>` / 零编解码与自动播放依赖**：仅使用标准 `fetch` + `WebP` + `CanvasRenderingContext2D`（`createImageBitmap` 离主线程解码，低端环境自动回退至 `HTMLImageElement + img.decode()`）；完全静音无音轨依赖。
2. **首屏零负担 + 第 7 阶空闲预取**：
   - 首屏、1–6 阶及刚升入第 7 阶（`0 XP`）**不发起任何化龙帧请求**，首屏体积与之前完全持平（`17 reqs / 625.8–639.6 KB`）。
   - 玩家在第 7 阶「鹏」经验达到 `≥ 30%`（`1,080 / 3,600 XP`）后延迟 `80 ms` 启动后台预取：以 `requestIdleCallback` 空闲分批拉取压缩 `Blob`（背景并发 `2`），仅预解码前 `8` 帧（`F000–F007`，`~28 MB` RGBA），实测 7 阶预取期间 CPU 4× 游玩保持 `60.0 fps`（max `16.8 ms`）。若开启 `prefers-reduced-motion: reduce` 或 `navigator.connection.saveData` 则跳过预取。
3. **时间戳驱动 24 fps + 1:1 零重采样 blit + 滑动解码窗**：
   - 触发化龙时若预取未完成，自动切换高并发（`6`）流式拉取，首帧解出即播（边下边解不白屏不阻塞）。
   - `requestAnimationFrame` 按 `elapsedSec = (now - startTs) / 1000` 精确索引 `Math.floor(elapsedSec * 24)`，绝不累计 `setInterval` 误差。
   - `#vic-canvas` 固定使用与源图一致的 `720×1280` 物理画布（`alpha: false, desynchronized: true`），每次仅在帧号变化时执行一次 1:1 `ctx.drawImage(bmp, 0, 0)`（零 Canvas 2D 软件缩放/渐变开销）；视口适配、桌面左右边缘羽化（`mask-image`）、滑移与透明叠化全部交由 GPU CSS 合成层处理。
   - 播放期间维护最多 `10` 帧前瞻解码窗，已过帧立即 `.close()` 回收，峰值显存严格锁定 `≤ 12` 帧（`42.19 MB` RGBA）；播完、跳过或离开结算页后立刻释放全部 `ImageBitmap`（及离页时释放 `Blob`），显存归 `0 MB`。
4. **跳过与多层兜底**：右上角「跳过 〉〉」（`≥ 92×44 px`，防误触）点击 `< 100 ms` 进静态结算；`prefers-reduced-motion: reduce` 直达静态结算；断网/帧错误、起播 `2.6 s` 超时或 `7.2 s` 硬超时均安全回退至独立的巨龙结算页（`shenlong.webp` 独立展示）。

---

## 3. 与结算 UI 的无缝衔接设计（`4.50 s → 5.50 s`，1,000 ms）

实现位置：[src/ui/victory.css](../src/ui/victory.css)、[src/ui/ceremonyPlayer.js](../src/ui/ceremonyPlayer.js)、[src/ui/hud.js](../src/ui/hud.js)。

| 时间段（动画帧） | 阶段 (`data-phase`) | 画面与 UI 编排 |
|---|---|---|
| `0.00–4.50 s` (`F000–F107`) | `ceremony` | 满屏播放鹏化神龙主演出；桌面端随 `F033` 强光将两侧深空背景平滑由深海夜蓝切为朱红深空，完整呈现龙头至龙尾无裁切；右上角提供跳过按钮。 |
| `4.50 s` (`F108`) | `merging` | 龙身定格、尾下渐暗瞬间无缝切入融合态：底层 `.vic-sky` / `.vic-scene` / `.vic-clouds` 解除隐藏，`.vic-results` 置于 `z-index: 8` 位于画布之上。 |
| `4.50–5.32 s`（手机 `820 ms`）<br>`4.50–4.96 s`（桌面 `460 ms`） | `merging` | **同心日轮对齐滑移**：手机竖屏画布 GPU `translateY(-13.5vh) scale(1.04)` 将 `y=40%` 朱红日轮对齐至 `.vic-scene` 的 `y=26%` 日轮（底部升起 `#210913` 渐隐罩）；桌面横屏沿 `--shift` 平滑左移至 `x=29%`、`scale(1.18)` 率先与左侧结算日轮同心对齐。 |
| `4.64–5.44 s`（手机 `800 ms`）<br>`4.78–5.44 s`（桌面 `660 ms`） | `merging` | **同构图交叉叠化**：`#vic-canvas` 经 `easeInOutCubic` 由 `opacity: 1 → 0` 淡出，同时底层盘龙 `#vic-dragon` + `.vic-sun` 在同一同心日轮位置淡入，无黑屏、无闪白、无龙位跳变。 |
| `4.60–5.46 s` | `merging` | **结算 UI 错峰浮现 + 吞噬数滚动**：`+100 ms` 阶位与 `化龙` 标题、`+260 ms` 副标与成绩栏（`#vic-eaten` 经 `580 ms` ease-out 从 `0` 滚至实测终值）、`+440 ms` 本机纪录/新纪录与「再来一局 / 继续遨游」依次上浮淡入，跳过按钮同期淡出。 |
| `5.50 s` (`F131`) | `result` | 画布隐藏并 `.close()` 归零显存；`merging` 与 `result` 共享同一套 CSS `animation-name`，切态零闪烁零重播，按钮就绪并聚焦「再来一局」。 |

### 实机过渡截图

| 视口 | 化龙主演出（~3.0 s） | 无缝融合中段（~5.1 s） | 最终结算页（5.5 s+） |
|---|---|---|---|
| 手机 `390×844` | [mobile-ceremony.png](dragon-victory/mobile-ceremony.png) | [mobile-merge.png](dragon-victory/mobile-merge.png) | [mobile-result.png](dragon-victory/mobile-result.png) |
| 桌面 `1280×720` | [desktop-ceremony.png](dragon-victory/desktop-ceremony.png) | [desktop-merge.png](dragon-victory/desktop-merge.png) | [desktop-result.png](dragon-victory/desktop-result.png) |

---

## 4. 实测性能与内存（CPU 4× + E2E 两次连跑）

### CPU 4× 专项实测（Playwright Headless Chromium，CDP `Emulation.setCPUThrottlingRate(4)`）

| 场景（CPU 4×） | S7 预取期间 FPS | 起播延迟 | 化龙期间 FPS | p50 / p95 / max | `>33ms` 帧 | 3s 实绘帧（24fps 理论 72） | 峰值 RGBA → 播后 | JS Heap |
|---|---:|---:|---:|---|---:|---:|---|---:|
| **手机 `390×844` DPR2（热启）** | `60.0 fps`（max `16.8ms`） | **`19 ms`** | **`60.0 fps`** | `16.7 / 16.8 / 16.8 ms` | **`0`** | **`72 / 72`** | `42.19 MB → 0 MB` | `9.5 MB` |
| **手机 `390×844` DPR2（冷启）** | — | **`51 ms`** | **`58.4 fps`** | `16.7 / 16.8 / 100.0 ms` | `1` *(S1→S8 瞬间)* | **`72 / 72`** | `42.19 MB → 0 MB` | — |
| **桌面 `1280×720` DPR1（热启）** | `60.0 fps`（max `16.8ms`） | **`17 ms`** | **`60.0 fps`** | `16.7 / 16.8 / 16.8 ms` | **`0`** | **`72 / 72`** | `42.19 MB → 0 MB` | `9.5 MB` |
| **桌面 `1280×720` DPR1（冷启）** | — | **`50 ms`** | **`58.7 fps`** | `16.7 / 16.8 / 83.3 ms` | `1` *(S1→S8 瞬间)* | **`71 / 72`** | `42.19 MB → 0 MB` | — |

### 完整 E2E 两次连跑（`npm run test:e2e`，590 条断言）

- **Run 1**：**590 / 590 全绿**（Desktop `276`：`17 reqs / 639.6 KB`、`60.2 fps`、化龙 `startup=8ms` / `60 fps` / `0` 长帧 / `skip=40ms`；Mobile `314`：`17 reqs / 625.8 KB`、`61.0 fps`、化龙 `startup=12ms` / `60 fps` / `0` 长帧 / `skip=64ms`、CPU 4× S7/S8 稳态 `60 fps`）。
- **Run 2**：**590 / 590 全绿**（Desktop `276`：`17 reqs / 639.6 KB`、`60.3 fps`、化龙 `startup=12ms` / `60 fps` / `0` 长帧 / `skip=36ms`；Mobile `314`：`17 reqs / 625.8 KB`、`60.2 fps`、化龙 `startup=9ms` / `60 fps` / `0` 长帧 / `skip=63ms`、CPU 4× S7/S8 稳态 `60 fps`）。
