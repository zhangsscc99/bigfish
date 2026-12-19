# 《神龙：吞噬进化》抖音小站适配说明（`douyin/`）

本文记录将已上线网页版（仓库 `zhangsscc99/bigfish`，基线 `fef52b2`，线上 `https://openfolio.uk/bigfish/`）适配为 **抖音小站移动端竖屏互动内容（Canvas 2D）** 的架构设计、资源取舍、与网页版差异清单、验收数据及本地预览方式。

> **网页版零改动保证**：根目录及 `src/`、`public/`、`index.html`、`package.json`、`vite.config.js`、`assets/` 均未做任何修改；所有抖音小站代码与资源隔离在 `douyin/`，复用的核心玩法/渲染模块由 `scripts/sync-shared-dy.mjs` 单向逐字节同步并附 SHA-256 校验（`douyin/shared/sha256.json`）。

## 本轮定名与封面

本轮以 `lane/douyin-ui` 的 `692ccd6` 为基线，在 `lane/douyin-rename` 交付。远端回退标签 `rollback-douyin-before-rename` 指向同一基线。抖音小站使用全角冒号，名称为 **神龙：吞噬进化**。`openplay.json` 的 `title`、`index.html` 的页面标题、`main.js` 的 `TITLE` 和验收 ZIP 中 `project.config.json` 的 `projectname` 一致。平台草稿未改动。

- Feed 的 `assets/cover/title.png` 为 1200×300 透明字标，以 Ma Shan Zheng 排印。「神龙」用大字，双菱形金点表示全角冒号，「吞噬进化」用较小的字接在右侧。金色渐变与朱红描边衬出笔画。按安全区宽高等比缩放，图片解码前在同一位置绘制同名文字。
- 副文案为「一尾蝌蚪 · 八阶化龙」。保留八阶进化链、「点击“进入详情”吞噬试玩」和平台主按钮「进入详情」。详情开局在 HUD 下方显示同名题字，第 2 秒开始淡出，第 2.5 秒消失，不阻塞操作。若提前升阶，题名让位给升阶提示。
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
- `scenes/feed.js`（独立 Feed 场景）：全画布神龙化龙主视觉 + 8 阶进化链条 + 单击互动试玩按钮（`点击“进入详情”吞噬试玩`，可点区远大于 `88×88`，仅支持独立单击，禁止滑动/长按/双击连击；无业务弹窗/Toast/自绘主按钮；由平台主按钮「进入详情」切换）。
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

- 源码目录总计：按 CLI check 统计为 `56` 个文件，`5,078,371 B`（约 `4.84 MiB`）
  - 主包素材 `douyin/assets/`：**596 KB**（Stage 1–3 PNG 图集 + 封面 `ascension.jpg` 120 KB + 字标 `title.png` 200 KB + 进化链 `evolution.png` 17 KB + 5 轨 MP3 30.7 KB）
  - 随包字体 `douyin/fonts/`：**120 KB**（`NotoSansSC-Subset.otf` 109 KB + `OFL-NotoSansSC.txt`）
  - 详情分包素材 `douyin/detail/assets/`：**4.0 MB**（Stage 4–8 PNG 图集 1.77 MB + `dragon-ascension.mp4` 2.17 MB + `shenlong.jpg` 121 KB）
  - 共享核心逻辑 `douyin/shared/`：**80 KB**
- 验收 ZIP 为 **4,919,920 B（4.69 MiB）**，转换产物为 5,226,163 B。CLI 统计的主包与详情分包压缩大小分别为 765,222 B 和 4,148,052 B。SHA-256 为 `aa36b32e6aa1ddb356a12b1527694ca628ecd86bb80cdc6f4da0d62b28ef232c`。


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

本轮未改根目录构建脚本。重建素材时请保留本轮字标 PNG，字体子集需包含「经验」二字。重建后按第 5.1 节复核字体和视频的元数据。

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
env -u NODE_CHANNEL_FD ~/.local/bin/douyin-interact-bridge-cli preview douyin --no-open
```

---

## 5. 验收结果（2026-12-18）

### 5.1 静态校验与回归

- 抖音小站CLI 1.2.0 的 `check douyin --json` 退出码 0，`ok: true`，`errors: []`，Canvas 2D 性能告警 0 条。转换产物共 6 条提示，详见下表。
- `cd douyin && node --test` 通过 **13/13**，失败 0，跳过 0，用时 43.72 ms。原 11 项覆盖进化、受击、移动与预警、化龙、自由遨游、摇杆、热区与跨阶段误触。新增 2 项覆盖全角冒号与名称一致性、两种尺寸下的字标比例和按钮间距。`node scripts/sync-shared-dy.mjs --check` 核对 5 个共享模块，逐字节一致。

| 转换产物位置（dy-web-chunks） | 规则 | 提示 |
|---|---|---|
| chunk-KKV2WCPR.js 第 105 行 | api.escape | 离屏画布 getContext 跨函数传递 |
| index.js 第 2831 行 | api.escape | document.createElement 跨函数传递 |
| index.js 第 2874 行 | api.escape | dy.getSafeArea().safeArea 跨函数传递 |
| index.js 第 2953 行 | api.ignored | dy.vibrateShort 在模拟器中为空实现 |
| index.js 第 2982 行 | api.escape | 主画布 getContext 跨函数传递 |
| index.js 第 3116 行 | api.escape | dy 跨函数传递 |

5 条 api.escape 表示静态类型分析未覆盖，仍需真机确认。提示类型和数量与基线一致。

**外链扫描**。将 CLI 自动生成的 `douyin/.douyin-interact-bridge-cli/build/` 移到工程外留档后，原命令仅命中 `douyin-interact-bridge-sdk.js` 第 603 行的存档接口，业务外链 0 条。重新执行 check 或 pack 会再生成含平台运行时代码的缓存，需区分源码和生成目录。

- 字体 CFF 署名及 OFL 文件头的网址采用域名形式，保留 Adobe 署名、许可正文及字体 name 表。与基线比对，286 个字符映射、812 个字形轮廓及水平度量均一致。
- MP4 用 FFmpeg 流复制去除 x264 写入的编码器说明（唯一的 SEI），逐帧核对 132 帧的解码校验值和时间戳均一致。

```bash
grep -rn 'https\?://' douyin/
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

模拟器 Feed 画布为 390×761，详情画布为 390×844。两者分别采用 181 和 163 个设计单位作为最小热区边长。测试在 320×568、360×740、360×780、375×812、390×844、414×896、430×932 下各跑 DPR 1 和 2，6 个热区共 84 组，全部 ≥88×88 CSS px，越界 0 组。另按模拟器实测快照复核 6 个热区。分包失败重试仅测布局，未人为破坏分包触发下载失败。

