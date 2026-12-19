# 网页版「不加速 1× 完整通关 + BGM + 轻度剪辑」录屏记录

- **录制日期**：2026-12-19（UTC `2026-12-19T06:32:32Z`）
- **目标线上 URL**：`https://openfolio.uk/bigfish/`（页面标题：《神龙：吞噬进化》）
- **仓库基线 commit**：`d2b1bd0`（分支 `lane/promo-rt`，回退 tag `rollback-before-promort` 已推远端）
- **录制 / 合成脚本**：`scripts/record-playthrough-bgm.mjs`、`scripts/edit-playthrough-bgm.mjs`
- **剪辑对照与里程碑证据**：`docs/playtest/rt-segments-2026-12-19.json`

## 成片与核对截图

| 文件 | 分辨率 | 时长 | fps | 视频编码 / 像素格式 | 音轨 | 总码率（视频 / 音频） | faststart | 字节大小 | mean / max volume |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `docs/playtest/playthrough-bgm.mp4` | 1080×1920 (9:16) | 74.97 s | 30 | H.264 (High), `yuv420p(tv, bt709)` | AAC (LC), 44100 Hz, stereo | 3582 kb/s（3378 / 195） | 是（`moov@32`, `mdat@81480`） | 33,573,420 B（32.02 MB） | -19.5 dB / -2.8 dB |
| `docs/playtest/playthrough-bgm-small.mp4` | 720×1280 (9:16) | 74.97 s | 30 | H.264 (High), `yuv420p(tv, bt709)` | AAC (LC), 44100 Hz, stereo | 1178 kb/s（1038 / 131） | 是（`moov@32`, `mdat@81888`） | 11,045,065 B（10.53 MB） | -19.5 dB / -3.2 dB |

> 说明：本机 `/Users/wangyuting/.local/bin/ffprobe` 为精简包装器，`-show_entries format=duration,format_name -of json` 返回 `{"format": {"duration": "74.970000", "format_name": "mp4"}}`；完整流参数、码率与音轨声道通过 `ffmpeg -hide_banner -i` 核验，`volumedetect` 峰值 ≤ -2.8 dB（无削波、无爆音），`blackdetect=d=0.1:pix_th=0.10` 检出 **0 帧黑屏**，`faststart` 通过 MP4 box 偏移解析确认。

核对截图（均从最终 `playthrough-bgm.mp4` 抽帧）：
- `docs/playtest/rt-1-cover.png`（0.25s，封面首段：《神龙：吞噬进化》标题、副题、神龙主视觉、八阶进化链、开始游戏按钮）
- `docs/playtest/rt-2-early.png`（9.92s，第 3 阶金鱼刚进化，含进化提示条与吞噬瞬间）
- `docs/playtest/rt-3-mid.png`（31.72s，第 5 阶鲸鱼，海洋焦散、HUD、星盘摇杆、+110 吞噬反馈）
- `docs/playtest/rt-4-dragon-delay.png`（65.41s，化龙延迟 2.8s 期间：第 8 阶神龙 + 「腾海化龙 · 终阶达成」提示）
- `docs/playtest/rt-5-ceremony.png`（69.38s，化龙演出高潮：红日神龙金光与火星）
- `docs/playtest/rt-6-settlement.png`（74.17s，结算页：「化龙 · 神龙通关」、01:14、76 只、本机最快新纪录、再来一局 / 继续遨游）
- `docs/playtest/rt-contact-sheet.png`（每 3 秒 1 帧，5×5 共 25 帧总览，覆盖封面、1→8 阶全部进化、化龙延迟、化龙演出与结算）

## 剪辑方案（严格 1.00× 不加速）

原始母带 `session-raw.mp4` 总长 **89.03 s**（2671 帧 @ 30fps，1080×1920，CDP 实时接收 5132 帧；1 次尝试 0 死亡通关、3/3 命、0 控制台错误）。仅裁掉封面初始静帧微等待、游玩期完全无进食/XP 进展的空追/绕行片段及结算尾帧，共裁去 **12.93 s**，7 处内部剪辑点采用 **0.16 s** 短交叉淡化（`xfade` 重叠 1.12 s），成片总长 **74.97 s**，全程保持真实 **1.00×** 速度，完整保留 1→8 阶所有进化、化龙延迟、化龙演出（5.5 s）与结算停顿（2.50 s）：

