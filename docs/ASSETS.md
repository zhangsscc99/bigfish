> A线。可以叫石斑鱼。9阶。这种不需要任何boss战也不需要啥技能 就是一个方向键控制移动 遇到比自己高阶会被吞噬死亡 只有同阶和低阶可以吞噬 吞噬一定数量后升阶 每升阶后需要吞噬的数量越多 而且不同被吞噬物提供的升阶经验不一样。先不做抖音端。先在blender里建模这些资产我看看先 彩色肯定。

# 大鱼吞噬进化 · A 线九阶形态

![九阶同尺度全景](../assets/renders/contact-sheet.png)

[九宫格放大细览](../assets/renders/detail-sheet.png) · [鲲的斜侧 3/4 渲染](../assets/renders/hero-3q.png) · [Blender 场景](../assets/blender/bigfish-assets.blend)

## 看图与编辑

- **侧视同尺度总览**为 3600 × 2060。九个集合在同一个场景里，先用一台正交相机一次拍完，再叠加海色底和标注。每个单位对应 100 像素。体长按朝右侧视时全部可见网格的水平跨度统一计算，包含伸出的须、趾和尾羽，方便直接核对剪影。第 i 阶宽度为 `2 ** ((i - 1) / 2)` 个单位。
- **九宫格细览**为 2700 × 2290，各阶分别放大。单阶源图均为 1024 × 1024 透明 RGBA PNG，正交朝右、外接框居中。为保留细节，单图分别取景，不能据此比较实际体长。鲲另有一张 1800 × 1300 透明斜侧图，可查看鳍片层次与眼睛反光。
- **编辑方式**为每阶一个集合，用同名空物体移动整组。切到材质预览或渲染模式查看 `Pigment` 顶点颜色与光泽。在编辑模式下可用 L 选取同一网格中的单个斑点、趾端或鳞片。模型以静态侧视出图为目标，保留分件交叠和侧视造型，未做骨骼绑定。
- **统计口径**按保存后的网格对象计件，面数为 Blender 多边形数，包含端盖。主色为着色前的 sRGB 色值。基本体包括椭球、沿中轴逐环生成的躯干、沿曲线改变宽度和厚度的扫掠体。

## 正上方俯视

![九阶同尺度俯视图](../assets/renders/top-contact-sheet.png)

- [俯视总览](../assets/renders/top-contact-sheet.png)为 3600 × 2250。相机位于 +Z 正上方，沿 −Z 垂直向下正交拍摄，九阶统一朝右。总览一次拍完，沿用侧视图每单位 100 像素的比例尺。鹏下方的刻度每格等于一只蝌蚪的体长，整段与鹏等长，是蝌蚪体长的 16.00 倍。
- 九张单图位于 `assets/renders/top-01-tadpole.png` 至 `assets/renders/top-09-peng.png`，均为 1024 × 1024 透明 RGBA PNG。每阶按自身轮廓居中放大，分阶记录中可直接对照侧视和俯视。
- 原模型按侧视造型。垂直俯视时，金鱼的扇尾和鲲的双叶尾会重叠，蛟龙上下起伏的身段投影近直，鹏前后错开的双翼在画面中不对称。

### 从已交付场景重建俯视图

在仓库根目录运行下列命令。[俯视脚本](../scripts/blender/top.py)沿用下文的 Blender、字体和 Pillow 环境，在内存中调整相机、灯光和各组位置，只写入上述十张 `top-*.png`，不会保存场景或覆盖侧视图。

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background assets/blender/bigfish-assets.blend --python-exit-code 1 --python scripts/blender/top.py
```

## 从零重建全部九阶

在仓库根目录运行下列命令。它会覆盖同名场景、侧视图、细览和斜侧图，手工改模请另存副本。如需同步更新俯视图，完成后再运行上面的俯视命令。

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/blender/build.py
```

本机使用 Blender 4.5.3 LTS、Cycles 和 macOS 自带的 Hiragino Sans GB、Avenir Next 字体。建模、配色、侧视与斜侧图的布光和渲染都在 `build.py` 内完成，无外部贴图。末尾自动调用 `scripts/blender/sheets.py` 排版，默认使用安装了 Pillow 的 `/usr/bin/python3`（本机为 Pillow 11.3.0）。如需切换，设置环境变量 `FISH_PYTHON` 指向已安装 Pillow 的 Python 解释器。单独在 Blender 按 F12 可得到未加底色和文字的整版透明渲染。

## 分阶记录

### 01 蝌蚪 · 1.00 ×

