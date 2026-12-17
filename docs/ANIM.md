# 俯视游动序列

![蛟龙游动](../assets/renders/anim/jiaolong-swim-preview.gif)

四组动画均为 **36 帧、20 fps、每帧 50 毫秒、循环 1.80 秒**。交付帧为 1024 × 1024、8 位 RGBA 透明 PNG，正上方正交拍摄，头朝右。文件位于 [assets/renders/anim](../assets/renders/anim/)，按两位数字从 01 排至 36。GIF 加了深蓝底以便看清须和鳍，联系表按行从左到右阅读。

| 阶序 | 帧文件 | 预览 | 动作 |
| --- | --- | --- | --- |
| 07 蛟龙 | [jiaolong-swim-01.png](../assets/renders/anim/jiaolong-swim-01.png) 至 [36](../assets/renders/anim/jiaolong-swim-36.png) | [GIF](../assets/renders/anim/jiaolong-swim-preview.gif) · [联系表](../assets/renders/anim/jiaolong-swim-sheet.png) | 从颈到尾传递 S 形波，金角随头转，长须依次滞后，尾扇沿弯曲方向扫水。 |
| 05 鲨鱼 | [shark-swim-01.png](../assets/renders/anim/shark-swim-01.png) 至 [36](../assets/renders/anim/shark-swim-36.png) | [GIF](../assets/renders/anim/shark-swim-preview.gif) · [联系表](../assets/renders/anim/shark-swim-sheet.png) | 宽头小幅摆动，尾柄发力，镰形尾左右甩动。 |
| 06 鲸鱼 | [whale-swim-01.png](../assets/renders/anim/whale-swim-01.png) 至 [36](../assets/renders/anim/whale-swim-36.png) | [GIF](../assets/renders/anim/whale-swim-preview.gif) · [联系表](../assets/renders/anim/whale-swim-sheet.png) | 尾叶上下拍动，胸鳍轻划。 |
| 08 鲲 | [kun-swim-01.png](../assets/renders/anim/kun-swim-01.png) 至 [36](../assets/renders/anim/kun-swim-36.png) | [GIF](../assets/renders/anim/kun-swim-preview.gif) · [联系表](../assets/renders/anim/kun-swim-sheet.png) | 翼鳍分段起伏，金边与鳍面同步弯曲。 |

## 取景和播放

相机按各自静态模型的包围盒计算一次，固定到循环结束。蛟龙 01 帧与 [top-07-jiaolong.png](../assets/renders/top-07-jiaolong.png) 同姿态、同比例、同机位。静图用 20 个 Cycles 样本，动画每帧用 12 个样本，边缘与高光可能有少量采样差异。体长按静态模型量取，游动时允许投影长度自然变化。

按序循环播放透明 PNG，36 后直接回到 01。统一以原画布中心 (512, 512) 为锚点，向左时沿中心线水平翻转。若另行裁去透明边缘，需保留每帧相对原画布的偏移量，以免头部抖动。位置移动与摆尾分开处理。

## 重建

使用 [美术资产说明](ASSETS.md) 中的 Blender 4.5.3 LTS、Pillow 和 macOS 字体。Blender 自带 NumPy。外部排版解释器默认是 `/usr/bin/python3`，可通过 `FISH_PYTHON` 指定。以下命令均从仓库根目录执行，不依赖已保存的场景。

```sh
# 一次重建四组
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python scripts/blender/swim.py

# 只重建蛟龙。双横线后也可写多个名称，空格隔开。
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python scripts/blender/swim.py -- jiaolong
```

[建模脚本](../scripts/blender/build.py)按相位重建蛟龙的脊线截面、鳞片、鬃毛、四爪和尾扇。[渲染脚本](../scripts/blender/swim.py)对另外三阶从初始网格重新计算每一帧的顶点位置。Blender 场景保留便于编辑的静态造型，动画交付为逐帧精灵。

## 循环验证

1. 用 0 到 35 乘以 2π/36 取样。36 → 01 仍只前进 10°，无重复末帧。
2. 脚本在临时目录额外渲染 2π，对比 01 帧。将两张图合成到同一深蓝底后，计算 RGB 各通道绝对差的全图均值，范围为 0 到 255。闭合误差须不高于 0.1。
3. [检查脚本](../scripts/blender/swim_sheet.py)比较全部相邻帧，包括 36 → 01。最小帧差须大于等于 0.05，跨界帧差不能超过内部最大帧差的 1.15 倍。脚本也检查尺寸、透明通道、亮度和画框边距。
4. 看 GIF 连播并按联系表对照 35、36、01、02 的姿势，检查头角、须梢和尾尖的方向与位移。

### 本轮实测

下表使用原始 PNG 和临时闭合帧。数值越小，表示两张画面的差异越小。正常回环时，36 → 01 的差异应接近平时换帧的幅度，2π → 01 的差异应接近零。

| 生物 | 透明边距最小值 | 相邻帧差范围（不含跨界） | 36 → 01 | 2π → 01 |
| --- | ---: | ---: | ---: | ---: |
| 蛟龙 | 50 px | 4.635–5.033 | 4.892 | 0.000000 |
| 鲨鱼 | 19 px | 2.699–3.102 | 2.966 | 0.000142 |
| 鲸鱼 | 23 px | 1.809–2.045 | 1.854 | 0.000236 |
| 鲲 | 35 px | 5.600–6.735 | 6.407 | 0.000891 |