| 裁剪区间（原始 `vSec`） | 裁剪时长 | 原因说明（均验证区间内无进化、无进食/XP 变化） |
| --- | --- | --- |
| 0.00 s → 0.50 s | 0.50 s | 封面初始静帧微裁（保留 2.19 s 清晰可读封面至点击开始） |
| 15.40 s → 16.90 s | 1.50 s | 第 3 阶金鱼期空追（14.73–17.59 s 无进食/XP 进展，中段轻裁） |
| 18.30 s → 21.10 s | 2.80 s | 第 3 阶金鱼期绕行避敌（17.59–22.00 s 最长无进展段，中段轻裁） |
| 30.80 s → 32.00 s | 1.20 s | 第 4 阶鲨鱼期空追（30.13–32.63 s 无进食/XP 进展，中段轻裁） |
| 48.65 s → 50.15 s | 1.50 s | 第 6 阶鲲期无目标游荡避敌（48.38–50.75 s 含 `wander+avoid`） |
| 51.45 s → 52.95 s | 1.50 s | 第 6 阶鲲期绕行（50.75–53.55 s 无进食/XP 进展，中段轻裁） |
| 56.05 s → 57.55 s | 1.50 s | 第 6 阶鲲期绕行（55.34–58.23 s 无进食/XP 进展，中段轻裁） |
| 61.90 s → 63.70 s | 1.80 s | 第 7 阶鹏进化后空追（保留 60.35 s 进化音效与横幅完整呼吸 1.55 s 后轻裁） |
| 88.40 s → 89.03 s | 0.63 s | 结算页尾帧微裁（保留 2.50 s 清晰可读结算停顿） |
| **合计裁剪** | **12.93 s** | 加 7×0.16 s = 1.12 s `xfade` 重叠 → 成片 **74.97 s**（1.00×） |

成片关键里程碑（`outSec`）：
- 封面：0.00 s → 2.19 s（点击「开始游戏」）
- 第 2 阶青蛙：4.38 s（吞 4）｜第 3 阶金鱼：8.42 s（吞 10）｜第 4 阶鲨鱼：18.83 s（吞 21）
- 第 5 阶鲸鱼：28.72 s（吞 33）｜第 6 阶鲲：37.22 s（吞 43）｜第 7 阶鹏：48.89 s（吞 58）
- 第 8 阶神龙：64.18 s（吞 71）→ 化龙延迟：64.41 s → 化龙演出（`drawnFrames: 73, failedFrames: 0, startupLatencyMs: 14`）：66.98 s → 结算页（`01:14`、`76` 只）：72.48 s → 74.97 s

## 音轨方案（BGM 无缝循环 + 真实游戏内音效）

- **BGM**：使用仓库 `public/audio/bgm.mp3`（实测精确时长 45.334 s，首段 0–28 ms 静音，末尾 45.14 s 后渐弱至静音）。裁去首尾填充至 `[0.026 s, 45.140 s]`，两遍之间用 `acrossfade=d=0.12:c1=qsin:c2=qsin` 等功率交叉淡化无缝循环铺满全片（接缝在成片约 **45.34 s** 处，接缝窗口最大相邻采样跳变仅 `0.0610`，无停顿/爆音/咔嗒声）。
- **包络**：封面开头静音 **0.35 s** 后 **0.80 s** 平滑淡入，增益 `0.78×`（BGM 单独 `mean -19.6 dB / max -3.8 dB`）；结尾 **0.90 s** 平滑淡出。
- **游戏内音效（已同步保留）**：录制脚本在页面侧通过只读 `AudioNode.prototype.connect` 旁路将 Web Audio `destination` 镜像录制到 `sfx-raw.webm`（48 kHz 立体声 Opus，84.84 s，与视频时钟误差约 11 ms，`connects: 110`，未改动任何游戏源码）。剪辑时按与视频完全一致的 8 段保持区间与 `0.16 s` `acrossfade` 裁切对齐，增益 `1.55×` 后与 BGM `amix`（`normalize=0`），经 `alimiter=limit=0.84:level=disabled:attack=5:release=50` 限幅防削波。
- **包络实测（`playthrough-bgm.mp4`）**：开头 `0.00 s` RMS `0.0000` → `0.40 s` `0.0401` → `1.00 s` `0.1094`；接缝 `45.30 s` `0.0540` → `45.40 s` `0.0814` → `45.50 s` `0.1477`；神龙进化和弦 `64.55 s` `0.2005`（peak `0.6118`）；结尾 `74.40 s` `0.0673` → `74.80 s` `0.0213`。

## 脚本复现

