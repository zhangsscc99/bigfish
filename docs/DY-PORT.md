# 《小鱼吞噬进化神龙》抖音小站适配说明（`douyin/`）

本文记录将已上线网页版（仓库 `zhangsscc99/bigfish`，基线 `fef52b2`，线上 `https://openfolio.uk/bigfish/`）适配为 **抖音小站移动端竖屏互动内容（Canvas 2D）** 的架构设计、资源取舍、与网页版差异清单、验收数据及本地预览方式。

> **网页版零改动保证**：根目录及 `src/`、`public/`、`index.html`、`package.json`、`vite.config.js`、`assets/` 均未做任何修改；所有抖音小站代码与资源隔离在 `douyin/`，复用的核心玩法/渲染模块由 `scripts/sync-shared-dy.mjs` 单向逐字节同步并附 SHA-256 校验（`douyin/shared/sha256.json`）。

## 本轮改名与按钮调整

本轮从 `bf15b05` 开始，回退标签为 `rollback-douyin-before-ui`。抖音小站本地名称 **小鱼吞噬进化神龙** 已写入 `index.html` 的页面标题、`main.js` 的 `TITLE` 和 `openplay.json` 的 `title`。已核对 ZIP 内的 `project.config.json`，其 `projectname` 与新名称一致。未修改平台草稿。

- Feed 使用以 Ma Shan Zheng 排印的透明金字字标 `assets/cover/title.png`，按安全区宽度等比缩放。字标解码前用同名文字兜底。保留神龙背景、八阶进化链和平台主按钮「进入详情」。
- `dy-buttons.js` 缓存离屏绘制的渐变底板、内嵌细线和金边。失败重开与再来一局用朱红切角配回转箭头，继续遨游用海蓝切角配波浪，Feed 试玩用青碧云纹胶囊配小鱼。音量徽章以声波和叉号区分两态。详情分包加载与重试也沿用这套画法。
- 悬停提亮，按下缩至 95% 并下沉 4 个设计单位，文字加深色描边。Feed 单击后保留 150 ms 的按压反馈。结算淡入期降低饱和度和亮度，演出结束后才接受新按下。移出后松手、取消、布局变化及切页都不会触发原操作。没有新增弹窗或 Toast。

---

## 1. 架构与共享模块

### 1.1 逐字节同步的共享模块（`douyin/shared/`）

| 网页版源文件 | 抖音版同步路径 | 职责 | 同步校验 |
|---|---|---|---|
| `src/config/stages.js` | `douyin/shared/config/stages.js` | 8 阶进化链（蝌蚪→青蛙→金鱼→鲨鱼→鲸鱼→鲲→鹏→神龙）、经验递增 `40→90→192→420→880→1800→3600`、体长倍率 `1.00..19.11`（鹏 `displayScale=0.8`）、`JOYSTICK_CONFIG`、`BALANCE` | `node scripts/sync-shared-dy.mjs --check` |
| `src/game/simulation.js` | `douyin/shared/game/simulation.js` | 无限海面物理、同阶/低阶吞食、3 条命 + 1.8s 无敌 + 击退、高阶进屏前边缘预警、第 8 阶触发化龙与自由遨游 | 逐字节一致 |
| `src/game/oceanBg.js` | `douyin/shared/game/oceanBg.js` | 离屏静态深海渐变缓存、焦散波纹、3 层视差浮游微粒 | 逐字节一致 |
| `src/game/renderer.js` | `douyin/shared/game/renderer.js` | 360° 俯视精灵渲染、预烘焙径向光晕精灵、边缘暗流预警、升阶横幅 | 逐字节一致 |
| `src/game/input.js` | `douyin/shared/game/input.js` | 摇杆模拟向量状态管理 | 逐字节一致 |

### 1.2 抖音小站专属外壳（`douyin/`）

