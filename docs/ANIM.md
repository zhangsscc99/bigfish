# 九阶俯视游动与飞行

![九阶同步播放](../assets/renders/anim/anim-preview.gif)

[单行关键帧总览](../assets/renders/anim/anim-contact-sheet.png)为 3552 × 572，按阶序分别取第 06、15、09、12、19、09、05、13、20 帧。各格按单图画幅展示。需要对比真实体长时，请看[同尺度俯视图](../assets/renders/top-contact-sheet.png)。

## 交付清单

共 324 张 1024 × 1024 的 8 位 RGBA 透明 PNG，正上方正交拍摄，头朝右。目录为 `assets/renders/anim/`。每套按两位编号从 01 到 36，预览和联系表沿用同一前缀，分别以 `preview.gif` 和 `sheet.png` 结尾。

| 阶序 | 帧路径与范围 | 帧数 / fps / 秒 | 预览 | 动作 |
| --- | --- | --- | --- | --- |
| 01 蝌蚪 | [tadpole-swim-01.png](../assets/renders/anim/tadpole-swim-01.png) 至 [36](../assets/renders/anim/tadpole-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/tadpole-swim-preview.gif) · [帧表](../assets/renders/anim/tadpole-swim-sheet.png) | 头部轻摆，尾芯带着尾膜连续甩两次，波峰传向尾尖。 |
| 02 青蛙 | [frog-swim-01.png](../assets/renders/anim/frog-swim-01.png) 至 [36](../assets/renders/anim/frog-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/frog-swim-preview.gif) · [帧表](../assets/renders/anim/frog-swim-sheet.png) | 前足向外划，后腿先屈膝收在身侧，再向外蹬开、向后并拢，伸展滑行。 |
| 03 金鱼 | [goldfish-swim-01.png](../assets/renders/anim/goldfish-swim-01.png) 至 [36](../assets/renders/anim/goldfish-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/goldfish-swim-preview.gif) · [帧表](../assets/renders/anim/goldfish-swim-sheet.png) | 两片扇尾随腰部弯曲，外缘稍晚卷起，胸鳍拨水。 |
| 04 石斑鱼 | [grouper-swim-01.png](../assets/renders/anim/grouper-swim-01.png) 至 [36](../assets/renders/anim/grouper-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/grouper-swim-preview.gif) · [帧表](../assets/renders/anim/grouper-swim-sheet.png) | 从背部到圆尾逐渐加大侧摆，贝壳状胸鳍向外划开。 |
| 05 鲨鱼 | [shark-swim-01.png](../assets/renders/anim/shark-swim-01.png) 至 [36](../assets/renders/anim/shark-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/shark-swim-preview.gif) · [帧表](../assets/renders/anim/shark-swim-sheet.png) | 前身小幅偏航，摆动沿逐渐变细的尾柄传到竖尾，胸鳍轻划。 |
| 06 鲸鱼 | [whale-swim-01.png](../assets/renders/anim/whale-swim-01.png) 至 [36](../assets/renders/anim/whale-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/whale-swim-preview.gif) · [帧表](../assets/renders/anim/whale-swim-sheet.png) | 尾叶上下拍动，伴有轻微侧摆，胸鳍向后划。 |
| 07 蛟龙 | [jiaolong-swim-01.png](../assets/renders/anim/jiaolong-swim-01.png) 至 [36](../assets/renders/anim/jiaolong-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/jiaolong-swim-preview.gif) · [帧表](../assets/renders/anim/jiaolong-swim-sheet.png) | S 形波从颈部传向尾扇，角、爪、须沿脊线先后转向。 |
| 08 鲲 | [kun-swim-01.png](../assets/renders/anim/kun-swim-01.png) 至 [36](../assets/renders/anim/kun-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/kun-swim-preview.gif) · [帧表](../assets/renders/anim/kun-swim-sheet.png) | 翼鳍从根部起伏到边缘，金边和星纹跟随鳍面。 |
| 09 鹏 | [peng-swim-01.png](../assets/renders/anim/peng-swim-01.png) 至 [36](../assets/renders/anim/peng-swim-36.png) | 36 / 20 / 1.80 | [GIF](../assets/renders/anim/peng-swim-preview.gif) · [帧表](../assets/renders/anim/peng-swim-sheet.png) | 双翼从肩部转动，腕部收折，飞羽依次跟随，尾羽开合后滑翔。 |

