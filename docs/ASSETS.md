# 大鱼吞噬进化 · 扶摇出海

![八阶同尺度正俯视图](../assets/renders/top-contact-sheet.png)

[俯视八格放大细览](../assets/renders/top-detail-sheet.png) · [侧视同尺度总览](../assets/renders/contact-sheet.png) · [侧视细览](../assets/renders/detail-sheet.png) · [鲲的斜侧图](../assets/renders/hero-3q.png) · [Blender 场景](../assets/blender/bigfish-assets.blend)

[鲲鹏静帧与动画对照](../assets/renders/top-scale-compare.png) · [八阶同步动图](../assets/renders/anim/anim-preview.gif) · [动画规格、逐阶预览与重建](ANIM.md)

## 俯视体长与统一画布

**鹏的体长是鲲的 1.30 倍。** 在 [静帧与第 28 帧对照图](../assets/renders/top-scale-compare.png) 的两行中，鲲均为 1132 px，鹏均为 1470 px。实测 1470 ÷ 1132 = 1.29859，和 1.30 的相对偏差为 0.11%。对照图以原图的 50% 排版，标注的是原图读数。

全部八张俯视静帧和 288 张动画帧都是 **2048 × 2048、8 位 RGBA 透明 PNG**。正交相机沿 −Z 俯拍，+X 朝右，视野宽 20.48 个世界单位，即 **100 px / 世界单位**。旧版逐阶适配 1024 方框，鹏还缩至原画面中尺寸的 64.97%，单帧看不出实际体长差。现在相机不再随物种或姿态改变视野。

鹏的静态翼展约 18.854 单位。36 个飞行姿态中，第 07 帧展开最宽，网格跨度约 19.273 单位。按 100 px / 单位并给两侧各留至少 20 px，画布边长至少需要 ⌈19.273 × 100 + 40⌉ = 1968 px。取 2048 px 后，理论单侧余量约 60.4 px。第 07 帧实测含抗锯齿边缘的翼展为 1928 px，上下各余 60 px。所有帧按静态网格中心定位，透明边距的实测值见 [循环验收](ANIM.md)。

| 阶序 | 体长倍率 | 模型投影（px） | 静帧实测（px） | 静帧最小边距（px） |
| --- | ---: | ---: | ---: | ---: |
| 01 蝌蚪 | 1.00× | 100.00 | 100 | 973 |
| 02 青蛙 | 1.41× | 141.42 | 142 | 952 |
| 03 金鱼 | 2.00× | 200.00 | 199 | 923 |
| 04 鲨鱼 | 4.00× | 400.00 | 399 | 823 |
| 05 鲸鱼 | 5.66× | 565.69 | 566 | 740 |
| 06 蛟龙 | 8.00× | 800.00 | 799 | 623 |
| 07 鲲 | 11.31× | 1131.37 | 1132 | 457 |
| 08 鹏 | 14.70× | 1470.00 | 1470 | 81 |

[体长表](../scripts/blender/stages.py)按静止姿态下全部网格的 X 轴跨度定义体长，计入须、趾和尾羽。鹏量尾羽到喙尖，翼展沿 Y 轴。鲲长 8√2，乘 1.3 后向下取两位小数，鹏长 14.70，模型比为 1.29931。模型投影用未舍入的体长乘 100。PNG 用 [Alpha ≥ 128 的最左至最右像素列](../scripts/blender/sprites.py) 计宽，含两端。抗锯齿使读数和几何投影相差约 1 px。检查裁切时用更严格的 Alpha > 0。

**显示时**让全部原图共用同一个画布显示尺寸和中心锚点 (1024, 1024)。原尺寸显示即为每单位 100 px。若要每单位显示 25 px，则所有原图统一缩至 512 × 512。勿重复乘体长倍率或按每张非透明区域分别缩放。裁透明边时需保留原锚点偏移。

## 鲨鱼的俯视轮廓

[第 04 阶俯视](../assets/renders/top-04-shark.png) · [侧面](../assets/renders/stage-04-shark.png) · [游动循环](../assets/renders/anim/shark-swim-preview.gif)