圆头占据大半体长，细尾芯外包一层弯曲的水蓝尾膜。深蓝 `#17294F`、湖蓝 `#50DDE1` 和粉红 `#FE7F83`。2 种基本体，19 个椭球、4 个扫掠体，共 **23 件，9,678 面**。[侧视 PNG](../assets/renders/stage-01-tadpole.png) · [俯视 PNG](../assets/renders/top-01-tadpole.png)

### 02 青蛙 · 1.41 ×

鼓眼高出吻部，粗壮后腿折向腹下，黄趾张开。叶绿 `#98E53B`、翡翠绿 `#27B666` 和浅黄 `#FFF3A0`。2 种基本体，23 个椭球网格、7 个扫掠网格，共 **30 件，18,242 面**。[侧视 PNG](../assets/renders/stage-02-frog.png) · [俯视 PNG](../assets/renders/top-02-frog.png)

### 03 金鱼 · 2.00 ×

卵圆腹部、短吻和上下对开的八瓣扇尾，鳍尖由橙转淡金。朱红 `#F33C17`、橙色 `#FF7912` 和金黄 `#FFB52D`。3 种基本体，20 个椭球、17 个扫掠体和 1 个躯干，共 **38 件，18,596 面**。[侧视 PNG](../assets/renders/stage-03-goldfish.png) · [俯视 PNG](../assets/renders/top-03-goldfish.png)

### 04 石斑鱼 · 2.83 ×

宽大的上下唇包住深色嘴缝，背上有一排短棘，体侧散布大小不一的斑点。珊瑚红 `#FF7650`、葡萄紫 `#642A45` 和杏黄 `#FFC178`。3 种基本体，11 个椭球网格、35 个扫掠体和 1 个躯干，共 **47 件，27,904 面**。[侧视 PNG](../assets/renders/stage-04-grouper.png) · [俯视 PNG](../assets/renders/top-04-grouper.png)

### 05 鲨鱼 · 4.00 ×

高背鳍、月牙尾与白腹勾出流线形侧影，三道鳃裂和尖牙强化辨识度。钢蓝 `#387DB7`、深蓝 `#244880` 和象牙白 `#FFFAEA`。3 种基本体，12 个椭球、37 个扫掠体和 1 个躯干，共 **50 件，28,960 面**。[侧视 PNG](../assets/renders/stage-05-shark.png) · [俯视 PNG](../assets/renders/top-05-shark.png)

### 06 鲸鱼 · 5.66 ×

隆起的额头接宽阔下颌，嘴线下有五道弧形腹褶，胸鳍向后延伸，尾柄上扬。钴蓝 `#254B9F`、海蓝 `#3785D1` 和冰蓝 `#B8EEFF`。3 种基本体，42 个椭球、17 个扫掠体和 1 个躯干，共 **60 件，30,024 面**。[侧视 PNG](../assets/renders/stage-06-whale.png) · [俯视 PNG](../assets/renders/top-06-whale.png)

### 07 蛟龙 · 8.00 ×

蛇形脊线带动鳞片与腹甲转向，分叉角、长须、鬃毛和短爪围出龙首与四肢。玉绿 `#0EB694`、深青 `#04607B` 和橙金 `#FFB52D`。3 种基本体，18 个椭球网格、70 个扫掠网格和 1 个弯曲躯干，共 **89 件，49,102 面**。[侧视 PNG](../assets/renders/stage-07-jiaolong.png) · [俯视 PNG](../assets/renders/top-07-jiaolong.png)

### 08 鲲 · 11.31 ×

巨鱼的高额与重腹之间铺开金色星纹，分层翼鳍和双叶大尾呼应下一阶的飞羽。靛蓝 `#22338A`、紫罗兰 `#673CBB`、亮青 `#21E6EF` 和金黄 `#FFB52D`。3 种基本体，44 个椭球、91 个扫掠体和 1 个躯干，共 **136 件，52,044 面**。[侧视 PNG](../assets/renders/stage-08-kun.png) · [俯视 PNG](../assets/renders/top-08-kun.png)

### 09 鹏 · 16.00 ×

双翼前后错开，初级飞羽、覆羽和长尾羽分层展开，钩喙与金眉压低头部轮廓。橙金 `#FF9820`、明黄 `#FFDA38`、赤红 `#DC3420` 和乳白 `#FFFBDD`。3 种基本体，22 个椭球、114 个扫掠体和 1 个躯干，共 **137 件，65,850 面**。[侧视 PNG](../assets/renders/stage-09-peng.png) · [俯视 PNG](../assets/renders/top-09-peng.png)