**两种尺寸的封面复核**。390×844 使用官方默认模拟器。360×740 为 Playwright 补充模拟，按默认宿主相同的顶、底、右侧留边调整手机框、入口位置及内存中的安全区快照。Feed 画布实测为 360×657，详情为 360×740。两个尺寸均点击试玩后从平台入口进入详情并保留 10 点经验。以下为 CSS px。

| 宿主 | 字标横向范围 | 字标纵向范围 | 试玩热区 | 热区底边至平台入口 |
|---|---|---|---|---|
| 390×844 | 21.34–327.05 | 122.83–199.26 | 193.18 × 88.30 | 7.81 |
| 360×740 | 30.07–297.32 | 121.90–188.71 | 166.78 × 88.02 | 6.74 |

### 5.3 模拟器与触控验收

- `preview douyin --no-open` 自检通过，运行错误 0，启动通知 15 ms，首次帧回调 54 ms，首个可交互帧 42 ms，Feed 卡片展示 78 ms。
- 官方 `web-preview.sh selftest` 读取 [actions.json](dy-shots/actions.json)，DPR 1、2 均通过启动、5 个操作和同实例 Feed → 详情 → Feed → 详情，合计 **10/10**。Feed 与详情均显式通知就绪。4 组画面比较均无 DPR 布局偏差。独立详情冷启动按工具支持范围跑 DPR 1，首帧回调 44 ms，可交互帧 39 ms。两条命令退出码均为 0，均为 `ok: true`、`report.errors: []`。截图非黑像素比例 0.722–1.000，亮度标准差 29.8–62.8。

| 官方检查区域像素变化占比 | DPR 1 | DPR 2 |
|---|---:|---:|
| Feed 试玩进度 | 25.09% | 25.12% |
| 关闭音效 | 100.00% | 100.00% |
| 恢复音效 | 100.00% | 100.00% |
| 海面动态 | 5.84% | 5.75% |
| 摇杆拖动 | 8.30% | 6.99% |

Playwright 在官方模拟器 390×844 手机区域以 DPR 2 实点。Feed 与详情摇杆拖动各采 120 个 rAF 间隔，分别为 **60.0 和 60.0 fps**，两者 p50 均为 16.7 ms，p95 分别为 16.7 和 16.8 ms。页面和控制台错误均为 0。数据为桌面模拟器帧回调采样。

| 触控路径 | 实际结果 |
|---|---|
| Feed 点试玩，再点平台主按钮 | 吞噬 0 → 1、经验 0 → 10，进入详情后两项保留 |
| Feed 试玩 3 次后进入详情并触发同阶碰撞 | 携带 30 点经验，开局 0.82 秒时已升至第 2 阶，提示与题名无重叠 |
| 点击音量徽章，再点热区左上角 | 静音 false → true → false，第二次落点 (262, 113) 在图标外、热区内 |
| 失败后按住重开移出松手，再正常点击 | 前者保持 gameover，后者回到 playing、第 1 阶、3 命、吞噬 0 |
| 化龙淡入期按下、结算后松开，再点按钮间隙 | 两次均停留在结算页 |
| 分别点击再来一局、继续遨游 | 前者回到第 1 阶 3 命，后者进入 freeroam 并保留第 8 阶神龙 |

为重复测试结算，用浏览器调试器在本地内存设置临界局面并调用已有的 `spawnTestCreature` 触发碰撞。两次化龙都跑完 5.5 秒演出。截图中的 02:48 与 56 只是测试数据，未计作自然通关成绩。所有按钮通过触摸输入操作，提交代码和 ZIP 均没有调试入口。

### 5.4 截图对照

逐轮看图后收紧「神龙」字距，为冒号留白，给副文案加细金边。新图共 16 张，默认尺寸为 780×1688 PNG，小屏为 720×1480 PNG。四张 `before-*` 保留早期版本 `bf15b05` 的画面，本轮直接基线可从 `692ccd6` 查看。

| 画面 | 调整前 | 调整后 |
|---|---|---|
| Feed | [原图](dy-shots/before-01-feed-home.png) | [首页](dy-shots/01-feed-home.png) · [触摸反馈](dy-shots/05-feed-tap.png) |
| 详情 | [原图](dy-shots/before-02-detail-start.png) | [开局](dy-shots/02-detail-start.png) · [按下](dy-shots/06-sound-press.png) · [静音](dy-shots/07-muted.png) |
| 360×740 补充模拟 | — | [Feed](dy-shots/14-feed-360x740.png) · [详情开局](dy-shots/15-detail-360x740.png) |
| 升阶和摇杆 | [原图](dy-shots/before-03-evolved-stage2.png) | [第 2 阶](dy-shots/03-evolved-stage2.png) · [开局升阶时隐藏题名](dy-shots/16-early-evolution.png) |
| 失败结算 | — | [正常](dy-shots/08-gameover.png) · [按下重开](dy-shots/09-restart-press.png) |
| 化龙结算 | [原图](dy-shots/before-04-victory-settlement.png) | [正常](dy-shots/04-victory-settlement.png) · [禁用](dy-shots/10-disabled.png) · [按下再来一局](dy-shots/11-replay-press.png) · [按下继续遨游](dy-shots/12-continue-press.png) · [自由遨游](dy-shots/13-freeroam.png) |

## 6. 已知限制与真机提示

模拟器和抖音真机的能力尚未完全对齐，预览结果仅供参考，实际效果以真机为准。本轮未在 iOS 或 Android 抖音 App 验证安全区、手势、触感、音频或视频解码。未执行上传、投稿、合并 main 或部署。

## 7. UI 修订：展示框（墨玉谍）+ 按钮保持不动（2026-12-18，lane/douyin-ui2）

按用户要求「按钮都不能改，要改的是显示东西的框」：**按钮与摇杆零改动**——`douyin/dy-buttons.js`（`drawButton` / `plate` / `icon` / `retryRect`）、`douyin/dy-joystick.js` 与定名版 `c4956f2` 逐字节一致，Feed 试玩胶囊仍为 `style: 'jade'`，详情/结算按钮仍为 `vermilion` / `sea` / 静音 `jade|vermilion` + `disabled`。本轮只重做「显示信息的框」与文字层级，新增展示层模块 `douyin/dy-panels.js`。

### 7.1 设计令牌（墨玉谍）