| 俯拍参考 | 画面里看到了什么 | 模型怎么处理 |
| --- | --- | --- |
| [Surfer 海面俯拍](https://www.surfer.com/news/great-white-shark-surfer-newport-beach) | 吻向前收尖，头后两片胸鳍的前缘向后弯，背部中央有一块较深的背鳍投影。 | 重画尖吻和胸鳍曲线，背鳍略向一侧倾，让三角形鳍面在正交俯视下保持可见。 |
| [Los Angeles Times 加州航拍](https://www.latimes.com/california/story/2026-04-13/socal-sees-great-white-shark-surge-scientists-say-thats-good-thing) | 灰蓝背部在胸鳍附近最宽，腹侧露出细亮边，尾柄明显变窄。 | 躯干最大半宽从 1.62 收到 0.99，白腹沿两侧露出窄边。小眼位于吻的两侧，五道鳃裂从眼后排到胸鳍根部。 |
| [DMAX 浅水俯拍](https://www.dmax.com.tr/blog/buyuk-beyaz-kopekbaliklari-hakkinda-bilinmeyenler) | 后半身弯曲，尾柄与竖尾在俯视图上呈细长弧线，头前看不到牙圈。 | 去掉粗眉和外露牙圈。牙齿留在腹侧嘴线内。竖尾上叶略长，适当倾斜，保留缩略图里可见的小月牙。 |

照片只用于观察轮廓。所有鳍面、牙齿和色带由 Blender 网格与顶点色生成。背鳍与尾鳍的倾角是为了让手机上也能看见轮廓而做的造型取舍。

## 图鉴与其他视角

- [俯视主图](../assets/renders/top-contact-sheet.png) 为 4560 × 3540，和原始俯视帧同为每单位 100 px。右上角标尺全长 400 px，即一条鲨鱼。该图重新生成后与上版相同。
- [俯视细览](../assets/renders/top-detail-sheet.png) 为 3960 × 1995，只为放大检查细节。01/02、03/04、05/06、07/08 四组各自共用一个倍率，跨组量尺请用主图。鲲与鹏同组。
- 侧视交付沿用上版。八张 `stage-*.png` 为 1024 × 1024 独立取景，侧视总览为 4300 × 2200、每单位 100 px，侧视细览为 3580 × 1625。鲲另有 1800 × 1300 的透明斜侧图。可编辑场景、造型、材质与动作均未改动。

## 逐阶改动

旧版 [d60b25b](https://github.com/zhangsscc99/bigfish/tree/rollback-topview-v1) 以侧面造型为主。俯视版将眼眶和高光一起向上转，让眼睛从头顶和侧面都能看见。尾鳍、四肢和羽毛改用沿水平曲线展开的截面，宽度、厚度与高度可分别调整。两套相机使用同一组网格。

| 阶序与单图 | 体长 | 原俯视问题 | 新造型 | 网格件数 / 面数 |
| --- | ---: | --- | --- | ---: |
| 01 蝌蚪 [俯视](../assets/renders/top-01-tadpole.png) · [侧视](../assets/renders/stage-01-tadpole.png) | 1.00 × | 尾膜只剩细线 | 加宽湖蓝弯尾，深色尾芯顺弧线转折，圆头两侧加薄荷色斑点。 | 29 / 14,106 |
| 02 青蛙 [俯视](../assets/renders/top-02-frog.png) · [侧视](../assets/renders/stage-02-frog.png) | 1.41 × | 前肢藏在头下，后趾重叠 | 左右髋部对齐，四肢向外折，分开十二枚黄趾，背部加深绿斑。 | 30 / 26,030 |
| 03 金鱼 [俯视](../assets/renders/top-03-goldfish.png) · [侧视](../assets/renders/stage-03-goldfish.png) | 2.00 × | 八瓣扇尾叠成窄条 | 尾瓣向两边由内到外错开，金色胸鳍外展，朱红背上点缀奶白鳞斑。 | 42 / 26,748 |
| 04 鲨鱼 [俯视](../assets/renders/top-04-shark.png) · [侧视](../assets/renders/stage-04-shark.png) | 4.00 × | 头和尾鳍过宽，牙圈抢眼 | 收尖吻部，拉开三角背鳍与后掠胸鳍，做窄尾柄和竖向月牙尾。 | 49 / 83,146 |
| 05 鲸鱼 [俯视](../assets/renders/top-05-whale.png) · [侧视](../assets/renders/stage-05-whale.png) | 5.66 × | 胸鳍贴身，眼睛被宽额遮挡 | 拉开圆弧胸鳍与鲸尾，抬高眼位，用冰蓝斑点勾勒钴蓝背部。 | 70 / 34,156 |
| 06 蛟龙 [俯视](../assets/renders/top-06-jiaolong.png) · [侧视](../assets/renders/stage-06-jiaolong.png) | 8.00 × | 固定姿态无法连续游动 | S 形脊柱带动鳞片、鬃毛、四爪和五瓣尾扇。 | 93 / 95,246 |
| 07 鲲 [俯视](../assets/renders/top-07-kun.png) · [侧视](../assets/renders/stage-07-kun.png) | 11.31 × | 双叶尾重合，翼鳍压在一起 | 展开金边双叶尾与分层翼鳍，青色流线和金色星纹沿背部曲面排列。 | 146 / 82,256 |
| 08 鹏 [俯视](../assets/renders/top-08-peng.png) · [侧视](../assets/renders/stage-08-peng.png) | 14.70 × | 覆羽拥挤，冠羽轮廓被遮 | 赤金双翼、五支冠羽、金色羽轴和首尾呼应的青碧眼斑。 | 150 / 121,404 |

件数按合并重复斑点等细节后的网格对象计算，面数为含端盖的 Blender 多边形数。每阶一个集合，可移动同名空物体来调整整组。材质预览或渲染模式可查看 `Pigment` 顶点颜色。编辑模式下可用 L 选择单个相连部件。场景保存八阶静态造型。动画由脚本按相位生成网格并逐帧渲染，无需骨骼。

## 重建

在仓库根目录运行。验证环境为 macOS、Blender 4.5.3 LTS、Cycles、Pillow 11.3.0 和系统字体 Songti SC、Hiragino Sans GB、Avenir Next。排版默认使用 `/usr/bin/python3`，也可用环境变量 `FISH_PYTHON` 指定已安装 Pillow 的解释器。无外部贴图依赖。

### 从零重建场景、静帧和全部动画

[总览合成脚本](../scripts/blender/plates.py)用同一正交相机渲染两次。左侧七阶取自还原上版光照条件的参考帧，右侧取自新体长的鹏，避免整图降噪改变其他七阶的像素。参考帧只在临时目录生成，场景保存的是 14.70× 的鹏。

[建模脚本](../scripts/blender/build.py)会覆盖同名场景和渲染图，手工修改前请另存副本。脚本生成八阶模型、侧视图及斜侧图，调用 [侧视排版脚本](../scripts/blender/sheets.py)，保存侧视场景，再自动完成俯视渲染和排版。[动画脚本](../scripts/blender/swim.py)独立建模并输出 288 张透明帧、八套 GIF 和帧联系表、单行总览、同步动图与鲲鹏对照图。只需静帧时省略第二条命令。

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python scripts/blender/build.py
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python scripts/blender/swim.py
```

### 只重渲俯视图

[俯视脚本](../scripts/blender/top.py)从已有场景读取八个集合，校验体长后，在内存中调整相机、光照和位置。建模时在各阶空物体上保存单图渲染坐标 `top_origin`，避免总览重新排位导致单图像素出现舍入差异。此命令仅写入八张俯视单图、俯视总览及俯视细览，不覆盖场景或侧视图。有完整动画帧时再运行排版命令，刷新包含关键帧的对照图和动画总览。

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background assets/blender/bigfish-assets.blend --python-exit-code 1 --python scripts/blender/top.py
/usr/bin/python3 scripts/blender/swim_sheet.py --overview
```
