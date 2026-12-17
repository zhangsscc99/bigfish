# 大鱼吞噬进化 · 扶摇出海

![八阶同尺度正俯视图](../assets/renders/top-contact-sheet.png)

[俯视八格放大细览](../assets/renders/top-detail-sheet.png) · [侧视同尺度总览](../assets/renders/contact-sheet.png) · [侧视细览（保留旧版）](../assets/renders/detail-sheet.png) · [鲲的斜侧图](../assets/renders/hero-3q.png) · [Blender 场景](../assets/blender/bigfish-assets.blend)

[鲲、鹏、神龙体长对照](../assets/renders/top-scale-compare.png) · [八阶同步动图](../assets/renders/anim/anim-preview.gif) · [循环规格与验收](ANIM.md)

**蝌蚪 → 青蛙 → 金鱼 → 鲨鱼 → 鲸鱼 → 鲲 → 鹏 → 神龙**。神龙是最终形态。第八阶的网格保存在场景的 `08 神龙 · shenlong` 集合。前七阶的俯视、侧视、动画帧、GIF 和帧表均保留 `6913150` 的原文件。

## 神龙造型与参考

按用户要求，**只建龙本体，单个拎出做正俯视**。沿用[图一](reference/shenlong/ref1-colors.jpg)的配色和盘绕姿势，图二的雕塑姿势已作废。龙首从左上回探，张口朝右下。脊线沿左侧下行，绕过下弯，顺右侧上收，尾梢与鹿角之间留有开口。环心和外部均透明。集合中无日轮、无祥云、无山峦，也没有为侧视或俯视单独隐藏的背景网格。

[神龙俯视原图](../assets/renders/top-08-shenlong.png) · [侧视](../assets/renders/stage-08-shenlong.png) · [盘游预览](../assets/renders/anim/shenlong-swim-preview.gif) · [建模与动作脚本](../scripts/blender/shenlong.py)

- **鳞身与腹带**　沿脊线按弧长铺 262 行错列菱鳞，每圈预留 26 个位置。炭灰鳞面用 `#13121B`、`#25242A`、`#39363A`，鳞底用 `#100F16`。131 节腹甲始终沿内弧排列，抬高甲缘盖住邻鳞，暖金 `#EBAF66` 过渡到象牙白 `#FFF2C8`、`#FFFAE3`。
- **脊鬃与尾梢**　沿外弧分三层铺设火焰状长鬃，从深绯 `#490919`、`#99101C` 到朱红 `#DA1714`、`#FF4824`。脊鬃随尾椎一同变细，末段分三处生出长短错落的尾丝。
- **龙首、角与须**　面颊从 `#EBC182` 渐变到 `#FFF0C8`、`#FFF9E7`。分叉鹿角由金色 `#D89B50` 过渡到象牙白。眉下金眼为 `#FF8707` 和 `#FFDA22`，张口露出两列白牙。两根长须和一根短须采用 `#FFD186`、`#FFFADB`、`#FFDC88`、`#FFF8D8`。
- **四肢与爪**　近侧两肢从鳞背绕过腹带，远侧两肢从腹带下探出。肩髋埋入躯干，经肘弯收细到腕，每足四趾。钩爪从 `#97602F`、`#E9B760` 渐亮至 `#FFF2C5`、`#FFFFEB`。

## 俯视体长、模型与颜色

俯视单图和 288 张动画帧均为 **2048 × 2048、8 位透明 RGBA PNG**。正交相机从 +Z 看向 −Z，前七阶头朝 +X，神龙从左上向右下俯探。视野宽 20.48 单位，**100 px / 世界单位**。锚点固定在 **(1024, 1024)**。显示时八种画布共用同一缩放比例。若裁掉透明区，保留相对于原锚点的偏移。

| 阶序与俯视图 | 侧视与 slug | 体长倍率 | 几何投影 px | 实测 px | 最小边距 px | 网格件数 / 面数 | 顶点色选样 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| [01 蝌蚪](../assets/renders/top-01-tadpole.png) | [tadpole](../assets/renders/stage-01-tadpole.png) | 1.00× | 100.00 | 100 | 973 | 29 / 14,106 | `#17294F` `#208BD6` `#57FADB` |
| [02 青蛙](../assets/renders/top-02-frog.png) | [frog](../assets/renders/stage-02-frog.png) | 1.41× | 141.42 | 142 | 952 | 30 / 26,030 | `#088958` `#27B666` `#98E53B` |
| [03 金鱼](../assets/renders/top-03-goldfish.png) | [goldfish](../assets/renders/stage-03-goldfish.png) | 2.00× | 200.00 | 199 | 923 | 42 / 26,748 | `#F33C17` `#FFB52D` `#FFF3C5` |
| [04 鲨鱼](../assets/renders/top-04-shark.png) | [shark](../assets/renders/stage-04-shark.png) | 4.00× | 400.00 | 399 | 823 | 49 / 83,146 | `#274660` `#86AEC5` `#F1FDFF` |
| [05 鲸鱼](../assets/renders/top-05-whale.png) | [whale](../assets/renders/stage-05-whale.png) | 5.66× | 565.69 | 566 | 740 | 70 / 34,156 | `#254B9F` `#3785D1` `#92EFF9` |
| [06 鲲](../assets/renders/top-06-kun.png) | [kun](../assets/renders/stage-06-kun.png) | 11.31× | 1131.37 | 1132 | 457 | 146 / 82,256 | `#22338A` `#21E6EF` `#FFB52D` |
| [07 鹏](../assets/renders/top-07-peng.png) | [peng](../assets/renders/stage-07-peng.png) | 14.70× | 1470.00 | 1470 | 81 | 150 / 121,404 | `#AE2540` `#FF9820` `#FFDA38` |
| [08 神龙](../assets/renders/top-08-shenlong.png) | [shenlong](../assets/renders/stage-08-shenlong.png) | 19.11× | 1911.00 | 1911 | 68 | 47 / 445,064 | `#25242A` `#FFF2C8` `#DA1714` |