- `index.html` / `openplay.json`：竖屏声明（`portrait`）、加载 `douyin-interact-bridge-sdk.js`、声明 `detailEntry: "scenes/detail.js"` 开启详情分包。
- `main.js`：入口编排（同步调用 `dy.deferFeedReady()`，首屏绘制并可点击后调用 `ready()`；仅注册 `dy.onLifecycleChange(fn)`；响应 `dy.getSafeArea()` / `dy.onSafeAreaChange()` 并兜底保守留边；触点坐标统一经模板 `pointer-coordinates.js` 换算；DPR 封顶 `2`）。
- `scenes/feed.js`（独立 Feed 场景）：全画布神龙化龙主视觉 + 8 阶进化链条 + 单击互动试玩按钮（`轻点吞噬试玩`，可点区远大于 `88×88`，仅支持独立单击，禁止滑动/长按/双击连击；无业务弹窗/Toast/自绘主按钮；由平台主按钮「进入详情」切换）。
- `scenes/detail.js`（独立详情页场景）：挂载完整 8 阶玩法、无缝继承 Feed 吞噬进度、Canvas 2D 安全区顶栏 HUD、屏幕偏右下虚拟摇杆、Game Over 结算卡与 5.5s 不可跳过化龙演出/「化龙」结算页。
- `dy-session.js`：Feed 与详情页共享的单例游戏会话与云存档同步（基于模板 `cloud-progress.js` 接入 `dy.loadArchive()` / `dy.saveArchive()`）。
- `dy-renderer.js`：`GameRenderer` 轻量适配子类，注入随包中文字体 `NotoSansSC-Subset.otf` 与安全区顶边距，保持 `douyin/shared/game/renderer.js` 逐字节不变。
- `dy-sprites.js`：按需 PNG 图集加载器（主包 1–3 阶、详情分包 4–8 阶，直接按 `(sx, sy, sw, sh)` 绘制，无 `blob:` URL、无 `.webp`）。
- `dy-joystick.js`：纯 Canvas 2D 虚拟摇杆，完整复现网页版 `deadzonePx=9`、`fullSpeedPx=44`、`responseExponent=1.65`、`leashRadiusPx=52`、`centerAnchorThresholdPx=20`（外环点击即转）与离屏预烘焙底盘/摇杆头。
- `dy-hud.js`：纯 Canvas 2D 顶栏 HUD（阶数、3 颗心生命、经验条、吞噬数、计时、音效开关）、三条命耗尽结算卡与「化龙」结算页。
- `dy-ceremony.js`：5.5s 不可跳过化龙演出播放器，遵循抖音 `dy.createOffscreenVideo()` 离屏画布中转铁律（先 `offCanvas.getContext('2d')`、先 `play()` 再等 `onCandraw`、`paintTo(offCanvas)` 后 `drawImage` 合成、只读 `currentTime` 配合 `seek(0)`），并内建高清海报退化兜底。
- `dy-audio.js`：离线 44.1 kHz 单声道 MP3 音效池播放器（零运行时 `createOscillator` 合成，首次用户点按后解锁，切后台自动暂停）。

---

## 2. 与网页版的差异清单

