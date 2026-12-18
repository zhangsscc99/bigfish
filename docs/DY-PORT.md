# 《大鱼吞噬进化》抖音小站适配说明（`douyin/`）

本文记录将已上线网页版《大鱼吞噬进化》（仓库 `zhangsscc99/bigfish`，基线 `fef52b2`，线上 `https://openfolio.uk/bigfish/`）适配为 **抖音小站移动端竖屏互动内容（Canvas 2D）** 的架构设计、资源取舍、与网页版差异清单、验收数据及本地预览方式。

> **网页版零改动保证**：根目录及 `src/`、`public/`、`index.html`、`package.json`、`vite.config.js`、`assets/` 均未做任何修改；所有抖音小站代码与资源隔离在 `douyin/`，复用的核心玩法/渲染模块由 `scripts/sync-shared-dy.mjs` 单向逐字节同步并附 SHA-256 校验（`douyin/shared/sha256.json`）。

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
| 字体 | 系统字体（PingFang SC / Songti SC） | **随包静态子集化 `fonts/NotoSansSC-Subset.otf`（284 字，108 KB，SIL OFL 1.1）** | 防止安卓/iOS 真机中文方框，且不包含白名单外的 `.woff2` |
| 纪录存档 | `localStorage`（本机最快通关时间） | **抖音云存档 `dy.loadArchive()` / `dy.saveArchive()`**（最快通关时间、最高阶数、累计吞噬数） | 遵循 `dy` 公共能力规范，跨次/多端共用云档 |
| 玩法/数值/手感 | 8 阶链、经验、3 命、1.8s 无敌、摇杆曲线 | **100% 一致（直接逐字节复用 `stages.js` & `simulation.js`）** | 无技能、无 Boss、无广告、无账号、无自由文本输入 |

---

## 3. 资源体积与分包统计

- 源码目录总计：`53` 个文件，`4,861,793 B`（约 `4.64 MiB`）
  - 主包素材 `douyin/assets/`：**396 KB**（Stage 1–3 PNG 图集 + 封面 `ascension.jpg` 120 KB + 进化链 `evolution.png` 17 KB + 5 轨 MP3 30.7 KB）
  - 随包字体 `douyin/fonts/`：**120 KB**（`NotoSansSC-Subset.otf` 108 KB + `OFL-NotoSansSC.txt`）
  - 详情分包素材 `douyin/detail/assets/`：**4.0 MB**（Stage 4–8 PNG 图集 1.77 MB + `dragon-ascension.mp4` 2.17 MB + `shenlong.jpg` 121 KB）
  - 共享核心逻辑 `douyin/shared/`：**80 KB**
- 打包产物 ZIP（`pack` 生成，存于仓库外 `/tmp/bigfish-douyin.zip`）：**4,714,896 B（4.50 MiB）**（远低于 50 MiB 平台上限；解压产物 `5.01 MB` 远低于 256 MiB 上限）。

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

### 4.2 规则单测

```bash
cd douyin && npm test
# 运行 `node --test`，覆盖 8 阶数值/经验递增/3 条命/无敌击退/无限海面预警/5.5s 化龙/摇杆曲线/安全区布局
```

### 4.3 抖音小站 CLI 校验、无头自检与本地预览

```bash
# 1. 静态校验与转换（stdout 含进度行，建议重定向落盘后解析 JSON）
env -u NODE_CHANNEL_FD ~/.local/bin/douyin-interact-bridge-cli check douyin --json > /tmp/dy-check.json

# 2. 打包成可预览/验收的 ZIP（放工程目录外）
env -u NODE_CHANNEL_FD ~/.local/bin/douyin-interact-bridge-cli pack douyin --out /tmp/bigfish-douyin.zip --json > /tmp/dy-pack.json

# 3. 官方双 DPR 无头自检（Feed 交互 + 进详情 + 摇杆拖动 + 往返 Feed）与详情冷启动
bash ~/.agents/skills/douyin-interact-bridge-skill/scripts/web-preview.sh selftest /tmp/bigfish-douyin.zip --scene feed --dpr both --actions /tmp/dy-actions.json --evidence /tmp/dy-selftest-feed
bash ~/.agents/skills/douyin-interact-bridge-skill/scripts/web-preview.sh selftest /tmp/bigfish-douyin.zip --scene detail --dpr 1 --evidence /tmp/dy-selftest-detail

# 4. 启动常驻本地模拟器预览（用浏览器打开输出的 http://127.0.0.1:8784/#cli=... 地址即可试玩）
env -u NODE_CHANNEL_FD ~/.local/bin/douyin-interact-bridge-cli preview douyin --no-open
```