## 播放

每 50 毫秒切换一次透明 PNG，36 后直接回到 01。各阶按对应静帧的正交相机和取景范围渲染，整个循环锁定相机。锚点固定在原画布中心 (512, 512)，向左时沿中心线水平翻转。若裁掉透明边缘，保留各帧相对原画布的偏移，避免抖动。角色位移由播放端另行处理。

单图按各自外接框取景，不能用 PNG 的宽度推断体长。按[静态模型体长](ASSETS.md)换算显示比例，鹏需考虑翼展大于体长。GIF 预览带深蓝底，单阶 GIF 还统一裁去了上下空白，播放端应使用原始透明帧。

## 重建

在仓库根目录执行。环境为 Blender 4.5.3 LTS、Cycles 和 Blender 自带的 NumPy。外部排版使用 macOS 系统字体与 Pillow 11.3.0，默认解释器为 `/usr/bin/python3`，可设置 `FISH_PYTHON`。

```sh
# 从零重建静态场景、侧视与俯视图
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python scripts/blender/build.py

# 重建九套动画，完成后生成单行总览和九宫格动图
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python scripts/blender/swim.py

# 可选，只重建指定阶，然后从九套现有帧刷新总览
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python scripts/blender/swim.py -- frog shark
/usr/bin/python3 scripts/blender/swim_sheet.py --overview
```

[场景](../assets/blender/bigfish-assets.blend)保存九阶可编辑的静态网格。动画以逐帧精灵交付。[建模脚本](../scripts/blender/build.py)按相位重建蛟龙脊线及附属部件。[动画脚本](../scripts/blender/swim.py)从其余八阶的初始网格逐帧计算顶点位置，避免累积偏移。俯视静帧用 20 个 Cycles 样本，动画每帧用 12 个样本。

## 循环验收

每圈等分 36 份，01 帧为 0°，36 帧为 350°。另渲染 360° 临时校验帧，与 01 比较闭合误差。实际播放从 350° 跨到下一圈 0°，相位前进 10°，没有重复停顿。

[检查脚本](../scripts/blender/swim_sheet.py)将各帧放在相同深蓝底上，取全图 RGB 各通道绝对差的均值，量程 0 至 255。闭合误差须 ≤ 0.1，所有相邻帧差须 ≥ 0.05，跨界帧差须 ≤ 内部最大帧差的 1.15 倍。边距按 Alpha 大于零的包围盒量取，四边均须 ≥ 20 px。

| 阶序 | 最小边距 | 相邻帧差范围 | 36 → 01 | 360° → 01 |
| --- | ---: | ---: | ---: | ---: |
| 01 蝌蚪 | 50 px | 2.041–2.960 | 3.017 | 0.000000 |
| 02 青蛙 | 49 px | 1.990–5.698 | 2.547 | 0.000000 |
| 03 金鱼 | 30 px | 2.343–3.866 | 2.835 | 0.000027 |
| 04 石斑鱼 | 30 px | 2.146–2.959 | 2.416 | 0.000015 |
| 05 鲨鱼 | 27 px | 1.477–2.222 | 2.168 | 0.000019 |
| 06 鲸鱼 | 23 px | 1.809–2.045 | 1.854 | 0.000236 |
| 07 蛟龙 | 50 px | 4.635–5.033 | 4.892 | 0.000000 |
| 08 鲲 | 35 px | 5.600–6.735 | 6.407 | 0.000891 |
| 09 鹏 | 40 px | 3.509–8.368 | 7.961 | 0.001179 |