- 色：`ink #070d12` / `inkTop #122630`（面板上端墨青 → 下端近黑）；`gold #f3c973` / `goldHi #ffe6a6`（主信息）；`cream #fff5df` / `creamDim`（正文）；`caption #c9c2b2`（说明小字）；`teal #8fe0d4`（下一阶 / 新纪录）；`danger #ff9483`（命数耗尽 / 预警）。
- 形：圆角 26（信息卡 / HUD）、32（结算卡）；1.6 外缘细金线 + 内收 6 的「子口」细线（1 / 0.13）+ 顶边柔光 + 底边压暗 + 顶钉金菱；全部烘焙进 2× 离屏画布缓存（`drawImage` 合成，逐帧零渐变创建）。
- 字：Noto Sans SC 子集；700 主信息 / 600 数值与说明 / 500 说明小字。
- 进度条：14–16 高圆头轨（半透明白 + 暗边），金釉实色 `#eeb04e` + 顶部高光线。

### 7.2 改了什么

- **Feed 进化卡**（`scenes/feed.js`）：状态区与八阶进化链上下分卡内两个矩形（测试断言二者不相交，间隔 28 单位 + 细金线分隔）；左「第N阶」小字 + 阶名大字叠排（圆形头像带金色背光），右「已吞」小字 + 数字叠排；经验条 + `经验 x/y` 右对齐；八阶链穿一条「航道」细金线（已走过的一段点亮），当前阶加柔光与下方小菱标，未达阶 0.42 透明度；副题「一尾蝌蚪 · 八阶化龙」改为居中文字 + 两侧渐隐细金线 + 端头小菱（不再用胶囊底框），加深色描边保证压在龙图上可读。
- **详情 HUD**（`dy-hud.js`）：同一墨玉谍面板，三行不变（当前阶 + 三命 / 经验条 + 数值 / 下一阶 + 吞噬·计时）；静音键、摇杆、热区与布局几何完全沿用上一轮。
- **失败 / 化龙结算卡**：`go`（暗红细金线）/`vic`（金线 + 「化龙」题字背后朱红背光）两套面板底；数据格圆角 14 + 半透明白 0.045 + 细线。
- **阶前预警条**（`dy-renderer.js`）：与 HUD 同一套墨底 + 细金线，阶色只用于标题字。
- `dy-gradients.js` 删除（按钮改回原版后不再被引用）。

### 7.3 验收（2026-12-18，390×844 / 360×740 / 412×915 模拟器宿主）

- `douyin-interact-bridge-cli check douyin --json` → `ok:true`、`errors: []`（9 条忽略的 `dy-web-chunks/` 提示）。
- `preview --no-open` → `✔ 预览自检通过`（首个可交互帧 37 ms）。
- `cd douyin && node --test` → **13/13 通过**（含信息条与进化链不相交、不越安全区、7 尺寸 × DPR 1/2 布局、热区 ≥88×88、按钮标签不溢出）。
- Playwright 390×844 全流程：60.3 fps（p95 16.8 ms），`errors: []`；360×740 无报错。
- 截图：`docs/dy-shots/34-390-*.png`（feed / detail-start / late-stage / victory / gameover / 各按钮按压态）、`docs/dy-shots/34-360-*.png`；改版前对照保留 `before-20-390-*.png`。


## 9. 2026-12-18 海水背景替换（neon v2 深海浅蓝贴图）

- 详情分包新增 `douyin/detail/assets/ocean/ocean-bg.jpg`（1536² JPEG Q90，208,415 B）→ 详情分包素材 4.0 MB → **约 4.2 MB**；`pack` 后 zip **5,133,429 B（4.9 MiB）**。用 JPEG 而非 WebP：CLI 构建会把 `.webp` 静默转 `.png` 且不改 JS 引用，JPEG 原样保留。
- `douyin/shared/game/oceanBg.js`、`douyin/shared/game/renderer.js` 已由 `scripts/sync-shared-dy.mjs` 逐字节同步（`--check` 通过）；`oceanBg.js` 在抖音宿主检测到 `dy.createOffscreenVideo` 时使用 `detail/assets/ocean/ocean-bg.jpg`、构造即加载、世界空间无缝平铺（双缓冲平移 + 窄条重铺）。
- 验收：`check douyin --json` → `ok:true / errors: []`（9 条既有忽略 warning）；`cd douyin && node --test` 13/13；模拟器 390×844 详情页实测加载 `ocean-bg.jpg` 200（208,415 B），开局海面为浅蓝焦散海底，无兜底色/无报错（`docs/dy-shots/dy-smoke-playing.png`）。
- 注意：抖音 SDK `Image()` 的 `decoding` 属性不可写——共享代码不得设置 `img.decoding`。

---

## 10. 2026-12-18 视觉全面对齐网页版（标题保留《神龙：吞噬进化》，`lane/douyin-align`）

以基线 `d8c048b`（回退标签 `rollback-before-douyinalign`）为起点，除抖音必需的平台外壳（Feed 卡片、`轻点吞噬试玩` 朱红按钮、平台 `进入详情` 与抖音宿主适配层）外，详情页首屏、游戏内 HUD、升阶提示、失败页与化龙演出/结算页全部对齐网页版（`index.html`、`src/style.css`、`src/ui/cover.css`、`src/ui/victory.css`、`src/ui/hud.js`、`src/ui/ceremonyPlayer.js`），标题保持《神龙：吞噬进化》。

### 10.1 改动与文件清单

