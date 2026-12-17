# 八阶俯视游动与飞行

![八阶同步播放](../assets/renders/anim/anim-preview.gif)

[鲲、鹏、神龙静帧与第 28 帧对照](../assets/renders/top-scale-compare.png) · [单行关键帧总览](../assets/renders/anim/anim-contact-sheet.png) · [俯视图鉴与量尺](ASSETS.md)

**静态体长**从第六阶起为鲲 11.31、鹏 14.70、神龙 19.11。最终形态沿用旧蛟龙朝右前游的姿势，正上方可见完整 S 形长躯与两侧四爪。只保留单体龙，无日轮、祥云或山峦。神龙的 [造型与配色参考](ASSETS.md#神龙造型与参考)、[正俯视原图](../assets/renders/top-08-shenlong.png) 和 [逐帧动作](../scripts/blender/shenlong.py) 对应同一组网格。前五阶及鲲、鹏沿用原动作和全部 PNG 帧。

## 交付清单

共 288 张 2048 × 2048 的 8 位 RGBA 透明 PNG，正上方正交拍摄，八阶头都朝右（+X）。目录为 `assets/renders/anim/`。每套按两位编号从 01 到 36，预览和联系表沿用同一前缀，分别以 `preview.gif` 和 `sheet.png` 结尾。

| 阶序 | 帧路径与范围 | 帧数 / fps / 秒 | 预览 | 动作 |
| --- | --- | --- | --- | --- |
| 01 蝌蚪 | [tadpole-swim-01.png](../assets/renders/anim/tadpole-swim-01.png) 至 [36](../assets/renders/anim/tadpole-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/tadpole-swim-preview.gif) · [帧表](../assets/renders/anim/tadpole-swim-sheet.png) | 头部轻摆，尾芯带着尾膜连续甩两次，波峰传向尾尖。 |
| 02 青蛙 | [frog-swim-01.png](../assets/renders/anim/frog-swim-01.png) 至 [36](../assets/renders/anim/frog-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/frog-swim-preview.gif) · [帧表](../assets/renders/anim/frog-swim-sheet.png) | 前足向外划，后腿先屈膝收在身侧，再向外蹬开、向后并拢，伸展滑行。 |
| 03 金鱼 | [goldfish-swim-01.png](../assets/renders/anim/goldfish-swim-01.png) 至 [36](../assets/renders/anim/goldfish-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/goldfish-swim-preview.gif) · [帧表](../assets/renders/anim/goldfish-swim-sheet.png) | 两片扇尾随腰部弯曲，外缘稍晚卷起，胸鳍拨水。 |
| 04 鲨鱼 | [shark-swim-01.png](../assets/renders/anim/shark-swim-01.png) 至 [36](../assets/renders/anim/shark-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/shark-swim-preview.gif) · [帧表](../assets/renders/anim/shark-swim-sheet.png) | 前身小幅偏航，摆动沿逐渐变细的尾柄传到竖尾，胸鳍轻划。 |
| 05 鲸鱼 | [whale-swim-01.png](../assets/renders/anim/whale-swim-01.png) 至 [36](../assets/renders/anim/whale-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/whale-swim-preview.gif) · [帧表](../assets/renders/anim/whale-swim-sheet.png) | 尾叶上下拍动，伴有轻微侧摆，胸鳍向后划。 |
| 06 鲲 | [kun-swim-01.png](../assets/renders/anim/kun-swim-01.png) 至 [36](../assets/renders/anim/kun-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/kun-swim-preview.gif) · [帧表](../assets/renders/anim/kun-swim-sheet.png) | 翼鳍从根部起伏到边缘，金边和星纹跟随鳍面。 |
| 07 鹏 | [peng-swim-01.png](../assets/renders/anim/peng-swim-01.png) 至 [36](../assets/renders/anim/peng-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/peng-swim-preview.gif) · [帧表](../assets/renders/anim/peng-swim-sheet.png) | 双翼从肩部转动，腕部收折，飞羽依次跟随，尾羽开合后滑翔。 |
| 08 神龙 | [shenlong-swim-01.png](../assets/renders/anim/shenlong-swim-01.png) 至 [36](../assets/renders/anim/shenlong-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/shenlong-swim-preview.gif) · [帧表](../assets/renders/anim/shenlong-swim-sheet.png) | S 形弯曲从颈部传到尾端，前爪交替探抓，后足向后划水，背鬃、长须与尾鬃依次随动。 |

## 统一尺度与播放

八阶静帧和动画共用 [同一正交视野](../scripts/blender/stages.py)，2048 px 对应 20.48 世界单位，即 **100 px / 单位**。最大翼展约 1927 px，来自鹏的第 07 帧。建模时按静态体长表为每组网格设定一次比例，之后只在局部坐标内计算原有动作。静态中心锁在 (1024, 1024)，不追随摆尾或伸腿移动。小角色只跳过远处空白区域的采样，仍输出完整方形画布。

- 每 50 毫秒切换一张原始 PNG，36 后直接回到 01。神龙默认前进方向为 +X，可绕画布中心旋转至任意航向。角色位移由播放端处理。
- 直接等尺寸显示八套画布即可保留世界尺度。手机上可以把全部画布统一缩放，例如全部显示成 512 × 512。无需再乘体长倍率。打包时若去掉透明边缘，保存每帧相对原中心的偏移，避免出现抖动。
- 深蓝底预览只用于审看。单阶 GIF 统一为 640 × 640，36 帧表为 2794 × 3224。同步 GIF 为 1280 × 1440，所有原图都按 640 / 2048 缩放，鹏与神龙并排。整段共用一个调色板。单行总览为 3168 × 572，每格同缩至 384 × 384，依次取 06、15、09、19、09、10、10、05 帧。

## 神龙动作参数

每帧相位增加 10°。令 `φ = 2π × (帧号 − 1) / 36`，第 01 帧和静帧共用相位 0。每次从网格的 `Bind` 读取直身坐标，从 `Motion` 读取沿脊位置 s、末梢权重、相位偏移和趾间展开量。下列距离均为缩放前的局部单位。

| 部位 | 驱动与延迟 |
| --- | --- |
| 躯干 | 波相为 `2πs / 555 − 0.88 − φ`，s 从头向尾增大。横向摆幅从头部的 6 渐变到后身的 84。沿 X 用二倍频正弦修正弯曲处的投影，截面随切线转动。波峰向尾传，龙首始终朝右。 |
| 鬃、须与尾 | 长绺和须每圈额外摆两次，从根到梢延迟 4 弧度。长须的附加摆幅最大为 16，头鬃为 12。尾鬃跟随尾脊，长绺末端减小转角，让五束主焰在转弯时保持分开。 |
| 四肢 | 前后肢分别固定在 s = 322 和 628，随肩、髋转动，左右侧相位错开 2.3 弧度。从肢根到腕踝逐渐延迟 0.55 弧度，内弯时前臂后收以避开头鬃。三枚前趾与掌侧反趾随腕划动，张合再延迟 0.6 弧度，趾尖向下回扣。 |

## 体长实测

[测量脚本](../scripts/blender/sprites.py)取 Alpha ≥ 128 的水平包围盒宽度，单位为源图像素。静帧读数与网格几何投影有约 1 px 的抗锯齿差异。摆尾、弯身与收腿会改变水平投影，动画中不逐帧校正轮廓宽度。

| 阶序 | 体长倍率 | 静帧（px） | 36 帧跨度（px） | 第 28 帧（px） |
| --- | ---: | ---: | ---: | ---: |
| 01 蝌蚪 | 1.00× | 100 | 92–97 | 92 |
| 02 青蛙 | 1.41× | 142 | 111–142 | 132 |
| 03 金鱼 | 2.00× | 199 | 184–204 | 203 |
| 04 鲨鱼 | 4.00× | 399 | 385–408 | 392 |
| 05 鲸鱼 | 5.66× | 566 | 566–582 | 566 |
| 06 鲲 | 11.31× | 1132 | 1132–1150 | 1132 |
| 07 鹏 | 14.70× | 1470 | 1470 | 1470 |
| 08 神龙 | 19.11× | 1911 | 1902–1916 | 1908 |

[原图像素对照](../assets/renders/top-scale-compare.png)为 2820 × 2490。静帧 1470 ÷ 1132 = 1.29859，1911 ÷ 1470 = 1.30000。第 28 帧神龙的水平投影为 1908 px，神龙与鹏之比为 1.29796。模型体长按静态 X 跨度定义，计入龙须和尾丝。

鲲摆尾时一片尾叶往后伸，另一片往前收。若始终量到最后方的尾尖，两者的外轮廓宽度比会在 1.278–1.299 之间变化。第 28 帧两片尾叶水平对齐，便于与静帧直接对照。

另做一次逐帧复核。以画布水平中线分开鲲的两片尾叶，取两侧最左可见像素列的平均位置作为尾端，量到鼻尖的水平距离为 1131.5–1132.5 px。鹏仍量尾羽到喙尖。36 组同相位的轴向体长比为 1.2980–1.2992，均在 1.30 的 ±1% 内。

## 重建

在仓库根目录运行。依赖和字体见 [场景重建](ASSETS.md#重建)。Blender 4.5.3 LTS 使用 Cycles。俯视静帧 20 样本，前七阶动画 12 样本并降噪。神龙动画固定 256 样本，关闭自适应采样和降噪，避免细鳞与暗部在重复降噪时产生差异。`FISH_METAL=1` 只为神龙动画启用 Mac 的 Metal GPU，其余物种使用 CPU。无 Metal 时可省略该变量。

```sh
B=/Applications/Blender.app/Contents/MacOS/Blender
"$B" --background --python-exit-code 1 --python scripts/blender/build.py
FISH_METAL=1 "$B" --background --python-exit-code 1 --python scripts/blender/swim.py
```

只重建神龙动画并复核仓库交付文件时，保留其余七阶 PNG 与预览。最后一条命令按 slug 匹配基线，比较前七阶的 14 张单图、252 张动画 PNG、7 份 GIF 和 7 张帧表，共 280 个 Git 对象。侧视 PNG 含渲染元数据，完整重渲可能改变文件字节。

```sh
FISH_METAL=1 /Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python scripts/blender/swim.py -- shenlong
/usr/bin/python3 scripts/blender/swim_sheet.py --overview
/usr/bin/python3 scripts/blender/verify.py --base 8db659c
```

## 循环验收

用 [姿势检查脚本](../scripts/blender/verify_shenlong.py) 读取交付场景，逐帧检查鼻尖是否朝右、脊线是否沿 X 单调向尾延伸、两对爪是否分居脊线两侧，并核对肢根、腕掌连接和趾尖开合。脚本只在内存中切换姿势，退出时不回写场景。

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background assets/blender/bigfish-assets.blend --python-exit-code 1 --python scripts/blender/verify_shenlong.py
```

神龙的 422,966 个顶点在 0° 和 360° 相对存档的最大坐标误差均为 0。全圈内，鼻尖、肩、髋、尾脊的 Y 方向峰谷跨度依次为 26.83、367.28、366.57、367.42 px。静态网格的 X 投影为 1911.00 px。[四爪图](../assets/renders/shenlong-claws.png)中，右上、右下、左上、左下各足的反趾与最外侧前趾之间，爪尖投影间距的峰谷差依次为 10.05、9.24、12.11、9.16 px。

每圈等分 36 份，以首帧为相对相位 0°，36 帧为 350°。另渲染 360° 临时校验帧，与 01 比较闭合误差。实际播放从 350° 跨到下一圈 0°，相位前进 10°，没有重复停顿。

[检查脚本](../scripts/blender/swim_sheet.py)在相同深蓝底上取整张图 RGB 各通道绝对差的均值，量程 0 至 255。360° 与 01 的闭合误差须 ≤ 0.001179，36 → 01 的帧差须 ≤ 圈内最大帧差的 1.15 倍。统一画布后小角色的空白占比很高，为检测重复帧，相邻帧差下限按静态投影面积调整为 0.05 × (模型体长 × 100 / 2048)²。四边透明边距按 Alpha > 0 量取，最小值须 ≥ 20 px。另检查轮廓与内部渲染区域之间同样留足 20 px。鹏与神龙始终渲染完整画布。

| 阶序 | 最小边距 | 相邻帧差范围 | 36 → 01 | 360° → 01 |
| --- | ---: | ---: | ---: | ---: |
| 01 蝌蚪 | 973 px | 0.006–0.008 | 0.008 | 0.000000 |
| 02 青蛙 | 952 px | 0.011–0.031 | 0.014 | 0.000000 |
| 03 金鱼 | 919 px | 0.027–0.043 | 0.031 | 0.000000 |
| 04 鲨鱼 | 814 px | 0.066–0.099 | 0.096 | 0.000003 |
| 05 鲸鱼 | 724 px | 0.169–0.189 | 0.172 | 0.000042 |
| 06 鲲 | 438 px | 2.123–2.552 | 2.429 | 0.000345 |
| 07 鹏 | 60 px | 3.724–8.818 | 8.407 | 0.001117 |
| 08 神龙 | 61 px | 6.484–7.281 | 6.930 | 0.000002 |