```bash
# 录制线上版（RAW 建议放仓库外避免提交大文件）
env -u NODE_CHANNEL_FD -u NODE_CHANNEL_SERIALIZATION_MODE OUT=/tmp/bigfish-raw-rt node scripts/record-playthrough-bgm.mjs record

# 1× 轻度剪辑 + BGM 无缝循环 + 音效混音 + 抽帧 + contact sheet
env -u NODE_CHANNEL_FD -u NODE_CHANNEL_SERIALIZATION_MODE node scripts/edit-playthrough-bgm.mjs /tmp/bigfish-raw-rt
```

---

# 网页版 20 秒通关宣传录屏记录（从封面开始）

- **录制日期**：2026-12-19（UTC `2026-12-19T05:59:11Z`）
- **目标线上 URL**：`https://openfolio.uk/bigfish/`（页面标题：《神龙：吞噬进化》）
- **仓库基线 commit**：`4af963e`（分支 `lane/promo-20s`，回退 tag `rollback-before-promo20` 已推远端）
- **录制脚本**：`scripts/record-promo20.mjs`
- **原始事件 / 分段证据**：`docs/playtest/promo-events-2026-12-19.json`、`docs/playtest/promo-segments-2026-12-19.json`

## 成片与核对截图

| 文件 | 分辨率 | 时长 | fps | 编码 / 像素格式 | 码率 | 音轨 | faststart | 字节大小 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `docs/playtest/promo-20s.mp4` | 1080×1920 (9:16) | 20.00 s | 30 | H.264 (High), `yuv420p(tv, bt709)` | 6124 kb/s（视频 6121 kb/s） | 0（无声） | 是（`moov` 在 `mdat` 前） | 15,312,200 B（14.60 MB） |
| `docs/playtest/promo-20s-small.mp4` | 720×1280 (9:16) | 20.00 s | 30 | H.264 (High), `yuv420p(tv, bt709)` | 1238 kb/s（视频 1235 kb/s） | 0（无声） | 是（`moov` 在 `mdat` 前） | 3,095,205 B（2.95 MB） |

> 说明：本机 `/Users/wangyuting/.local/bin/ffprobe` 为精简 Python 包装器（仅支持 `-show_entries format=duration,format_name -of json` 返回 `{"format": {"duration": "20.000000", "format_name": "mp4"}}`）；完整流信息、色彩空间、码率、音轨数通过 `ffmpeg -hide_banner -i` 核验，`faststart` 通过 MP4 box 解析确认（`moov` 偏移 32，`mdat` 偏移 7031 / 7111）。

核对截图（均从最终 `promo-20s.mp4` 抽帧）：
- `docs/playtest/promo-1-cover.png`（0.25s，封面首段：《神龙：吞噬进化》标题、副题、神龙主视觉、八阶进化链、开始游戏按钮）
- `docs/playtest/promo-2-mid.png`（中段游玩：第 5 阶鲸鱼、海洋焦散、HUD、星盘摇杆、鲲边缘预警 `!`）
- `docs/playtest/promo-3-dragon-delay.png`（化龙延迟 2.8s 期间：第 8 阶神龙 + 「腾海化龙 · 终阶达成」提示）
- `docs/playtest/promo-4-ceremony.png`（化龙演出高潮：金光光柱与火花）
- `docs/playtest/promo-5-settlement.png`（结算页：「化龙 · 神龙通关」、01:10、76 只、本机最快新纪录、再来一局 / 继续遨游）
- `docs/playtest/promo-contact-sheet.png`（每秒 1 帧，5×4 共 20 帧总览）

## 录制方案与加速倍率

- **采集方式**：Chromium 启动参数 `--force-device-scale-factor=2 --window-size=540,960 --autoplay-policy=no-user-gesture-required`，`viewport: null, hasTouch: true`。实测页内 `innerWidth=540, innerHeight=960, dpr=2, canvas=1080×1920, (max-width: 680px)=true`；通过 CDP `Page.startScreencast`（JPEG quality 92，原生 1080×1920）实时管道写入 ffmpeg 生成 30fps CFR 原始母带（`session-raw.mp4`，84.87s，2546 帧，4893 原始帧接收），再分段加速合成成片（避免 Playwright `recordVideo` 在 `deviceScaleFactor: 2` 下只画左上角 540×960、其余灰底的问题）。
- **母带分段加速方案**（连续按时间顺序，无删减中段）：