| 维度 | 网页版（`src/` + `public/`） | 抖音小站版（`douyin/`） | 原因 / 说明 |
|---|---|---|---|
| 页面形态 | 单页封面 → 游戏 → 结算（DOM 叠加层） | **Feed（`scenes/feed.js`）+ 详情页（`scenes/detail.js`）双场景拆文件** | 遵循抖音小站容器规范；Feed 仅保留独立单击试玩，由平台主按钮进详情页 |
| HUD 与结算 UI | HTML/CSS DOM 叠加层（`index.html` + `hud.js`） | **纯 Canvas 2D 绘制（`dy-hud.js` + `dy-joystick.js`）** | 抖音互动内容容器无 HTML/CSS 显示层，全部元素需在安全区 `app.box` 内画布渲染 |
| 精灵格式与分辨率 | `.webp` 多级 mip（20 MB，含 `2952×2952` 分片图集） | **量化 RGBA `.png` 单张 6×6 图集（总计 1.96 MB，单边 ≤ 1536 px）**，1–3 阶放主包（193 KB）、4–8 阶放详情分包（1.77 MB） | 平台打包会静默剔除 `.webp`，且移动端 2D 离屏/纹理需控制在 ≤ 2048 px；在 390×844 @ DPR 2 下保持 ≥ 1.25× 物理像素清晰度 |
| 化龙演出（5.5s 不可跳过） | 127 帧 720×1280 `.webp` 序列（8.9 MB） | **`detail/assets/fx/dragon-ascension.mp4`（540×960 H.264 24fps，2.17 MB）经 `dy.createOffscreenVideo()` 播放**，配 `shenlong.jpg`（121 KB）无缝衔接终帧与兜底 | 避免 `.webp` 剔除并大幅压减包体；仍严格不可跳过，4.5s..5.5s 渐现结算与数字滚动 |
| 音效 | Web Audio API 运行时 `createOscillator` 合成 | **离线烘焙 5 个 44.1 kHz MP3（总计 30.7 KB）**，经 `dy.createInnerAudioContext()` 播放 | 抖音容器禁止运行时振荡器合成（`common.runtime-audio` 硬阻断） |
| 字体 | 系统字体（PingFang SC / Songti SC） | **随包静态子集化 `fonts/NotoSansSC-Subset.otf`（286 字，109 KB，SIL OFL 1.1）** | 防止安卓/iOS 真机中文方框，且不包含白名单外的 `.woff2` |
| 纪录存档 | `localStorage`（本机最快通关时间） | **抖音云存档 `dy.loadArchive()` / `dy.saveArchive()`**（最快通关时间、最高阶数、累计吞噬数） | 遵循 `dy` 公共能力规范，跨次/多端共用云档 |
| 玩法/数值/手感 | 8 阶链、经验、3 命、1.8s 无敌、摇杆曲线 | **100% 一致（直接逐字节复用 `stages.js` & `simulation.js`）** | 无技能、无 Boss、无广告、无账号、无自由文本输入 |

---

## 3. 资源体积与分包统计

- 源码目录总计：按 CLI check 统计为 `56` 个文件，`5,055,883 B`（约 `4.82 MiB`）
  - 主包素材 `douyin/assets/`：**576 KB**（Stage 1–3 PNG 图集 + 封面 `ascension.jpg` 120 KB + 字标 `title.png` 179 KB + 进化链 `evolution.png` 17 KB + 5 轨 MP3 30.7 KB）
  - 随包字体 `douyin/fonts/`：**120 KB**（`NotoSansSC-Subset.otf` 109 KB + `OFL-NotoSansSC.txt`）
  - 详情分包素材 `douyin/detail/assets/`：**4.0 MB**（Stage 4–8 PNG 图集 1.77 MB + `dragon-ascension.mp4` 2.17 MB + `shenlong.jpg` 121 KB）
  - 共享核心逻辑 `douyin/shared/`：**80 KB**
- 验收 ZIP 为 **4,900,374 B（4.67 MiB）**，转换产物为 5,205,380 B。SHA-256 为 `28775aafabf9370280933bf1cf919e5675a208ceb11c4089d90882bcd2cdb296`。


---

## 4. 用到的 CLI 命令与本地预览启动方式

### 4.1 资产同步与构建（如需更新网页版逻辑或素材）

```bash
# 同步网页版共享核心模块并校验 SHA-256
node scripts/sync-shared-dy.mjs
node scripts/sync-shared-dy.mjs --check

# 重建抖音合规素材（PNG/JPG/MP4/MP3/OTF）
python3 scripts/build-dy-assets.py
```

本轮未改根目录构建脚本。重新生成字体子集时，需在原字符集上补入「经验」二字，保留本轮字标 PNG。

### 4.2 规则单测

```bash
(cd douyin && node --test)
# 运行 `node --test`，覆盖 8 阶数值/经验递增/3 条命/无敌击退/无限海面预警/5.5s 化龙/摇杆曲线/安全区布局
```

### 4.3 抖音小站 CLI 校验、无头自检与本地预览