---

## 5. 本轮已验收断言与实测数据

### 5.1 自动化校验与单测

- **`check douyin --json`**：退出码 `0`，`ok: true`，`errors: []`（0 个错误），**0 个业务源码告警**（仅 5 条 CLI 转换产物 `dy-web-chunks/index.js` 例行提示）。
- **`node --test`（`douyin/tests/rules.test.mjs`）**：**8 / 8 全部通过（43 ms）**，覆盖：
  1. 8 阶名称、体长倍率、鹏 `displayScale=0.8`、猎物经验与升阶经验严格递增；
  2. 同阶/低阶吞食经验差异与升阶不回血；
  3. 3 条命、1.8s 无敌、受击击退、0 命死亡至 Game Over；
  4. 无限海面无边界移动与高阶进屏前边缘预警；
  5. 第 7 阶升至第 8 阶触发 `victory` 与 `continueFreeRoam`；
  6. 5.5s 不可跳过化龙演出状态机（`ceremony → merging (4.5s) → result (5.5s)`）；
  7. 虚拟摇杆 9px 死区、`raw^1.65` 曲线、44px 满速点与 52px 随动锚点；
  8. 详情页 HUD 静音键与结算按钮全部 ≥ `88×88` 且严格落于安全区 `app.box` 内。
- **外链与禁调扫描**：`grep -rn 'https\?://' douyin/` 代码命中仅平台 SDK（`douyin-interact-bridge-sdk.js`）；业务代码零 `ctx.clip()`、零 `createOscillator`、零 `shadowBlur`、零 `.webp`/`.ogg`/`.woff2`。

### 5.2 预览无头自检与 Playwright 390×844 试玩实测

- **`preview douyin --no-open` 自检日志**：
  - `✔ 预览自检通过`
  - `运行报告：已开始运行，首次帧回调 52 ms，0 个错误`
  - `✔ 已收到启动通知（16 ms）`，**首个可交互帧 `41 ms`**（重启后 `29 ms`），模拟器 Feed 卡片展示 `78 ms`。
- **官方 `web-preview.sh selftest`（双 DPR 1 & 2）**：
  - Feed 启动、单点 `轻点吞噬试玩`（`region_change ≈ 10.9%`）、平台主按钮进详情、详情动态推进（`7.4%`）、偏右下摇杆拖动（`9.3%`）、返回 Feed 进度保持，以及独立 `--scene detail` 冷启动（首帧 `44 ms`）**全部 `ok: true`，0 runtime error**。
- **Playwright 390×844 @ DPR 2 页内 rAF 实测帧率**：
  - Feed 场景：**60.6 fps**（`avg 16.51 ms`，`p50 16.7 ms`，`p95 16.8 ms`，109 帧样本）
  - Detail 游玩（拖动虚拟摇杆实时渲染）：**60.0 fps**（`avg 16.67 ms`，`p50 16.7 ms`，`p95 16.7 ms`，121 帧样本）
  - 控制台/页面错误数：`0`。
- **视觉试玩截图（已人工逐张目视核验，无白屏、无中文方框、HUD 与摇杆不遮挡玩家与宿主控件）**：
  - `docs/dy-shots/01-feed-home.png`：Feed 首屏（来自 `preview` 模拟器实机截屏）
  - `docs/dy-shots/02-detail-start.png`：详情页开局（Stage 1 蝌蚪 + 顶部安全区 HUD + 边缘高阶预警 `!` + 偏右下摇杆）
  - `docs/dy-shots/03-evolved-stage2.png`：升阶至第 2 阶青蛙 + 详情页摇杆主动拖曳偏转态
  - `docs/dy-shots/04-victory-settlement.png`：「化龙」结算页（通过真实 `dy-hud.js` + `dy-ceremony.js` + `NotoSansSC-Subset.otf` 在 390×844 DPR 2 渲染验收，未向业务源码注入任何调试钩子）

---

## 6. 已知限制与真机提示

1. **模拟器和抖音真机的能力尚未完全对齐，预览结果仅供参考，实际效果以真机为准。**
2. 当前版本仅完成本地 CLI `check`、`pack`、无头自检与浏览器 390×844 试玩验收，**尚未执行 `upload` / `publish`**，也尚未在 Android / iOS 抖音 App 真机上进行安全区、手势、音频听感与 `OffscreenVideo` 硬件解码实测。
3. 容器能力边界：无广告、无外链跳转、无第三方 SDK、无玩家自由文本录入；单个互动内容包 ZIP 上限 50 MiB（当前 4.50 MiB，余量充足）；每个作品在平台只可正式投稿一次。
