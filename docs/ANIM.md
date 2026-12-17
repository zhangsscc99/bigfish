# 八阶俯视游动与飞行

![八阶同步播放](../assets/renders/anim/anim-preview.gif)

[鲲鹏静帧与第 28 帧对照](../assets/renders/top-scale-compare.png) · [单行关键帧总览](../assets/renders/anim/anim-contact-sheet.png) · [俯视图鉴与量尺](ASSETS.md)

**鲲长 1132 px，鹏长 1470 px。** 静帧和两者同步的第 28 帧实测均为 1470 ÷ 1132 = 1.29859 ≈ **1.30×**。收翼时鹏的翼展变窄，尾羽至喙尖的体长不变。对照图为 1800 × 2140，图中尺寸均指原始 PNG。

## 交付清单

共 288 张 2048 × 2048 的 8 位 RGBA 透明 PNG，正上方正交拍摄，头朝右。目录为 `assets/renders/anim/`。每套按两位编号从 01 到 36，预览和联系表沿用同一前缀，分别以 `preview.gif` 和 `sheet.png` 结尾。

| 阶序 | 帧路径与范围 | 帧数 / fps / 秒 | 预览 | 动作 |
| --- | --- | --- | --- | --- |
| 01 蝌蚪 | [tadpole-swim-01.png](../assets/renders/anim/tadpole-swim-01.png) 至 [36](../assets/renders/anim/tadpole-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/tadpole-swim-preview.gif) · [帧表](../assets/renders/anim/tadpole-swim-sheet.png) | 头部轻摆，尾芯带着尾膜连续甩两次，波峰传向尾尖。 |
| 02 青蛙 | [frog-swim-01.png](../assets/renders/anim/frog-swim-01.png) 至 [36](../assets/renders/anim/frog-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/frog-swim-preview.gif) · [帧表](../assets/renders/anim/frog-swim-sheet.png) | 前足向外划，后腿先屈膝收在身侧，再向外蹬开、向后并拢，伸展滑行。 |
| 03 金鱼 | [goldfish-swim-01.png](../assets/renders/anim/goldfish-swim-01.png) 至 [36](../assets/renders/anim/goldfish-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/goldfish-swim-preview.gif) · [帧表](../assets/renders/anim/goldfish-swim-sheet.png) | 两片扇尾随腰部弯曲，外缘稍晚卷起，胸鳍拨水。 |
| 04 鲨鱼 | [shark-swim-01.png](../assets/renders/anim/shark-swim-01.png) 至 [36](../assets/renders/anim/shark-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/shark-swim-preview.gif) · [帧表](../assets/renders/anim/shark-swim-sheet.png) | 前身小幅偏航，摆动沿逐渐变细的尾柄传到竖尾，胸鳍轻划。 |
| 05 鲸鱼 | [whale-swim-01.png](../assets/renders/anim/whale-swim-01.png) 至 [36](../assets/renders/anim/whale-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/whale-swim-preview.gif) · [帧表](../assets/renders/anim/whale-swim-sheet.png) | 尾叶上下拍动，伴有轻微侧摆，胸鳍向后划。 |
| 06 蛟龙 | [jiaolong-swim-01.png](../assets/renders/anim/jiaolong-swim-01.png) 至 [36](../assets/renders/anim/jiaolong-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/jiaolong-swim-preview.gif) · [帧表](../assets/renders/anim/jiaolong-swim-sheet.png) | S 形波从颈部传向尾扇，角、爪、须沿脊线先后转向。 |
| 07 鲲 | [kun-swim-01.png](../assets/renders/anim/kun-swim-01.png) 至 [36](../assets/renders/anim/kun-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/kun-swim-preview.gif) · [帧表](../assets/renders/anim/kun-swim-sheet.png) | 翼鳍从根部起伏到边缘，金边和星纹跟随鳍面。 |
| 08 鹏 | [peng-swim-01.png](../assets/renders/anim/peng-swim-01.png) 至 [36](../assets/renders/anim/peng-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/peng-swim-preview.gif) · [帧表](../assets/renders/anim/peng-swim-sheet.png) | 双翼从肩部转动，腕部收折，飞羽依次跟随，尾羽开合后滑翔。 |

## 统一尺度与播放

八阶静帧和动画共用 [同一正交视野](../scripts/blender/stages.py)，2048 px 对应 20.48 世界单位，即 **100 px / 单位**。最大翼展约 1927 px，来自鹏的第 07 帧。建模时按静态体长表为每组网格设定一次比例，之后只在局部坐标内计算原有动作。蛟龙每帧重建脊线时也沿用首次定下的比例。静态中心锁在 (1024, 1024)，不追随摆尾或伸腿移动。小角色只跳过远处空白区域的采样，仍输出完整方形画布。