[体长表](../scripts/blender/stages.py)按静态网格的水平跨度计长，包含尾、须、爪与羽尖。鲲为 8√2，鹏为其 1.3 倍向下取至两位小数，神龙为 **14.70 × 1.3 = 19.11**。[测量脚本](../scripts/blender/sprites.py)取 Alpha ≥ 128 的最左到最右列，含两端。抗锯齿造成约 1 px 舍入差。静帧实测 **1470 ÷ 1132 = 1.29859**，**1911 ÷ 1470 = 1.30000**。边距按 Alpha > 0 计算。神龙俯视静帧的左、上、右、下透明边距依次为 68、95、68、94 px。盘龙体长取水平外廓跨度，脊线的展开长度不参与倍率计算。

面数按 Blender 多边形计，包含端盖。每阶集合内的同名空物体控制整体位置和比例。重新打开场景核对后，前七阶网格的顶点坐标、顶点色和世界变换与 `6913150` 一致。在材质预览中查看 `Pigment` 顶点色。重复鳞片、指节等按类型合并为网格，在编辑模式下可用 L 选中独立连通块。场景保存静态造型，逐帧动作由脚本从静态坐标计算。

## 图鉴与其他视角

- 俯视主图 5960 × 2820，将八张正交单图按原尺寸排入同一张图。标尺长 400 px。俯视细览 3960 × 1995，相邻两阶共用一个倍率，跨组请用主图量尺。
- 侧视 `stage-*.png` 沿用独立取景的 1024 × 1024 透明图。侧视总览 5700 × 2200，由 Blender 同尺度渲染，侧视细览 3580 × 1625 按原文件保留，内含已作废的旧神龙，当前造型以侧视单图和总览为准。鲲的斜侧图 1800 × 1300。
- [三阶体长对照](../assets/renders/top-scale-compare.png) 为 2820 × 2490，上下两排采用 50% 等比缩放，标注原图像素。下排取同步第 28 帧，摆尾、盘绕引起的水平投影变化见 [动画表](ANIM.md)。

## 鲨鱼的俯视轮廓

[第 04 阶俯视](../assets/renders/top-04-shark.png) · [侧面](../assets/renders/stage-04-shark.png) · [游动循环](../assets/renders/anim/shark-swim-preview.gif)

| 俯拍参考 | 画面里看到了什么 | 模型怎么处理 |
| --- | --- | --- |
| [Surfer 海面俯拍](https://www.surfer.com/news/great-white-shark-surfer-newport-beach) | 吻向前收尖，头后两片胸鳍的前缘向后弯，背部中央有一块较深的背鳍投影。 | 重画尖吻和胸鳍曲线，背鳍略向一侧倾，让三角形鳍面在正交俯视下保持可见。 |
| [Los Angeles Times 加州航拍](https://www.latimes.com/california/story/2026-04-13/socal-sees-great-white-shark-surge-scientists-say-thats-good-thing) | 灰蓝背部在胸鳍附近最宽，腹侧露出细亮边，尾柄明显变窄。 | 躯干最大半宽从 1.62 收到 0.99，白腹沿两侧露出窄边。小眼位于吻的两侧，五道鳃裂从眼后排到胸鳍根部。 |
| [DMAX 浅水俯拍](https://www.dmax.com.tr/blog/buyuk-beyaz-kopekbaliklari-hakkinda-bilinmeyenler) | 后半身弯曲，尾柄与竖尾在俯视图上呈细长弧线，头前看不到牙圈。 | 去掉粗眉和外露牙圈。牙齿留在腹侧嘴线内。竖尾上叶略长，适当倾斜，保留缩略图里可见的小月牙。 |

照片只用于观察轮廓。所有鳍面、牙齿和色带由 Blender 网格与顶点色生成。背鳍与尾鳍的倾角是为了让手机上也能看见轮廓而做的造型取舍。

## 重建

在仓库根目录运行。验证环境为 macOS、Blender 4.5.3 LTS、Cycles、Blender 自带 NumPy、Pillow 11.3.0，以及系统字体 Songti SC、Hiragino Sans GB、Avenir Next。排版默认使用 `/usr/bin/python3`，可用 `FISH_PYTHON` 指定已安装 Pillow 的解释器。模型无外部贴图依赖。神龙俯视静帧采用 20 样本、Cycles 种子 17，在偶数画布上固定奇数宽轮廓的半像素覆盖。

[建模入口](../scripts/blender/build.py)写入侧视单图与图鉴、斜侧图、场景和全部俯视图。命令会覆盖同名文件。若需保留原 PNG 字节，请在独立目录重建并选择性取回新产物，Blender 直接输出的 PNG 可能含时间等元数据。

```sh
B=/Applications/Blender.app/Contents/MacOS/Blender
"$B" --background --python-exit-code 1 --python scripts/blender/build.py
FISH_METAL=1 "$B" --background -t 6 --python-exit-code 1 --python scripts/blender/swim.py
```

仅从已保存场景重新输出俯视图时使用以下命令。相机以各阶的 `top_origin` 还原单图取景，场景文件保持原样。第二条命令要求八套动画齐全。

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background assets/blender/bigfish-assets.blend --python-exit-code 1 --python scripts/blender/top.py
/usr/bin/python3 scripts/blender/swim_sheet.py --overview
```