| 文件 | 变更说明 |
|---|---|
| `douyin/dy-cover.js`（新增） | 详情页首屏（标题/封面页）：深绛霞光底 + 羽化祥云 + 星轨光环 + 羽化神龙日轮主视觉 + 红金主标题「神龙：吞噬进化」+ 副题「一尾蝌蚪 · 八阶化龙」+ 八阶进化链（无黑框，按网页列宽权重对齐）+ 金色「开始游戏」按钮（热区 ≥88×88 CSS px）+ 提示「拖动虚拟摇杆 · 吞噬同阶或低阶生物」；全渐变离屏烘焙，零每帧渐变 |
| `douyin/scenes/detail.js` | 进详情先呈标题封面页（`sim.mode === 'title'`），点击金色「开始游戏」后才调用 `enterDetailGameplay()` 进入游戏（并无缝继承 Feed 试玩进度）；移除旧开局 2.5s 悬浮题名 |
| `douyin/dy-session.js` | 新增 `prepareDetailAssets()`，挂载详情页时仅启用详情分包资源而不抢先开局 |
| `douyin/dy-hud.js` | ① 游戏内 HUD 改为网页版双行深海毛玻璃栏（`第 N 阶` 青碧 + 阶名象牙白 + 3 心形胶囊 + `吞 N 00:00` + 玻璃圆静音按钮，热区 ≥88×88 CSS px；第二行玉青→暖金三段式圆头经验条，无 `ctx.clip()`）；② 失败页改为深海暗红细边卡片、`被【X】吞噬`、三格数据、青金渐变胶囊「重新开始」与「点击按钮开启新一局深海蜕变」；③ 化龙结算页去掉黑框卡片，改为开放式祥云托底 + 「第 8 阶 · 神龙」双菱金线 + 书法「化龙」+ 朱红倾斜「神龙通关」印章 + 渐隐双栏数据（秒表/小鱼图标）+ 奖杯「最快纪录」与红底「新纪录」徽章 + 金/绛双八角按钮（合帧期隐藏不可点，result 阶段显现） |
| `douyin/dy-ceremony.js` | 对齐网页版 `victory.css` 竖屏构图：冷海→朱红霞光背景、2.5s..4.5s 平滑拉远（顶边居中锚定）、终帧海报四边柔羽化无缝融底；保留 `DRAGON_CEREMONY_DELAY_MS`（2.8s 化龙停留）与 5.5s 不可跳过演出 |
| `douyin/dy-renderer.js` | 升阶提示条对齐网页版深海半透明底 + 阶色边框 + 圆角 14 |
| `douyin/detail/assets/cover/{clouds,orbit,start-btn}.png`、`douyin/detail/assets/victory/{hualong-title,clouds}.png` | 由网页版对应 SVG 离线栅格化并 256 色量化（共 86.7 KB），避免抖音小游戏运行期依赖 `.svg` 或 `.webp` |
| `douyin/tests/buttons.test.mjs` | 保留全部既有断言，补充详情首屏布局与「开始游戏」热区/防误触测试 |
| `docs/dy-shots/actions.json`、`docs/dy-shots/tools/playwright-shots.mjs` | 同步详情首屏点击「开始游戏」步骤及 2.8s 化龙延迟后的演出帧与结算页采集 |

### 10.2 抖音平台约束导致的必要差异说明

- **化龙演出媒体**：网页版使用 127 帧 720×1280 `.webp`（约 16 MB），抖音小站构建会静默剔除/转码 `.webp` 且需控分包体，因此继续使用既有 `detail/assets/fx/dragon-ascension.mp4`（2.17 MB）经 `dy.createOffscreenVideo()` + 离屏画布 `paintTo` 合成（非 HTML `<video>`），配四边柔羽化 `shenlong.jpg` 无缝收尾。
- **静音与按钮热区**：视觉造型严格对齐网页版（如 28px 级玻璃圆静音标、4.2:1 金色开始按钮、双八角结算按钮），触摸判定矩形则按抖音容器规范保持 `≥88×88 CSS px` 并完全落在 `app.box` 安全区内。
- **Feed 外壳**：保留 Feed 推荐流场景（`scenes/feed.js`）、朱红「轻点吞噬试玩」按钮及平台侧「进入详情」入口，标题与素材均为《神龙：吞噬进化》（无旧名残留）。

### 10.3 验收结果（2026-12-18）

- `node scripts/sync-shared-dy.mjs --check`：5 个共享模块逐字节一致；非抖音源码（`index.html`、`src/`、`public/`、`e2e/`）0 改动。
- `cd douyin && node --test`：**13/13 通过**（0 失败、0 跳过）。
- `douyin-interact-bridge-cli check`：`ok: true`、`errors: []`、`container: passed`、`canvas2d: 0 errors`（11 条既有忽略提示；注：ExFAT 外置盘会生成 macOS `._*` AppleDouble 文件，在 APFS 暂存目录校验与打包均 0 错误）。
- `douyin-interact-bridge-cli pack --out /tmp/bigfish-douyin-align.zip`：**5,227,501 B（4.99 MiB）**，SHA-256 `0880835bb881f942a2b6ce343701fd8ad54e7050f578a5c234e4d2c7feda9a0d`。
- 模拟器 390×844 与 360×740 实测全流程（`errors: []`），截图保存于 `docs/dy-shots/align-{390,360}-{feed,detail-cover,detail-playing,late-stage,gameover,ceremony,victory,freeroam}.png`。

---

## 11. 2026-12-19 Feed 页面对齐网页版封面（`lane/feed-align`）

以基线 `abd6df2`（回退标签 `rollback-before-feedalign`）为起点，按用户纠正（「我说的是 feed 页面呀」），将 **Feed 页面（`douyin/scenes/feed.js`）本身**全面对齐网页版封面与已对齐的详情页首屏，去掉旧版「墨玉谍 HUD 卡」与压到标题/顶栏的大图背景。

### 11.1 改动与文件清单

| 文件 | 变更说明 |
|---|---|
| `douyin/assets/cover/{clouds,orbit}.png`（由 `douyin/detail/assets/cover/` `git mv`） | 祥云与星轨环移入主包，Feed 与详情页首屏共同复用，零重复打包 |
| `douyin/dy-cover.js` | 改为从 `assets/cover/` 加载 `clouds.png`、`orbit.png`；抽出公共函数 `drawCoverBackdrop(ctx, app, coverLayout, time)`（深绛霞光底 + 祥云 + 星轨环 + 羽化红日盘龙 + 金色星火 + 红金书法主标题「神龙：吞噬进化」+ 副题「一尾蝌蚪 · 八阶化龙」+ 八阶进化链无黑框 + 底部提示「拖动虚拟摇杆 · 吞噬同阶或低阶生物」）；`drawDetailCover` 复用该函数并保留金色「开始游戏」按钮（详情首屏零回归） |
| `douyin/scenes/feed.js` | 移除旧「墨玉谍 HUD 卡」及全屏压顶大图；复用 `dy-cover.js` 的 `computeCoverLayout` 与 `drawCoverBackdrop`；仅保留平台所需交互外壳：**朱红釉「轻点吞噬试玩」胶囊按钮**（`drawButton(..., 'vermilion', ...)`，热区 ≥88×88 CSS px、严格在 `app.box` 安全区内、仅独立单击有效）；注：已在第 13 节改为纯可点击（保留波纹/按下/振动反馈，不再吞噬、不加经验、不飘字、不带入详情进度） |
| `douyin/tests/buttons.test.mjs` | 保留详情/HUD/结算/防误触全部既有断言；更新 Feed 布局断言为验证旧卡片已移除、字标→副题→神龙留白（≥160）→八阶链→朱红试玩按钮→提示文案全部落在安全区内且不重叠、文字不溢出、朱红样式与无旧名残留 |
| `docs/dy-shots/feed-{390,360}-{feed,detail-cover,detail-playing}.png`、`docs/dy-shots/feed-{390,360}-report.json` | 390×844 与 360×740 双尺寸模拟器实测截图与报告 |