```bash
# 1. 静态校验与转换（stdout 含进度行，建议重定向落盘后解析 JSON）
env -u NODE_CHANNEL_FD ~/.local/bin/douyin-interact-bridge-cli check douyin --json > /tmp/dy-check.json

# 2. 打包成可预览/验收的 ZIP（放工程目录外）
env -u NODE_CHANNEL_FD ~/.local/bin/douyin-interact-bridge-cli pack douyin --out /tmp/bigfish-douyin.zip --json > /tmp/dy-pack.json

# 3. 官方双 DPR 无头自检（Feed 交互 + 进详情 + 摇杆拖动 + 往返 Feed）与详情冷启动
bash ~/.codex/skills/douyin-interact-bridge-skill/scripts/web-preview.sh selftest /tmp/bigfish-douyin.zip --scene feed --dpr both --actions docs/dy-shots/actions.json --evidence /tmp/dy-selftest-feed
bash ~/.codex/skills/douyin-interact-bridge-skill/scripts/web-preview.sh selftest /tmp/bigfish-douyin.zip --scene detail --dpr 1 --evidence /tmp/dy-selftest-detail

# 4. 启动常驻本地模拟器预览（用浏览器打开输出的 http://127.0.0.1:8784/#cli=... 地址即可试玩）
env -u NODE_CHANNEL_FD ~/.local/bin/douyin-interact-bridge-cli preview /tmp/bigfish-douyin.zip --scene feed --no-open
```

---

## 5. 验收结果（2026-12-18）

### 5.1 静态校验与回归

- 抖音小站CLI 1.2.0 的 `check douyin --json` 退出码 0，`ok: true`，`errors: []`，Canvas 2D 性能告警 0 条。转换产物共 6 条提示，详见下表。
- `cd douyin && node --test` 通过 **11/11**，失败 0，跳过 0，用时 43.55 ms。原 8 项涵盖进化、受击、移动与边缘预警、化龙、自由遨游、摇杆和设计单位热区。新增 3 项覆盖 CSS 热区、模拟器实际布局与跨阶段误触。`node scripts/sync-shared-dy.mjs --check` 核对 5 个共享模块，逐字节一致。

| 转换产物位置（dy-web-chunks） | 规则 | 提示 |
|---|---|---|
| chunk-KKV2WCPR.js 第 105 行 | api.escape | 离屏画布 getContext 跨函数传递 |
| index.js 第 2827 行 | api.escape | document.createElement 跨函数传递 |
| index.js 第 2870 行 | api.escape | dy.getSafeArea().safeArea 跨函数传递 |
| index.js 第 2949 行 | api.ignored | dy.vibrateShort 在模拟器中为空实现 |
| index.js 第 2978 行 | api.escape | 主画布 getContext 跨函数传递 |
| index.js 第 3112 行 | api.escape | dy 跨函数传递 |

5 条 api.escape 表示静态类型分析未覆盖，仍需真机确认。相对基线多一条离屏画布提示。

**外链扫描**。原样运行 `grep -rn 'https\?://' douyin/` 并非只命中 SDK。除平台 SDK 的存档地址外，还有字体及 OFL 许可里的 Adobe 和 SIL 网址、MP4 内的 x264 编码器信息，以及本地忽略的 CLI 构建缓存。保留署名、许可与编码信息。对受版本管理的可执行源码和配置运行以下命令，仅命中 `douyin-interact-bridge-sdk.js` 第 603 行，业务外链 0 条。

```bash
git grep -nI -E 'https?://' -- 'douyin/*.js' 'douyin/*.mjs' 'douyin/*.html' 'douyin/*.json'
```

### 5.2 热区与安全区

按 `ceil(88 × app.designPerCss)` 算出最小设计尺寸，触摸矩形与视觉尺寸分开。静音与 HUD 各用一列，结算时摇杆不显示，横向空间不足时两个结算按钮改为上下排列。安全区取 SDK 快照并扣除避让区域。

| 390×844 宿主内的按钮 | 热区宽 × 高（CSS px） |
|---|---|
| Feed 试玩 | 193.18 × 88.30 |
| 详情音量 | 88.19 × 88.19 |
| 重新开始 | 205.59 × 88.19 |
| 再来一局、继续遨游 | 各 140.67 × 88.19，间隔 10.82 |
| 详情加载失败重试 | 270.51 × 88.19 |

模拟器 Feed 画布为 390×761，详情画布为 390×844。两者分别采用 181 和 163 个设计单位作为最小热区边长。测试在 320×568、360×780、375×812、390×844、414×896、430×932 下各跑 DPR 1 和 2，6 个热区共 72 组，全部 ≥88×88 CSS px，越界 0 组。另按模拟器实测快照复核 6 个热区。分包失败重试仅测布局，未人为破坏分包触发下载失败。

