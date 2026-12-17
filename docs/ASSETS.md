# 大鱼吞噬进化 · 扶摇出海

![九阶同尺度正俯视图](../assets/renders/top-contact-sheet.png)

[俯视九宫格放大细览](../assets/renders/top-detail-sheet.png) · [侧视同尺度总览](../assets/renders/contact-sheet.png) · [侧视细览](../assets/renders/detail-sheet.png) · [鲲的斜侧图](../assets/renders/hero-3q.png) · [Blender 场景](../assets/blender/bigfish-assets.blend)

[九阶同步动图](../assets/renders/anim/anim-preview.gif) · [动画规格、逐阶预览与重建](ANIM.md)

## 鲨鱼的俯视轮廓

以 [802bf46](https://github.com/zhangsscc99/bigfish/tree/rollback-topview-v3) 为基准，静态造型只改第 05 阶。另八阶俯视与侧视单图、鲲的斜侧图保留原件。点击查看 [鲨鱼俯视](../assets/renders/top-05-shark.png)、[侧面](../assets/renders/stage-05-shark.png) 和 [游动循环](../assets/renders/anim/shark-swim-preview.gif)。

| 俯拍参考 | 画面里看到了什么 | 模型怎么处理 |
| --- | --- | --- |
| [Surfer 海面俯拍](https://www.surfer.com/news/great-white-shark-surfer-newport-beach) | 吻向前收尖，头后两片胸鳍的前缘向后弯，背部中央有一块较深的背鳍投影。 | 重画尖吻和胸鳍曲线，背鳍略向一侧倾，让三角形鳍面在正交俯视下保持可见。 |
| [Los Angeles Times 加州航拍](https://www.latimes.com/california/story/2026-05-13/socal-sees-great-white-shark-surge-scientists-say-thats-good-thing) | 灰蓝背部在胸鳍附近最宽，腹侧露出细亮边，尾柄明显变窄。 | 躯干最大半宽从 1.62 收到 0.99，白腹沿两侧露出窄边。小眼位于吻的两侧，五道鳃裂从眼后排到胸鳍根部。 |
| [DMAX 浅水俯拍](https://www.dmax.com.tr/blog/buyuk-beyaz-kopekbaliklari-hakkinda-bilinmeyenler) | 后半身弯曲，尾柄与竖尾在俯视图上呈细长弧线，头前看不到牙圈。 | 去掉粗眉和外露牙圈。牙齿留在腹侧嘴线内。竖尾上叶略长，适当倾斜，保留缩略图里可见的小月牙。 |

照片只用于观察轮廓。所有鳍面、牙齿和色带由 Blender 网格与顶点色生成。背鳍与尾鳍的倾角是为了让手机上也能看见轮廓而做的造型取舍。

## 看图与量尺

- **俯视主图**为 3840 × 2660。正交相机在 +Z 上方向下拍摄，九阶都朝右。九个集合在同一次曝光中成像，和 3600 × 2060 的侧视总览一样，每个模型单位对应 100 像素。主图右上角的整段尺长等于一条鲨鱼，或四只蝌蚪。
- **体长**按全部网格的 X 轴跨度计算，包含须、趾和尾羽。第 i 阶为 `2 ** ((i - 1) / 2)` 个单位。蛟龙量首尾的水平跨度，鹏量尾羽到喙尖的距离。鹏的翼展大于体长。
- **单图与细览**方便看细节。俯视和侧视各有九张 1024 × 1024 透明 RGBA PNG，按各自外接框居中取景。俯视细览为 3000 × 2830，侧视细览为 2700 × 2290，各格分别放大。比较真实比例请看两张同尺度总览。鲲另有一张 1800 × 1300 透明斜侧图。

## 逐阶改动

旧版 [d60b25b](https://github.com/zhangsscc99/bigfish/tree/rollback-topview-v1) 以侧面造型为主。前一轮从眼眶到高光一起向上转，让眼睛从头顶和侧面都能看见。尾鳍、四肢和羽毛改用沿水平曲线展开的截面，宽度、厚度与高度可分别调整。两套相机使用同一组网格。

| 阶序与单图 | 体长 | 原俯视问题 | 新造型 | 网格件数 / 面数 |
| --- | ---: | --- | --- | ---: |
| 01 蝌蚪 [俯视](../assets/renders/top-01-tadpole.png) · [侧视](../assets/renders/stage-01-tadpole.png) | 1.00 × | 尾膜只剩细线 | 加宽湖蓝弯尾，深色尾芯顺弧线转折，圆头两侧加薄荷色斑点。 | 29 / 14,106 |
| 02 青蛙 [俯视](../assets/renders/top-02-frog.png) · [侧视](../assets/renders/stage-02-frog.png) | 1.41 × | 前肢藏在头下，后趾重叠 | 左右髋部对齐，四肢向外折，分开十二枚黄趾，背部加深绿斑。 | 30 / 26,030 |
| 03 金鱼 [俯视](../assets/renders/top-03-goldfish.png) · [侧视](../assets/renders/stage-03-goldfish.png) | 2.00 × | 八瓣扇尾叠成窄条 | 尾瓣向两边由内到外错开，金色胸鳍外展，朱红背上点缀奶白鳞斑。 | 42 / 26,748 |
| 04 石斑鱼 [俯视](../assets/renders/top-04-grouper.png) · [侧视](../assets/renders/stage-04-grouper.png) | 2.83 × | 背部偏暗，尾鳍和胸鳍只见窄边 | 加宽圆尾和贝壳状胸鳍，珊瑚色背面保留紫褐斑与短棘。 | 47 / 36,692 |
| 05 鲨鱼 [俯视](../assets/renders/top-05-shark.png) · [侧视](../assets/renders/stage-05-shark.png) | 4.00 × | 头和尾鳍过宽，牙圈抢眼 | 收尖吻部，拉开三角背鳍与后掠胸鳍，做窄尾柄和竖向月牙尾。 | 49 / 83,146 |
| 06 鲸鱼 [俯视](../assets/renders/top-06-whale.png) · [侧视](../assets/renders/stage-06-whale.png) | 5.66 × | 胸鳍贴身，眼睛被宽额遮挡 | 拉开圆弧胸鳍与鲸尾，抬高眼位，用冰蓝斑点勾勒钴蓝背部。 | 70 / 34,156 |
| 07 蛟龙 [俯视](../assets/renders/top-07-jiaolong.png) · [侧视](../assets/renders/stage-07-jiaolong.png) | 8.00 × | 固定姿态无法连续游动 | S 形脊柱带动鳞片、鬃毛、四爪和五瓣尾扇。 | 93 / 95,246 |
| 08 鲲 [俯视](../assets/renders/top-08-kun.png) · [侧视](../assets/renders/stage-08-kun.png) | 11.31 × | 双叶尾重合，翼鳍压在一起 | 展开金边双叶尾与分层翼鳍，青色流线和金色星纹沿背部曲面排列。 | 146 / 82,256 |
| 09 鹏 [俯视](../assets/renders/top-09-peng.png) · [侧视](../assets/renders/stage-09-peng.png) | 16.00 × | 覆羽拥挤，冠羽轮廓被遮 | 赤金双翼、五支冠羽、金色羽轴和首尾呼应的青碧眼斑。 | 150 / 121,404 |

件数按合并重复斑点等细节后的网格对象计算，面数为含端盖的 Blender 多边形数。每阶一个集合，可移动同名空物体来调整整组。材质预览或渲染模式可查看 `Pigment` 顶点颜色。编辑模式下可用 L 选择单个相连部件。场景保存九阶静态造型。动画由脚本按相位生成网格并逐帧渲染，无需骨骼。

## 重建

在仓库根目录运行。验证环境为 macOS、Blender 4.5.3 LTS、Cycles、Pillow 11.3.0 和系统字体 Songti SC、Hiragino Sans GB、Avenir Next。排版默认使用 `/usr/bin/python3`，也可用环境变量 `FISH_PYTHON` 指定已安装 Pillow 的解释器。无外部贴图依赖。

### 从零重建场景、静帧和全部动画

[建模脚本](../scripts/blender/build.py)会覆盖同名场景和渲染图，手工修改前请另存副本。脚本生成九阶模型、侧视图及斜侧图，调用 [侧视排版脚本](../scripts/blender/sheets.py)，保存侧视场景，再自动完成俯视渲染和排版。[动画脚本](../scripts/blender/swim.py)独立建模并输出 324 张透明帧、九套 GIF 和帧联系表、单行总览与九宫格动图。只需静帧时省略第二条命令。

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python scripts/blender/build.py
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python scripts/blender/swim.py
```

### 只重渲俯视图

[俯视脚本](../scripts/blender/top.py)从已有场景读取九个集合，校验体长后，在内存中调整相机、光照和位置。仅写入九张俯视单图、俯视总览及俯视细览，不覆盖场景或侧视图。

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background assets/blender/bigfish-assets.blend --python-exit-code 1 --python scripts/blender/top.py
```

## 原始需求摘录

> A线。可以叫石斑鱼。9阶。这种不需要任何boss战也不需要啥技能 就是一个方向键控制移动 遇到比自己高阶会被吞噬死亡 只有同阶和低阶可以吞噬 吞噬一定数量后升阶 每升阶后需要吞噬的数量越多 而且不同被吞噬物提供的升阶经验不一样。先不做抖音端。先在blender里建模这些资产我看看先 彩色肯定。
