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
   - 首屏、1–6 阶及刚升入第 7 阶（`0 XP`）**不发起任何化龙帧请求**，两种视口首屏均为 16 个请求。
   - 玩家在第 7 阶「鹏」经验达到 `≥ 30%`（`1,080 / 3,600 XP`）后延迟 `80 ms` 启动后台预取：以 `requestIdleCallback` 空闲分批拉取压缩 `Blob`（背景并发 `2`），仅预解码前 `8` 帧（`F000–F007`，`~28 MB` RGBA），实测 7 阶预取期间 CPU 4× 游玩保持 `60.0 fps`（max `16.8 ms`）。仅当 `navigator.connection.saveData` 开启时延后至起播时流式拉取（`prefers-reduced-motion: reduce` 同样正常预取并完整播放）。
3. **时间戳驱动 24 fps + 1:1 零重采样 blit + 滑动解码窗**：
   - 触发化龙时若预取未完成，自动切换高并发（`6`）流式拉取，首帧解出即播（边下边解不白屏不阻塞）。
   - `requestAnimationFrame` 按 `elapsedSec = (now - startTs) / 1000` 精确索引 `Math.floor(elapsedSec * 24)`，绝不累计 `setInterval` 误差。
   - `#vic-canvas` 固定使用与源图一致的 `720×1280` 物理画布（`alpha: false, desynchronized: true`），每次仅在帧号变化时执行一次 1:1 `ctx.drawImage(bmp, 0, 0)`（零 Canvas 2D 软件缩放/渐变开销）；视口适配、桌面左右边缘羽化（`mask-image`）、滑移与透明叠化全部交由 GPU CSS 合成层处理。
   - 播放期间维护最多 `10` 帧前瞻解码窗，已过帧立即 `.close()` 回收，实测峰值为 `12` 帧（`42.19 MB` RGBA）；播完、异常回退或离开结算页后立刻释放全部 `ImageBitmap`（及离页时释放 `Blob`），播放器统计的解码帧占用归 `0 MB`（不含画布和页面图片）。
4. **不可跳过、减弱动效与异常技术兜底**：
   - **不可跳过**：已彻底删除跳过按钮（HTML/CSS/JS/文案）及任何手动中断途径；播放期间全屏拦截指针与触摸事件，结算按钮保持隐藏且禁用（`disabled` + `pointer-events: none` + `data-phase="result"` 门禁 + 结帧清空残留按压态），仅在 5.50 秒完整播完后自动进入 `result` 并解锁「再来一局」「继续遨游」。
   - **减弱动效（`prefers-reduced-motion: reduce`）**：仍完整播放 5.50 秒全部 132 帧化龙动画（绝不因减弱动效跳过结局演出），但通过 CSS 与播放器逻辑关闭额外动效（禁用漂浮金屑、UI 弹升与渐变过渡，固定最终取景 `--framing: 1` 不做镜头平移缩放，直接展示最终吞噬数不快速滚字）。
   - **技术异常自动回退（不可由用户触发）**：演出清单或起始帧加载失败（`error`）、起播超过 2.6 秒（`start-timeout`）或总耗时超过 7.2 秒（`hard-timeout`）时，自动回退进入 `result` 并展示独立的 `shenlong.webp` 与可用按钮，避免异常网络下卡死。演出中间缺帧时，画布保留最近可用帧。

---

## 3. 从动画末帧进入化龙结算

[播放器](../src/ui/ceremonyPlayer.js)负责时间轴，[HUD](../src/ui/hud.js)控制阶段与成绩，[结算样式](../src/ui/victory.css)让画布和定格图共用 `.vic-ceremony` 的缩放、位置和边缘遮罩。两层都从顶部居中、按 9∶16 等比显示。龙须、朱红日轮、法阵和 S 形龙身在同一画面中，无需再对齐额外的日轮或盘龙图。

| 时间 | 阶段 | 画面 |
|---|---|---|
| 0–2.50 秒 | `ceremony` | 画布居中，无跳过按钮，结算区隐藏且按钮禁用。F033 时两侧背景从夜蓝切为朱红。 |
| 2.50–4.50 秒 | `ceremony` | 随原片镜头变化完成取景（减弱动效下直接保持最终取景，不平移缩放）。390×844 手机缩到原画高的 74%，高度不超过 670 px 的竖屏缩到 70%。1280×720 桌面把画面中心移到横向 29%，放大到 1.225 倍，龙须和尾尖均留在视口内。 |
| 4.50 秒（F108） | `merging` | 取景固定，原片继续播放。金屑与云纹渐显，阶位、书法标题、印章、副标、成绩、纪录分批浮现，吞噬数于 4.76–5.34 秒滚到终值；底部操作按钮保持隐藏且禁用以防穿越点击。 |
| 5.25 秒（F126） | `merging` | 画布保持不透明。进入静帧段后，已加载的高清 F131 在相同位置用 160 毫秒淡入。 |
| 5.50 秒（F131） | `result` | 沿用同一组 UI 动画，浮现并启用「再来一局」「继续遨游」，聚焦「再来一局」。立即释放所有 ImageBitmap，高清图就绪后隐藏画布。画布保留最后一次绘制，离开结算时再清理。 |

### 定格图来源和重建