### 5.3 同一 ZIP 的模拟器与触控验收

- `preview --no-open` 自检通过，运行错误 0，启动通知 15 ms，首次帧回调 54 ms，首个可交互帧 35 ms，Feed 卡片展示 83 ms。
- 官方 `web-preview.sh selftest` 读取 [actions.json](dy-shots/actions.json)，DPR 1、2 均通过启动、5 个操作和同实例 Feed → 详情 → Feed → 详情，合计 **10/10**。独立详情冷启动按工具支持范围跑 DPR 1，首帧 45 ms。两条命令退出码均为 0，均为 `ok: true`、`report.errors: []`。截图非黑像素比例 0.722–1.000，亮度标准差 28.4–62.1。

| 官方检查区域像素变化占比 | DPR 1 | DPR 2 |
|---|---:|---:|
| Feed 试玩进度 | 25.07% | 25.12% |
| 关闭音效 | 100% | 100% |
| 恢复音效 | 100% | 100% |
| 海面动态 | 6.59% | 5.75% |
| 摇杆拖动 | 11.27% | 9.63% |

Playwright 在官方模拟器 390×844 手机区域以 DPR 2 实点。Feed 与详情摇杆拖动各采 120 个 rAF 间隔，分别为 **60.0 和 60.0 fps**，两者 p50 均 16.7 ms、p95 均 16.8 ms。页面和控制台错误均为 0。数据为桌面模拟器帧回调采样。

| 触控路径 | 实际结果 |
|---|---|
| Feed 点试玩，再点平台主按钮 | 吞噬 0 → 1、经验 0 → 10，进入详情后两项保留 |
| 点击音量徽章，再点热区左上角 | 静音 false → true → false，第二次落点 (262, 113) 在图标外、热区内 |
| 失败后按住重开移出松手，再正常点击 | 前者保持 gameover，后者回到 playing、第 1 阶、3 命、吞噬 0 |
| 化龙淡入期按下、结算后松开，再点按钮间隙 | 两次均停留在结算页 |
| 分别点击再来一局、继续遨游 | 前者回到第 1 阶 3 命，后者进入 freeroam 并保留第 8 阶神龙 |

为重复测试结算，用浏览器调试器在本地内存设置临界局面并调用已有的 `spawnTestCreature` 触发碰撞。两次化龙都跑完 5.5 秒演出。截图中的 02:48 与 56 只是测试数据，未计作自然通关成绩。所有按钮通过触摸输入操作，提交代码和 ZIP 均没有调试入口。

### 5.4 截图对照

三轮看图依次检查了字标和按钮、结算文字对比与边距、Feed 点击反馈和小屏间距。新图为 780×1688 PNG。四张 `before-*` 与 `bf15b05` 逐字节一致。

| 画面 | 调整前 | 调整后 |
|---|---|---|
| Feed | [原图](dy-shots/before-01-feed-home.png) | [首页](dy-shots/01-feed-home.png) · [触摸反馈](dy-shots/05-feed-tap.png) |
| 详情 | [原图](dy-shots/before-02-detail-start.png) | [开局](dy-shots/02-detail-start.png) · [按下](dy-shots/06-sound-press.png) · [静音](dy-shots/07-muted.png) |
| 升阶和摇杆 | [原图](dy-shots/before-03-evolved-stage2.png) | [第 2 阶](dy-shots/03-evolved-stage2.png) |
| 失败结算 | — | [正常](dy-shots/08-gameover.png) · [按下重开](dy-shots/09-restart-press.png) |
| 化龙结算 | [原图](dy-shots/before-04-victory-settlement.png) | [正常](dy-shots/04-victory-settlement.png) · [禁用](dy-shots/10-disabled.png) · [按下再来一局](dy-shots/11-replay-press.png) · [按下继续遨游](dy-shots/12-continue-press.png) · [自由遨游](dy-shots/13-freeroam.png) |

## 6. 已知限制与真机提示

模拟器和抖音真机的能力尚未完全对齐，预览结果仅供参考，实际效果以真机为准。本轮未在 iOS 或 Android 抖音 App 验证安全区、手势、触感、音频或视频解码。未执行上传、投稿、合并 main 或部署。