### 11.2 保留的平台外壳说明

- **「轻点吞噬试玩」按钮**：按用户要求保持朱红釉（`vermilion`），热区在 390×844 为 181 设计单位（88.3 CSS px），在 360×740 为 209 设计单位（88.0 CSS px），位于安全区内，不与右侧互动栏或底部「进入详情」重叠。
- **「进入详情」按钮**：由抖音平台/模拟器容器渲染（非 `scenes/feed.js` 自绘，按容器规范禁止作者自定义样式），保持原样保留。

### 11.3 验收结果（2026-12-19）

- `cd douyin && env -u NODE_CHANNEL_FD -u NODE_CHANNEL_SERIALIZATION_MODE node --test`：**13/13 通过**（0 失败、0 跳过）。
- `douyin-interact-bridge-cli check /tmp/dy-feedalign-stage --json`：`ok: true`、`errors: []`、`container: passed`（10 条既有忽略提示；APFS 暂存目录规避 ExFAT `._*`）。
- `douyin-interact-bridge-cli pack /tmp/dy-feedalign-stage --out /tmp/bigfish-douyin-feedalign.zip --json`：**5,223,410 B（4.98 MiB）**，SHA-256 `ac590c3b6cd001e55fb92f208fd2db9bd5a22df7835e0d3d77487f869b58cbd7`。
- 模拟器 390×844 与 360×740 实测：`errors: []`；历史版本曾有 Feed 单击试玩带入详情（`eaten: 1, xp: 10`），已在第 13 节移除该副作用。

---

## 12. 2026-12-19 背景音乐（BGM）接入（`lane/bgm`）

- **素材位置与参数**：与网页版共用同一成品 MP3，置于详情分包 `douyin/detail/assets/audio/bgm.mp3`（避免进入 Feed 主包，且 MP3 原样保留不触发 `.webp` 转换坑）：
  - 编码/码率：`libmp3lame` MP3，**44.1 kHz 立体声，128 kbps CBR**，时长 **45.33 s**
  - 文件大小：**726,456 B（≈ 709 KB / 0.69 MiB）**（≤ 1 MB）
  - 响度：**-15.2 LUFS**（LRA 2.1 LU）；施加 `15ms` 淡入 / `150ms` 淡出，首尾采样跳变 `≤ 0.000005`，循环无爆音。
- **播放策略与 SDK 约束**（`douyin/dy-audio.js`、`douyin/dy-session.js`、`douyin/main.js`）：
  - 使用懒加载单例 `dy.createInnerAudioContext()`（`src = 'detail/assets/audio/bgm.mp3'`、`loop = true`、`autoplay = false`）；不写入 `currentTime`、不使用运行时 Web Audio 合成、不每帧创建音频对象。
  - **禁止自动播放**：Feed 卡片页与详情首屏封面均不创建/不请求/不播放 BGM；仅在用户点击「开始游戏」进入 `playing` 后播放（Feed 试玩按钮现为纯可点击，不触发音频解锁或播放）。
  - **音量与模式策略（与网页版一致）**：局内与自由遨游 `0.38`，化龙演出/结算降至 `0.28`，`gameover` / `title` / 切回 Feed 场景停止或暂停；静音按钮同时控制 BGM 与音效（初始非静音）；切后台 `hide` 暂停、回前台 `show`（详情局内且未静音）自动续播。
- **验收结果（2026-12-19）**：
  - `node scripts/sync-shared-dy.mjs --check`：5 个共享模块逐字节一致。
  - `cd douyin && node --test`：**15/15 通过**（新增 `douyin/tests/audio.test.mjs` 2 条 BGM 资源体积与状态/静音/切后台联动断言）。
  - `douyin-interact-bridge-cli check`（APFS 暂存目录规避 ExFAT `._*`）：`ok: true`、`errors: []`、`files: 66`、`bytes: 6,173,888`。
  - `douyin-interact-bridge-cli pack`：`ok: true`，ZIP **5,947,720 B（≈ 5.7 MB）**，SHA-256 `3905f536653960ba266b00898683736c02e40f60d3fc051bbaadf38bdf93b99f`；包内确认包含 `detail/assets/audio/bgm.mp3`（726,456 B）。
  - 模拟器实测（详情页 390×844）：点击「开始游戏」前 0 次 BGM 请求；点击后请求 `detail/assets/audio/bgm.mp3` 返回 **206（726,456 B）** 并调用 `createInnerAudioContext` → `audio.play`；点击静音按钮后立即触发 9 路 `audio.pause`（8 路音效池 + 1 路 BGM）。
- 截图视觉复核：`docs/dy-shots/feed-390-feed.png`、`docs/dy-shots/feed-360-feed.png` 与网页版封面/详情首屏一眼同款，龙首与标题/顶栏无重叠，无旧 HUD 卡，无裁切，无旧名残留；`feed-{390,360}-detail-cover.png` 无回归。

---

## 13. 2026-12-19 Feed「轻点吞噬试玩」改为纯可点击（无效果、不加经验，`lane/feed-tap`）

以基线 `949cf3b`（回退标签 `rollback-before-feedtap`）为起点，按用户要求将 Feed 页朱红「轻点吞噬试玩」按钮改为**纯可点击**：保留按下态、波纹与短振动反馈，移除吞噬仿真、经验/吞噬数增加、`+N 经验` 飘字及向详情页传递进度的逻辑；详情页开局恒为第 1 阶蝌蚪、已吞 0、经验 0/40。

### 13.1 改动与文件清单

| 文件 | 变更说明 |
|---|---|
| `douyin/scenes/feed.js` | 移除 `lastGain`、点击时调用 `feedSingleTapChomp` 与渲染期 `+N 经验` 飘字；保留朱红按钮位置/热区/样式及按下/波纹/振动反馈；更新文件头注释 |
| `douyin/dy-session.js` | `feedSingleTapChomp` 改为无副作用空壳（恒返回 `0`）；移除 `enterDetailGameplay()` 的 `carryStage/carryXp/carryEaten/carryTotalXp` 进度继承逻辑与未使用导入 `getStageConfig`；更新注释 |
| `douyin/tests/buttons.test.mjs` | 新增断言：Feed 点击不调用 `feedSingleTapChomp`、不改变 `stage/xp/eatenCount/totalXp`、保留振动反馈；源码不含 `lastGain`、飘字 `经验` 与 `carryEaten/carryStage` |
| `docs/dy-shots/tools/playwright-shots.mjs` | 在点击前记录 `feedBeforeTap` 状态，点击后立即拍摄 `feed-tap` 截图以核验无飘字与状态零变化 |
| `docs/dy-shots/feedtap-{390,360}-{feed,feed-tap,detail-cover,detail-playing}.png`、`docs/dy-shots/feedtap-{390,360}-report.json` | 390×844 与 360×740 双尺寸模拟器实测截图与报告 |