| 片段 | 原始区间 (`vSec`) | 原始时长 | 成片时长 | 加速倍率 |
| --- | --- | --- | --- | --- |
| 封面（`cover`） | 0.00s → 2.87s | 2.87s | 1.80s | 1.59× |
| 游玩 1→8 阶（`gameplay`） | 2.87s → 73.24s | 70.38s | 12.20s | 5.77× |
| 化龙延迟 2.8s（`dragon_delay`） | 73.24s → 75.85s | 2.60s | 1.20s | 2.17× |
| 化龙演出（`ceremony`） | 75.85s → 81.34s | 5.50s | 3.00s | 1.83× |
| 结算页（`settlement`） | 81.34s → 84.84s | 3.50s | 1.80s | 1.94× |
| **合计** | **0.00s → 84.84s** | **84.84s** | **20.00s** | **均速 4.24×** |

## 真实通关证据（无作弊）

- 全程仅通过真实触控点击 `#btn-start`（`v=2.87s`）及 CDP `Input.dispatchTouchEvent` 拖动虚拟摇杆操作；`window.__BIGFISH_DEBUG__` 仅作只读观测（`getState` / `getConfig` / `getAudioState` / `getCeremonyStats` / `getPerfStats`），未调用任何改状态接口。
- **1 次尝试即通关（0 死亡、剩余 3/3 命）**，控制台错误/警告 **0 条**，pageerror **0 条**：
  - 封面就绪：`v=0.00s`（`title.svg`、`ascension.webp` 1080×1920、`evolution.webp` 1280×128 均已解码）
  - 点击开始游戏：`v=2.87s`，进入 `playing`：`v=3.34s`
  - 升至第 2 阶（青蛙）：局内 `1.36s`（吞 4）
  - 升至第 3 阶（金鱼）：局内 `4.82s`（吞 10）
  - 升至第 4 阶（鲨鱼）：局内 `16.24s`（吞 20）
  - 升至第 5 阶（鲸鱼）：局内 `23.50s`（吞 32）
  - 升至第 6 阶（鲲）：局内 `38.29s`（吞 46）
  - 升至第 7 阶（鹏）：局内 `52.89s`（吞 59）
  - 升至第 8 阶（神龙）：局内 `69.67s`（吞 74），触发化龙延迟（`victoryDelayTimer: 2.78s`）
  - 化龙演出开始：`v=75.85s`（最终局内 `survivedSeconds: 70.06s`，`eatenCount: 76`，`totalXp: 7796`；吞噬明细 1阶:9 / 2阶:13 / 3阶:11 / 4阶:12 / 5阶:12 / 6阶:11 / 7阶:8）
  - 化龙演出统计：`canvas-webp-sequence`，`totalFrames: 132`，`uniqueFrames: 127`，`startupLatencyMs: 16`，`failedFrames: 0`，`duration: 5.5s`，`endedReason: "ended"`（注：无头 Chromium 软渲染录屏期间实际绘制 `drawnFrames: 46`，画面完整连贯）
  - 融合阶段 `merging`：`v=80.37s`；结算阶段 `result`：`v=81.34s`（显示 `01:10`、`76`）

## 环境与已知表现说明

- **BGM 懒加载**：封面上 `created: false, src: null`；点击「开始游戏」后才创建并加载 `./audio/bgm.mp3`（`duration: 45.334s, readyState: 3→4, loop: true`），结算时音量自动降至 `0.28`，`failed: false`。按要求最终 mp4 成片已完全去除音轨（`-an`，无声）。
- **字体**：页面样式使用系统中文回退栈（`Songti SC` / `STSong` / `PingFang SC`），标题本身为 `title.svg` 矢量图，在 macOS 无头 Chromium 中封面/HUD/进化提示/结算中文均清晰无方框。
- **脚本复现**：
  ```bash
  # 录制线上版（自动回退加载本机 Playwright，如需覆盖地址设 BIGFISH_URL=...）
  env -u NODE_CHANNEL_FD -u NODE_CHANNEL_SERIALIZATION_MODE node scripts/record-promo20.mjs record

  # 加速合成 20.0s 高清版/小体积版 + 核对截图 + contact sheet
  env -u NODE_CHANNEL_FD -u NODE_CHANNEL_SERIALIZATION_MODE node scripts/record-promo20.mjs edit
  ```
  可选环境变量：`BIGFISH_URL`、`OUT`（默认 `docs/playtest/raw-promo20`）、`T_TOTAL`、`T_COVER`、`T_DELAY`、`T_CEREMONY`、`T_RESULT`、`CRF_FULL`、`CRF_SMALL`。