使用[原始 F131](../assets/fx/dragon-ascension/frame-131.png)直接编码 [shenlong.webp](../public/dragon-victory/shenlong.webp)（1080×1920，166,922 字节）。该图和播放器的 [F126](../public/fx/dragon-ascension/frames/frame-126.webp) 来自同一段静帧。保留独立 URL，供正常结帧、减弱动效及演出资源加载失败自动回退时展示。第 7 阶距离通关只差一只鹏时才预载。旧版 Blender 脚本的盘龙输出已移至 `assets/renders/shenlong-coiled.webp`，避免覆盖网页定格图。

```sh
ffmpeg -y -i assets/fx/dragon-ascension/frame-131.png -c:v libwebp -quality 88 -compression_level 6 public/dragon-victory/shenlong.webp
```

额外验证了高清图延迟加载的情况。在两个视口拦住 `shenlong.webp` 请求直至进入 `result`，此时 F126 仍然可见。放行请求后，高清图与此前画布的左上角坐标、宽度和高度完全相同。

### 本地预览截图

Playwright Chromium 按 CSS 像素截图。对照锁定、渐入和结算三列可检查龙头、四爪、尾尖和日轮的相对位置。

| 视口 | 化龙中（约 3.75 秒） | 构图锁定（约 4.50 秒） | UI 渐入（约 4.90 秒） | 完整结算（5.50 秒后） |
|---|---|---|---|---|
| 手机 390×844 | [演出](dragon-victory/mobile-ceremony.png) | [锁定](dragon-victory/mobile-reveal.png) | [渐入](dragon-victory/mobile-merge.png) | [结算](dragon-victory/mobile-result.png) |
| 桌面 1280×720 | [演出](dragon-victory/desktop-ceremony.png) | [锁定](dragon-victory/desktop-reveal.png) | [渐入](dragon-victory/desktop-merge.png) | [结算](dragon-victory/desktop-result.png) |

---

## 4. 实测性能与内存（CPU 4× + E2E 两次连跑）

### 此前播放器的 CPU 4× 专项基线（Playwright Headless Chromium，CDP `Emulation.setCPUThrottlingRate(4)`）

| 场景（CPU 4×） | S7 预取期间 FPS | 起播延迟 | 化龙期间 FPS | p50 / p95 / max | `>33ms` 帧 | 3s 实绘帧（24fps 理论 72） | 峰值 RGBA → 播后 | JS Heap |
|---|---:|---:|---:|---|---:|---:|---|---:|
| **手机 `390×844` DPR2（热启）** | `60.0 fps`（max `16.8ms`） | **`19 ms`** | **`60.0 fps`** | `16.7 / 16.8 / 16.8 ms` | **`0`** | **`72 / 72`** | `42.19 MB → 0 MB` | `9.5 MB` |
| **手机 `390×844` DPR2（冷启）** | — | **`51 ms`** | **`58.4 fps`** | `16.7 / 16.8 / 100.0 ms` | `1` *(S1→S8 瞬间)* | **`72 / 72`** | `42.19 MB → 0 MB` | — |
| **桌面 `1280×720` DPR1（热启）** | `60.0 fps`（max `16.8ms`） | **`17 ms`** | **`60.0 fps`** | `16.7 / 16.8 / 16.8 ms` | **`0`** | **`72 / 72`** | `42.19 MB → 0 MB` | `9.5 MB` |
| **桌面 `1280×720` DPR1（冷启）** | — | **`50 ms`** | **`58.7 fps`** | `16.7 / 16.8 / 83.3 ms` | `1` *(S1→S8 瞬间)* | **`71 / 72`** | `42.19 MB → 0 MB` | — |

### 完整 E2E 两次连跑

在同一份生产构建上连续运行 `node e2e/verify-game.mjs`。原有非跳过断言和阈值全部保留，移除跳过相关断言并新增不可跳过校验（页面零跳过控件/文案、主演出与叠化期多点点击/触摸及快捷键均不能提前结束、按钮在播完前保持隐藏禁用、完整播满 ~5.5 秒进入结算、减弱动效下同样完整播完且关闭额外 CSS 动画、断网/帧加载失败仍自动回退至可用结算页）。PASS 9b 持续对比 F126、播完画布与高清图上方 180×240 区域 RGB 平均绝对误差（画布 `< 1/255`，高清图 `< 5/255`），校验取景框四项差值 `< 0.5 px` 与龙头龙尾边界。

两次均通过 694/694 条断言。表中帧率是浏览器渲染帧率，帧序列按 24 fps 推进。

| 轮次 | 视口 | 通过断言 | 游戏 fps | 演出 fps | 结算 fps | 起播 ms | 首播 / 重播 / 减弱动效耗时 ms |
|---|---|---:|---:|---:|---:|---:|---|
| 1 | 桌面 | 328 | 60.2 | 60 | 60 | 12 | 5757 / 5875 / 5916 |
| 1 | 手机 | 366 | 60.4 | 60 | 60 | 10 | 5642 / 5554 / 5586 |
| 2 | 桌面 | 328 | 60.4 | 60 | 60 | 18 | 5749 / 5868 / 5916 |
| 2 | 手机 | 366 | 60.9 | 60 | 60 | 15 | 5648 / 6045 / 5603 |

两轮两端的画布误差均为 0.00/255，高清图误差均为 2.42/255。演出采样中没有超过 33 毫秒的长帧。解码窗口峰值均为 12 帧（42.19 MB），播完回到 0 MB。