### 13.2 验收结果（2026-12-19）

- `cd douyin && env -u NODE_CHANNEL_FD -u NODE_CHANNEL_SERIALIZATION_MODE node --test`：**16/16 通过**（0 失败、0 跳过）。
- `douyin-interact-bridge-cli check /tmp/dy-feedtap-stage --json`：`ok: true`、`errors: []`、`files: 63`、`bytes: 6,140,740`（APFS 暂存目录规避 ExFAT `._*`）。
- `douyin-interact-bridge-cli pack /tmp/dy-feedtap-stage --out /tmp/bigfish-douyin-feedtap.zip --json`：`ok: true`、`files: 47`、ZIP **5,946,805 B（≈ 5.67 MiB）**、SHA-256 `1b7ed26b40e217ea00d62d6f5c8d7c2e4fc5703880fcfcddb7bf4fb9721190f9`。
- 模拟器实测（390×844 & 360×740，`errors: []`）：
  - 点击前：`{"mode":"title","stage":1,"xp":0,"lives":3,"eaten":0,"muted":false,"scene":"feed","phase":"idle","delayTimer":0}`
  - 点击后：`{"mode":"title","stage":1,"xp":0,"lives":3,"eaten":0,"muted":false,"scene":"feed","phase":"idle","delayTimer":0}`（状态完全不变，`feedtap-{390,360}-feed-tap.png` 均无 `+N 经验` 飘字）
  - 进详情封面：`{"mode":"title","stage":1,"xp":0,"lives":3,"eaten":0,"muted":false,"scene":"detail","phase":"idle","delayTimer":0}`
  - 点「开始游戏」开局：`{"mode":"playing","stage":1,"xp":0,"lives":3,"eaten":0,"muted":false,"scene":"detail","phase":"idle","delayTimer":0}`（画面 HUD 显示第 1 阶蝌蚪 · 3 红心 · 吞 0 · 0 / 40）

---

## 14. 2026-12-19 Feed 按钮文案改为「点击“进入详情”吞噬试玩」（`lane/feed-cta`）

以基线 `0f028ff`（回退标签 `rollback-before-feedcta`）为起点，按用户要求仅修改 Feed 主按钮文案为 **`点击“进入详情”吞噬试玩`**（中文弯引号 `“`/`”` 原样保留，其余 Feed 文案/视觉/纯可点击无副作用逻辑不变）。

### 14.1 改动与原因说明

| 文件 | 变更说明 |
|---|---|
| `douyin/scenes/feed.js` | `FEED_CTA` 改为 `'点击“进入详情”吞噬试玩'`；仅在安全区内略微加宽按钮（500 → 最多 **580** 设计单位，仍严格在 `app.box` 内、不压右侧互动栏），使 12 字全角文案在 390×844 与 360×740 都清晰舒展；波纹宽同步为 `tapBtn.w`；更新注释 |
| `douyin/dy-buttons.js` | `drawButton` 内边距由 `132` 调整为 `148`（避开两侧金菱卷草），并用 `ctx.measureText` 将「鱼形图标 + 间距 + 文案」整体精确居中 |
| `douyin/fonts/NotoSansSC-Subset.otf` | 原 286 字子集缺失中文弯引号 `“`（U+201C）与 `”`（U+201D）；补入后共 **288 字**（111,236 B → **112,472 B / 109 KB**），确保真机不方框（实测全角字宽均为 1.000 em，总宽 12.000 em） |
| `douyin/dy-cover.js` | 更新顶部注释中的旧按钮文案 |
| `douyin/tests/buttons.test.mjs` | 新增 `FEED_CTA === '点击“进入详情”吞噬试玩'`、无旧文案残留以及按实测 1.0 em 字宽落在两侧金菱卷草内的断言；保留全部既有断言与阈值 |
| `docs/DY-PORT.md` | 更新当前说明中的按钮文案并新增本节记录 |
| `docs/dy-shots/feedcta-{390,360}-{feed,feed-tap,detail-cover,detail-playing}.png`、`docs/dy-shots/feedcta-{390,360}-report.json` | 390×844 与 360×740 双尺寸模拟器实测截图与报告 |

### 14.2 实测按钮尺寸与字号

- **390×844**（`dpc = 2.050`）：按钮 `580 × 181` 设计单位（`282.9 × 88.3` CSS px，视觉胶囊高 `94`），字号 **`32.4` 设计单位（`15.8` CSS px）**，两侧距安全区边界充足、不压右侧互动栏。
- **360×740**（`dpc = 2.374`）：按钮 `580 × 209` 设计单位（`244.3 × 88.0` CSS px，视觉胶囊高 `94`），字号 **`32.4` 设计单位（`13.6` CSS px）**，两侧距金菱卷草约 `9.5` 设计单位留白。

### 14.3 验收结果（2026-12-19）

- `cd douyin && env -u NODE_CHANNEL_FD -u NODE_CHANNEL_SERIALIZATION_MODE node --test`：**16/16 通过**（0 失败、0 跳过）。
- `douyin-interact-bridge-cli check /tmp/dy-feedcta-stage --json`：`ok: true`、`errors: []`、`files: 63`、`bytes: 6,142,644`、`zip_bytes: 5,947,903`。
- `douyin-interact-bridge-cli pack /tmp/dy-feedcta-stage --out /tmp/bigfish-douyin-cta.zip --json`：成功，ZIP **5,947,902 B（5.67 MiB）**，SHA-256 `e8a6ccb0784dc6f2b133c55be62740b2ad3a3588e4406be6452ca82e84787ea2`。
- 模拟器实测（390×844 & 360×740，`errors: []`）：看图确认「点击“进入详情”吞噬试玩」完整清晰、中文双引号无方框、无裁切/重叠，点击后无飘字且 `stage: 1, xp: 0, eaten: 0` 不变。

---