- 每 50 毫秒切换一张原始 PNG，36 后直接回到 01。向左时沿过中心的竖线水平翻转，角色位移由播放端处理。
- 直接等尺寸显示八套画布即可保留世界尺度。手机上可以把全部画布统一缩放，例如全部显示成 512 × 512。无需再乘体长倍率。打包时若去掉透明边缘，保存每帧相对原中心的偏移，避免出现抖动。
- 深蓝底预览只用于审看。单阶 GIF 统一为 640 × 640，36 帧表为 2794 × 3224。同步 GIF 为 1280 × 1320，所有原图都按 704 / 2048 缩放，鲲和鹏并排。整段共用一个调色板。单行总览为 3168 × 572，每格同缩至 384 × 384，依次取 06、15、09、19、09、05、10、10 帧。

## 体长实测

[测量脚本](../scripts/blender/sprites.py)取 Alpha ≥ 128 的水平包围盒宽度，单位为源图像素。静帧读数与网格几何投影有约 1 px 的抗锯齿差异。摆尾、弯身与收腿会改变水平投影，动画中不逐帧校正轮廓宽度。

| 阶序 | 体长倍率 | 静帧（px） | 36 帧跨度（px） | 第 28 帧（px） |
| --- | ---: | ---: | ---: | ---: |
| 01 蝌蚪 | 1.00× | 100 | 92–97 | 92 |
| 02 青蛙 | 1.41× | 142 | 111–142 | 132 |
| 03 金鱼 | 2.00× | 199 | 184–204 | 203 |
| 04 鲨鱼 | 4.00× | 399 | 385–408 | 392 |
| 05 鲸鱼 | 5.66× | 566 | 566–582 | 566 |
| 06 蛟龙 | 8.00× | 799 | 728–800 | 739 |
| 07 鲲 | 11.31× | 1132 | 1132–1150 | 1132 |
| 08 鹏 | 14.70× | 1470 | 1470 | 1470 |

鲲摆尾时一片尾叶往后伸，另一片往前收。若始终量到最后方的尾尖，两者的外轮廓宽度比会在 1.278–1.299 之间变化。第 28 帧两片尾叶水平对齐，便于与静帧直接对照。

另做一次逐帧复核。以画布水平中线分开鲲的两片尾叶，取两侧最左可见像素列的平均位置作为尾端，量到鼻尖的水平距离为 1131.5–1132.5 px。鹏仍量尾羽到喙尖。36 组同相位的轴向体长比为 1.2980–1.2992，均在 1.30 的 ±1% 内。

## 重建

在仓库根目录执行。环境为 Blender 4.5.3 LTS、Cycles CPU 和 Blender 自带的 NumPy。外部排版使用 macOS 系统字体与 Pillow 11.3.0，默认解释器为 `/usr/bin/python3`，可设置 `FISH_PYTHON`。

```sh
# 从零重建静态场景、侧视与俯视图
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python scripts/blender/build.py

# 重建八套动画，从已有的俯视静帧和新动画生成对照图、单行总览与同步动图
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python scripts/blender/swim.py

# 可选，只重建指定阶，然后从八套现有帧刷新总览
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python scripts/blender/swim.py -- frog shark
/usr/bin/python3 scripts/blender/swim_sheet.py --overview
```

[场景](../assets/blender/bigfish-assets.blend)保存八阶可编辑的静态网格。动画以逐帧精灵交付。[建模脚本](../scripts/blender/build.py)按相位重建蛟龙脊线及附属部件。[动画脚本](../scripts/blender/swim.py)从其余七阶的初始网格逐帧计算顶点位置，避免累积偏移。俯视静帧用 20 个 Cycles 样本，动画每帧用 12 个样本。

## 循环验收

每圈等分 36 份，01 帧为 0°，36 帧为 350°。另渲染 360° 临时校验帧，与 01 比较闭合误差。实际播放从 350° 跨到下一圈 0°，相位前进 10°，没有重复停顿。

[检查脚本](../scripts/blender/swim_sheet.py)在相同深蓝底上取整张图 RGB 各通道绝对差的均值，量程 0 至 255。360° 与 01 的闭合误差须 ≤ 0.001179，36 → 01 的帧差须 ≤ 圈内最大帧差的 1.15 倍。统一画布后小角色的空白占比很高，为检测重复帧，相邻帧差下限按静态投影面积调整为 0.05 × (模型体长 × 100 / 2048)²。四边透明边距按 Alpha > 0 量取，最小值须 ≥ 20 px。另检查轮廓与内部渲染区域之间同样留足 20 px。鹏始终渲染完整画布。

| 阶序 | 最小边距 | 相邻帧差范围 | 36 → 01 | 360° → 01 |
| --- | ---: | ---: | ---: | ---: |
| 01 蝌蚪 | 973 px | 0.006–0.008 | 0.008 | 0.000000 |
| 02 青蛙 | 952 px | 0.011–0.031 | 0.014 | 0.000000 |
| 03 金鱼 | 919 px | 0.027–0.043 | 0.031 | 0.000000 |
| 04 鲨鱼 | 814 px | 0.066–0.099 | 0.096 | 0.000003 |
| 05 鲸鱼 | 724 px | 0.169–0.189 | 0.172 | 0.000042 |
| 06 蛟龙 | 623 px | 0.868–0.943 | 0.918 | 0.000000 |
| 07 鲲 | 438 px | 2.123–2.552 | 2.429 | 0.000345 |
| 08 鹏 | 60 px | 3.724–8.818 | 8.407 | 0.001117 |
