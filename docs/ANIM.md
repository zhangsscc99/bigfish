# 八阶俯视游动与飞行

![八阶同步播放](../assets/renders/anim/anim-preview.gif)

[鲲、鹏、神龙静帧与第 28 帧对照](../assets/renders/top-scale-compare.png) · [单行关键帧总览](../assets/renders/anim/anim-contact-sheet.png) · [俯视图鉴与量尺](ASSETS.md)

**静态体长**从第六阶起为鲲 11.31、鹏 14.70、神龙 19.11。按用户要求只建龙本体，单个拎出做正俯视。沿用图一的环形姿势，无日轮、无祥云、无山峦，盘中留空透明。神龙的 [造型与配色参考](ASSETS.md#神龙造型与参考)、[正俯视原图](../assets/renders/top-08-shenlong.png) 和 [逐帧动作](../scripts/blender/shenlong.py) 对应同一组网格。前五阶及鲲、鹏沿用原动作和全部 PNG 帧。

## 交付清单

共 288 张 2048 × 2048 的 8 位 RGBA 透明 PNG，正上方正交拍摄，前七阶头朝右，神龙从左上向右下俯探。目录为 `assets/renders/anim/`。每套按两位编号从 01 到 36，预览和联系表沿用同一前缀，分别以 `preview.gif` 和 `sheet.png` 结尾。

| 阶序 | 帧路径与范围 | 帧数 / fps / 秒 | 预览 | 动作 |
| --- | --- | --- | --- | --- |
| 01 蝌蚪 | [tadpole-swim-01.png](../assets/renders/anim/tadpole-swim-01.png) 至 [36](../assets/renders/anim/tadpole-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/tadpole-swim-preview.gif) · [帧表](../assets/renders/anim/tadpole-swim-sheet.png) | 头部轻摆，尾芯带着尾膜连续甩两次，波峰传向尾尖。 |
| 02 青蛙 | [frog-swim-01.png](../assets/renders/anim/frog-swim-01.png) 至 [36](../assets/renders/anim/frog-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/frog-swim-preview.gif) · [帧表](../assets/renders/anim/frog-swim-sheet.png) | 前足向外划，后腿先屈膝收在身侧，再向外蹬开、向后并拢，伸展滑行。 |
| 03 金鱼 | [goldfish-swim-01.png](../assets/renders/anim/goldfish-swim-01.png) 至 [36](../assets/renders/anim/goldfish-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/goldfish-swim-preview.gif) · [帧表](../assets/renders/anim/goldfish-swim-sheet.png) | 两片扇尾随腰部弯曲，外缘稍晚卷起，胸鳍拨水。 |
| 04 鲨鱼 | [shark-swim-01.png](../assets/renders/anim/shark-swim-01.png) 至 [36](../assets/renders/anim/shark-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/shark-swim-preview.gif) · [帧表](../assets/renders/anim/shark-swim-sheet.png) | 前身小幅偏航，摆动沿逐渐变细的尾柄传到竖尾，胸鳍轻划。 |
| 05 鲸鱼 | [whale-swim-01.png](../assets/renders/anim/whale-swim-01.png) 至 [36](../assets/renders/anim/whale-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/whale-swim-preview.gif) · [帧表](../assets/renders/anim/whale-swim-sheet.png) | 尾叶上下拍动，伴有轻微侧摆，胸鳍向后划。 |
| 06 鲲 | [kun-swim-01.png](../assets/renders/anim/kun-swim-01.png) 至 [36](../assets/renders/anim/kun-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/kun-swim-preview.gif) · [帧表](../assets/renders/anim/kun-swim-sheet.png) | 翼鳍从根部起伏到边缘，金边和星纹跟随鳍面。 |
| 07 鹏 | [peng-swim-01.png](../assets/renders/anim/peng-swim-01.png) 至 [36](../assets/renders/anim/peng-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/peng-swim-preview.gif) · [帧表](../assets/renders/anim/peng-swim-sheet.png) | 双翼从肩部转动，腕部收折，飞羽依次跟随，尾羽开合后滑翔。 |
| 08 神龙 | [shenlong-swim-01.png](../assets/renders/anim/shenlong-swim-01.png) 至 [36](../assets/renders/anim/shenlong-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/shenlong-swim-preview.gif) · [帧表](../assets/renders/anim/shenlong-swim-sheet.png) | 龙身沿环形游转起伏，腹甲始终在内侧。朱鬃、长须与尾丝延迟摆动，四爪交错探抓。 |

## 统一尺度与播放

八阶静帧和动画共用 [同一正交视野](../scripts/blender/stages.py)，2048 px 对应 20.48 世界单位，即 **100 px / 单位**。最大翼展约 1927 px，来自鹏的第 07 帧。建模时按静态体长表为每组网格设定一次比例，之后只在局部坐标内计算原有动作。静态中心锁在 (1024, 1024)，不追随摆尾或伸腿移动。小角色只跳过远处空白区域的采样，仍输出完整方形画布。

- 每 50 毫秒切换一张原始 PNG，36 后直接回到 01。向左时沿过中心的竖线水平翻转，角色位移由播放端处理。
- 直接等尺寸显示八套画布即可保留世界尺度。手机上可以把全部画布统一缩放，例如全部显示成 512 × 512。无需再乘体长倍率。打包时若去掉透明边缘，保存每帧相对原中心的偏移，避免出现抖动。
- 深蓝底预览只用于审看。单阶 GIF 统一为 640 × 640，36 帧表为 2794 × 3224。同步 GIF 为 1280 × 1440，所有原图都按 640 / 2048 缩放，鹏与神龙并排。整段共用一个调色板。单行总览为 3168 × 572，每格同缩至 384 × 384，依次取 06、15、09、19、09、10、10、05 帧。

## 神龙动作参数

每帧相位增加 10°。以静态顶点为起点，从 `Motion` 属性读取脊线弧长、末梢权重、相位偏移和趾间展开量。相机和锚点固定，动作逐帧独立求值。以下距离为模型缩放前的局部坐标。

| 部位 | 驱动与延迟 |
| --- | --- |
| 躯干 | 设 `φ = 2π × (帧号 − 1) / 36 + 0.10`，脊线弧长为 s。波相 `φ − 0.008s` 驱动盘绕、径向起伏和升降。切向位移系数由整体的 0.046 与沿脊传递的 0.026 两项叠加，径向系数振幅 0.025，升降振幅 10。 |
| 龙首、鬃、须 | 龙首随颈部俯探。朱鬃与长须每圈多摆两次，根部至末梢逐渐延迟 4 弧度，长须的附加摆幅最大为 12。 |
| 四肢 | 肩髋随最近的脊线采样点游动，按各自弧长错开相位。腕部在三轴上的附加摆幅分别为 12、11、13，四趾按各自位置张合。 |
| 尾部 | 三束尾鬃从各自的着生点向尾尖传递脊线波动。末梢权重从 0 增至 1，叠加每圈两次的摆动，最大附加振幅为 13。 |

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
| 08 神龙 | 19.11× | 1911 | 1847–1988 | 1911 |

[原图像素对照](../assets/renders/top-scale-compare.png)为 2820 × 2490。静帧 1470 ÷ 1132 = 1.29859，1911 ÷ 1470 = 1.30000。第 28 帧的三阶宽度与静帧相同，神龙与鹏之比仍为 1.30000。模型体长按静态 X 跨度定义，计入龙须和尾丝。

鲲摆尾时一片尾叶往后伸，另一片往前收。若始终量到最后方的尾尖，两者的外轮廓宽度比会在 1.278–1.299 之间变化。第 28 帧两片尾叶水平对齐，便于与静帧直接对照。

另做一次逐帧复核。以画布水平中线分开鲲的两片尾叶，取两侧最左可见像素列的平均位置作为尾端，量到鼻尖的水平距离为 1131.5–1132.5 px。鹏仍量尾羽到喙尖。36 组同相位的轴向体长比为 1.2980–1.2992，均在 1.30 的 ±1% 内。

## 重建

全量重建会覆盖既有渲染，请在独立工作目录的仓库根目录运行。依赖和字体见 [场景重建](ASSETS.md#重建)。Blender 4.5.3 LTS 使用 Cycles。俯视静帧 20 样本，前七阶动画 12 样本并降噪。神龙动画固定 64 样本，关闭自适应采样和降噪，避免细鳞与暗部在重复降噪时产生差异。`FISH_METAL=1` 只为神龙动画启用 Mac 的 Metal GPU，其余物种使用 CPU。无 Metal 时可省略该变量。

```sh
B=/Applications/Blender.app/Contents/MacOS/Blender
"$B" --background --python-exit-code 1 --python scripts/blender/build.py
FISH_METAL=1 "$B" --background -t 6 --python-exit-code 1 --python scripts/blender/swim.py
```

本次在临时目录分两批重建八阶动画。第一批给 `swim.py` 传入 `-- tadpole frog goldfish shark whale kun peng`，第二批仅传入 `-- shenlong`。交付时沿用前七阶原文件，用新神龙和原七阶重新生成动画总览及体长对照。

只重建神龙动画并复核交付文件时，使用以下命令。最后一条命令按 slug 匹配基线，比较前七阶的 14 张单图、252 张动画 PNG、7 份 GIF 和 7 张帧表，共 280 个 Git 对象。侧视 PNG 含渲染元数据，完整重渲可能改变文件字节。

```sh
FISH_METAL=1 /Applications/Blender.app/Contents/MacOS/Blender --background -t 6 --python-exit-code 1 --python scripts/blender/swim.py -- shenlong
/usr/bin/python3 scripts/blender/swim_sheet.py --overview
/usr/bin/python3 scripts/blender/verify.py --base 6913150
```

## 循环验收

每圈等分 36 份，以首帧为相对相位 0°，36 帧为 350°。另渲染 360° 临时校验帧，与 01 比较闭合误差。实际播放从 350° 跨到下一圈 0°，相位前进 10°，没有重复停顿。

[检查脚本](../scripts/blender/swim_sheet.py)在相同深蓝底上取整张图 RGB 各通道绝对差的均值，量程 0 至 255。360° 与 01 的闭合误差须 ≤ 0.001179，36 → 01 的帧差须 ≤ 圈内最大帧差的 1.15 倍。统一画布后小角色的空白占比很高，为检测重复帧，相邻帧差下限按静态投影面积调整为 0.05 × (模型体长 × 100 / 2048)²。四边透明边距按 Alpha > 0 量取，最小值须 ≥ 20 px。另检查轮廓与内部渲染区域之间同样留足 20 px。鹏与神龙始终渲染完整画布。另用 [verify.py](../scripts/blender/verify.py) 检查神龙静帧与全部动画帧。以 (1024, 1024) 为中心的 192 × 192 区域和以 (1024, 1212) 为中心的 352 × 352 区域内，所有像素的 Alpha 必须为 0。

| 阶序 | 最小边距 | 相邻帧差范围 | 36 → 01 | 360° → 01 |
| --- | ---: | ---: | ---: | ---: |
| 01 蝌蚪 | 973 px | 0.006–0.008 | 0.008 | 0.000000 |
| 02 青蛙 | 952 px | 0.011–0.031 | 0.014 | 0.000000 |
| 03 金鱼 | 919 px | 0.027–0.043 | 0.031 | 0.000000 |
| 04 鲨鱼 | 814 px | 0.066–0.099 | 0.096 | 0.000003 |
| 05 鲸鱼 | 724 px | 0.169–0.189 | 0.172 | 0.000042 |
| 06 鲲 | 438 px | 2.123–2.552 | 2.429 | 0.000345 |
| 07 鹏 | 60 px | 3.724–8.818 | 8.407 | 0.001117 |
| 08 神龙 | 22 px | 8.274–12.419 | 12.059 | 0.000005 |