## 15. 2026-12-19 游戏内 HUD + 进化提示条视觉精修（只优化样式，不挪布局，`lane/hud-style`）

以基线 `220cce3`（回退标签 `rollback-before-hudstyle`）为起点，仅精修抖音版游戏内 HUD（`douyin/dy-hud.js`）与进化提示条（`douyin/dy-renderer.js`）的「墨玉 + 金线」视觉样式，**严格保持 `computeDetailLayout()` 及提示条全部坐标/尺寸/出现时机/文案不变**。

### 15.1 布局未变核对（与基线 `220cce3` 实测完全一致）

| 宿主 | `hudRect`（设计单位） | `hudRectCss`（CSS px） | `muteBtn` 热区（CSS px） | `muteIcon`（cx, cy, r） | 进度条 `(y, h, w, xpW)` | 进化提示条 `(pillW, pillH, centerY)` |
|---|---|---|---|---|---|---|
| 390×844 | `(55.02, 199.62, 584.08, 122)` | `(75, 162, 316, 66.01)` | `(302.81, 162, 88.19, 88.19)` | `(593.10, 241.10, 26)` | `(286.56, 14, 417.08, 113)` | `(320, 58, 221.42)` |
| 360×740 | `(43.78, 227.68, 602.92, 140)` | `(75, 162, 286, 66.41)` | `(272.77, 162, 88.23, 88.23)` | `(598.70, 275.28, 28)` | `(328.48, 14, 418.92, 130)` | `(320, 58, 221.15)` |

> 说明：截图右下角小喇叭按钮经 DOM 核实为 CLI 模拟器外壳组件（`button._speaker_fartu_128[aria-label="静音"]`，`relX=348/318, relY=772, 28×28`），位于游戏 `iframe` 之外，不属于 `douyin/` 游戏源码；本轮未作任何改动。

### 15.2 样式改动点

- **HUD 顶部卡片**：2× 超采样离屏烘焙深墨青玉石渐变底 + 左上丝光斜掠 + 确定性细矿物噪点 + 内阴影雕刻感 + 顶底微弱高光/压暗 + 行间极淡渐隐金线 + 双层细金线（外描边渐变金 + 内收子口 hairline）+ 顶边正中小金菱钉 + 分层柔化投影（零每帧 `shadowBlur`、零 `ctx.clip()`）。
- **文案层级与等宽数字**：「第 N 阶」改鎏金小标；阶段名用明亮象牙白 + 锐利暗色微投影与轻光学描边（适配单一字重 `NotoSansSC-Subset.otf`）；「吞 N」标签淡金与数值亮白区分；`00:00` 与 `xp / xpToNext` 采用等宽数字右对齐绘制，避免跳动。
- **生命心形图标**：3× 超采样离屏烘焙立体朱红→深红宝石径向渐变心形（暗金描边、弧面高光+小圆点、轻微接地投影）；失去的命改为清晰凹陷空心槽。生命胶囊底槽同步改为内凹暗玉 + 细金/玫瑰描边。
- **经验进度条**：深凹墨玉金边槽底；填充按实际进度百分比与完整轨道宽度烘焙无缝玉青→鎏金圆头渐变（修复旧版三段式低进度橙色右帽接缝问题），叠加圆柱体明暗、顶部高光丝带与端头柔光珠点。
- **HUD 右上喇叭按钮**：2× 超采样离屏烘焙墨玉凸面圆底（静音转为深绛玉）+ 双层金属金线边（静音为玫瑰金边）+ 上缘月牙高光 + 投影与按压缩放；重绘更清晰的喇叭轮廓与声波/叉号。
- **进化提示条**：保持 `pillW/pillH/centerY` 与淡入淡出时机不变，扩展离屏透明留白容纳多层柔化投影；深墨青玉石底提升不透明度（`0.91–0.95`）+ 顶部阶色微光晕 + 细噪点 + 双层边框（金/阶色融合外边 + 子口细金线）+ 四隅精致金线角饰 + 顶底中心小金菱钉 + 标题与副题间渐隐金线；主标题采用阶色提亮渐变 + 锐利暗投影 + 极细光学描边，副题高对比象牙白。

### 15.3 验收结果（2026-12-19）

- `cd douyin && env -u NODE_CHANNEL_FD -u NODE_CHANNEL_SERIALIZATION_MODE node --test`：**19/19 通过**（新增 `douyin/tests/hud-style.test.mjs` 3 条布局坐标不变、无 `shadowBlur/clip`、提示条中心与尺寸不变断言）。
- `douyin-interact-bridge-cli check /tmp/dy-hudstyle-stage --json`：`ok: true`、`errors: []`、`files: 63`、`bytes: 6,173,002`（12 条非阻断提示，其中新增 `canvas2d.review-gradient-fill-opacity` 为静态文件级提示，已对阴影/光晕与渐变填充做 `save/restore` 隔离，待真机复核）。
- `douyin-interact-bridge-cli pack /tmp/dy-hudstyle-stage --out /tmp/bigfish-douyin-hudstyle.zip --json`：`ok: true`，ZIP **5,954,017 B（≈ 5.68 MiB）**，SHA-256 `a6e8a38f9c7848b8e46a592c8e82f6fd525cc5346648af1a297f3f92b2c1924a`。
- 模拟器实测截图（390×844 & 360×740，`errors: []`）：`docs/dy-shots/hudstyle-{390,360}-{stage1,stage1-crop,stage1-lostlife-muted-crop,stage2-toast,stage2-toast-crop}.png` 与 `docs/dy-shots/hudstyle-{390,360}-report.json`。

---

## 16. 2026-12-19 Feed 页面整体居中与底部原生「进入详情」避让（`lane/feed-center`）

以基线 `b4d0e06`（回退标签 `rollback-before-feedcenter`）为起点，修复真机截图（`/tmp/feed-left-shift.jpg`，581×1280）反馈的两处 Feed 布局问题：
1. **整体左偏**：`douyin/main.js` 的全局 `layoutBox()` 扣除了右侧互动栏 `avoidArea` 后得到非对称矩形，`computeCoverLayout(box)` 用 `(box.left + box.right) / 2` 居中，导致标题、副题、神龙主视觉、八阶链、朱红 CTA 与底部提示整组相对整屏中心左偏（真机实测约 `-33 ~ -39 px`，模拟器 390×844 约 `-20.8 CSS px`）。
2. **底部原生「进入详情」胶囊压住朱红 CTA**：真机 Android 宿主中，画布底部止于黑栏上方（`y ≈ 1166/1280`），`safeArea.bottom` 贴近作者声明上方（`y ≈ 1110/1280`），而半透明原生「进入详情」胶囊浮在 `y ≈ 1022..1084/1280`（`safeArea.bottom` 上方约 `17–59 CSS px`），未被计入 `avoidAreas`，导致原版贴底排布使 CTA 下沿与胶囊重叠约 `20 px`（≈`14–16 CSS px`）。

### 16.1 改动与文件清单

| 文件 | 变更说明 |
|---|---|
| `douyin/scenes/feed.js` | 新增导出 `FEED_DESIGN_W = 720`、`FEED_DESIGN_H = 1560`、`FEED_BOTTOM_MAX_RATIO = 0.8`（底部预留 20%，`designY ≤ 1248`）、对称兜底框 `FEED_FALLBACK_BOX = { left: 108, top: 196, right: 612, bottom: 1248 }` 及纯函数 `computeFeedBox(snapshot, designRectFn, screenW, screenH)`（扣除右/左/上/下 `avoidAreas` 与 `bottomCap` 后以整屏中心 `screenW / 2` 对称缩进）；`createScene()` 读取 `app.feedBox ?? app.box`；按钮宽限由 `safeW - 24` 微调为 `safeW - 12`（仍在对称安全区内、不压右侧互动栏）。**文案、朱红釉造型、88×88 热区及纯可点击无副作用逻辑均未变** |
| `douyin/main.js` | **不改全局 `layoutBox()` 与 `FALLBACK`**（确保详情页与游戏内 HUD 零影响）；新增并维护独立的 `feedBox`（在 `relayout()` 同步更新），经 `app.feedBox` 仅提供给 Feed 场景 |
| `douyin/tests/buttons.test.mjs` | 保留全部既有断言与阈值（含 `FALLBACK` 7 尺寸 × DPR 1/2）；新增右栏 `avoidArea`（模拟器 390/360/412、真机 excl-bar/incl-bar 390/412、底部胶囊在 `avoidAreas` 内）与空快照兜底测试，断言 `cx` 及 `titleRect/subRect/dragonRect/chainRect/startBtn/tapBtn/hintRect` 中心误差 `≤ 2 CSS px`、不压右栏、不压原生底部胶囊、提示高于作者声明区、热区 `≥88×88`，并断言 `main.js`/`detail.js` 隔离 |
| `docs/dy-shots/tools/playwright-shots.mjs` | 采样时读取 `app.feedBox ?? app.box`，在报告 JSON 中输出 `feedMetrics`（各元素 CSS 坐标、中心 `cx` 及平台「进入详情」按钮位置） |
| `docs/dy-shots/feedcenter-{390,360}-{feed,feed-tap,detail-cover,detail-playing}.png`、`docs/dy-shots/feedcenter-{390,360}-report.json` | 390×844 与 360×740 双尺寸模拟器实测截图与报告 |

### 16.2 居中坐标与底部预留实测

**模拟器实测（CSS px）**

| 宿主 | 整屏中心 `W/2` | `title/sub/dragon/chain/tapHit/tapVis/hint` 中心 `cx` | `feedBox`（设计单位） | `tapHit` 纵向范围 | `tapVis` 纵向范围 | `hint` 纵向范围 | 平台「进入详情」纵向范围 |
|---|---:|---:|---|---|---|---|---|
| 390×844 | `195.00` | 全部 **`195.00`**（偏差 `0.00`） | `[85.31, 237.79, 634.69, 1248.00]` | `498.55..586.85`（高 `88.30`） | `519.77..565.63` | `588.80..605.87` | `620.00..658.00`（距 hint `14.1`） |
| 360×740 | `180.00` | 全部 **`180.00`**（偏差 `0.00`） | `[77.44, 275.43, 642.56, 1225.21]` | `406.50..494.52`（高 `88.02`） | `430.72..470.31` | `496.21..513.48` | `516.00..554.00`（距 hint `2.5`） |

**真机比例折算核验（基于 `/tmp/feed-left-shift.jpg`，581×1280，单位 CSS px）**

| 假设场景 | `screenCx` / 全部元素 `cx` | 右边界 vs `avoid.left` | `tapVis` / `tapHit` / `hint` 底边 | 原生胶囊顶边 / 作者声明顶边 | 间隙（hint / tapHit / tapVis → 胶囊） |
|---|---:|---|---|---|---|
| 390×783（黑栏外画布） | `195.00` / **`195.00`** | `332` / `332` | `583.74` / `604.32` / `623.39` | `686` / `756` | `62.6` / `81.7` / `102.3` |
| 390×859（全高画布） | `195.00` / **`195.00`** | `332` / `332` | `640.48` / `659.17` / `679.75` | `686` / `756` | `6.3` / `26.8` / `45.5` |
| 412×827（黑栏外画布） | `206.00` / **`206.00`** | `350` / `350` | `619.19` / `638.27` / `658.42` | `725` / `799` | `66.6` / `86.7` / `105.8` |

> 说明：模拟器和抖音真机的能力尚未完全对齐，预览结果仅供参考，实际效果以真机为准（真机 Android/iOS 的实际 `safeArea` / `avoidAreas` 与原生「进入详情」按钮高度仍需用户在真机复看）。

### 16.3 验收结果（2026-12-19）

- `cd douyin && env -u NODE_CHANNEL_FD -u NODE_CHANNEL_SERIALIZATION_MODE node --test`：**20/20 通过**（0 失败、0 跳过；含新增 Feed 居中/底部避让断言及 `hud-style.test.mjs` 的 `computeDetailLayout` 零位移回归）。
- `douyin-interact-bridge-cli check /tmp/dy-feedcenter-stage --json`（APFS 暂存目录）：`ok: true`、`errors: []`、`container: passed`、`files: 63`、`bytes: 6,176,237`（13 条既有非阻断提示，未新增本轮改动文件告警）。
- `douyin-interact-bridge-cli pack /tmp/dy-feedcenter-stage --out /tmp/bigfish-douyin-feedcenter.zip --json`：`ok: true`、`files: 47`、ZIP **5,954,541 B（≈ 5.68 MiB）**、SHA-256 `fb4b00667ebd96c9899afe86ba1babc42732eca07230117c0f66007c34808de9`。
- 模拟器实测（390×844 & 360×740，`errors: []`）：看图确认 Feed 标题、副题、神龙主视觉、八阶链、朱红 CTA、底部提示均以整屏中心对称居中，右侧不压互动栏图标，底部与「进入详情」间距清晰，点击无飘字且 `stage: 1, xp: 0, eaten: 0`；详情首屏封面与局内 HUD 无回归。





