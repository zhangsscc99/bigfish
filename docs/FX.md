# 化龙 · 朱日出海

[竖屏成片](../assets/fx/dragon-ascension/dragon-ascension-portrait.mp4) · [横屏成片](../assets/fx/dragon-ascension/dragon-ascension-landscape.mp4) · [16 格抽帧](../assets/fx/dragon-ascension/contact-sheet.png)

鹏振翅越过蓝黑海面，金丝从翅下绕到胸前。日轮先是一道金边，等光柱吞没鹏，才整轮转朱红。神龙在光里仰头升起，镜头迎上龙吻，在张口的动作顶点回拉，最后让整条龙的轮廓落在日轮上。画面不带标题、数值或按钮。

| 时间 | 动作与剪辑点 | 竖屏无损静帧 |
| --- | --- | --- |
| 0–1.00 s | 蓝夜、海面倒影，鹏向日蚀飞去 | [F012 · 0.50 s](../assets/fx/dragon-ascension/frame-012.png) |
| 1.00–1.83 s | 金柱收拢，F033–034 强光中由鹏切换到龙，第一圈冲击波扩散 | [F044 · 1.83 s](../assets/fx/dragon-ascension/frame-044.png) |
| 1.83–3.08 s | 龙身腾起，镜头推进，口颌打开，第二圈金屑从头部向外散开 | [F070 · 2.92 s](../assets/fx/dragon-ascension/frame-070.png) |
| 3.08–4.50 s | 转头、回拉，亮带从鬃毛扫过腹甲，显出 S 形长躯 | [F096 · 4.00 s](../assets/fx/dragon-ascension/frame-096.png) |
| 4.50–5.50 s | 余烬减速，下半屏压暗，F126–131 定格 | [F131 · 5.46 s](../assets/fx/dragon-ascension/frame-131.png) |

## 交付与验收

文件位于 `assets/fx/dragon-ascension/`。两版都是 24 fps 恒帧率，共 132 帧、5.50 秒。MP4 为 H.264 High 4.0、BT.709、yuv420p、无音轨，moov 在 mdat 前。帧号从 0 起算，表中时间为该帧开始显示的时间。

| 文件 | 分辨率 | 字节 |
| --- | --- | ---: |
| dragon-ascension-portrait.mp4 | 1080 × 1920 | 7,053,029 |
| dragon-ascension-landscape.mp4 | 1920 × 1080 | 6,712,918 |
| contact-sheet.png | 1160 × 2208 | 3,464,319 |

竖版使用 libx264 slow、CRF 24。试编的 CRF 22 占 8,995,080 字节，定稿缩至 7.05 MB，代价是运动时细金粉和暗云纹理略有损失。横版保留 CRF 22。五张静帧取自编码前的 RGB 合成图，联系表由竖版 MP4 解码抽取。两版均逐帧解码，检查亮度、相邻帧差及结尾稳定性。横、竖版最低帧均亮度分别为 33.9/255 和 46.3/255，最后六帧之间的 RGB 平均绝对差均低于 0.1/255。

## 制作

- Blender 4.5.3 LTS 读取 `assets/blender/bigfish-assets.blend` 中的 07 鹏和 08 神龙。复用鹏的肩、腕、飞羽延迟运动。利用神龙网格的 Bind 与 Motion 属性，沿脊线积分三维切向量，为每一段建立局部坐标系，分别控制昂首、侧倾、转身和尾波。上下颌分开绕轴，鬃、须、爪按不同相位运动。斜拍只显示侧面的虹膜，避免俯视专用的另一组眼睛重影。原模型文件不写回。
- Cycles 用 Metal 渲染 2592 × 1920 透明底，预览 3 采样，成片最多 64 采样、2 次反弹。正交镜头跟随头部改变视野，暖色主光和逆光勾出鹿角、密鳞与朱鬃，AgX 管理高光。横版在回拉段另调镜头范围和垂直位置，天空和水面按画幅重新计算。
- 后期由 Python、NumPy 和 OpenCV 完成。多尺度噪声和坐标扰动形成云层、山脊、波纹，用透光率渐变和径向光束模拟云间散射，省去三维体积路径追踪。两圈刻线反向旋转，金丝按螺旋前后关系穿过角色，固定随机种子驱动 1120 个金尘和两次各 330 个放射粒子。透明度边缘生成轮廓光，缩小后分尺度模糊叠回辉光，最后压高光、收暗角。
- 先看透明角色，修正了颈部鳞片负下标和竖屏龙吻裁切。再看斜侧特写，调整眼睛、爪子与下颌。合成后降低脸部粒子亮度，横版回拉多留出龙尾空间。

## 从仓库根目录重建

下列命令使用 macOS、Blender 4.5.3、Python 3.9 和带 libx264 的 FFmpeg 7.1。临时目录存两版 PNG 和透明角色通道，预留约 3 GB。按顺序运行只启动一个 Blender 进程。

```sh
B=/Applications/Blender.app/Contents/MacOS/Blender
D=$(mktemp -d)
python3 -m venv "$D/env"
P="$D/env/bin/python"
"$P" -m pip install numpy==2.0.2 pillow==11.3.0 opencv-python-headless==5.1.0.95

"$B" -b assets/blender/bigfish-assets.blend -t 6 --python-exit-code 1 \
  -P scripts/blender/ceremony.py -- "$D/plates"
"$P" scripts/blender/ceremony_comp.py "$D/plates"
"$P" scripts/blender/ceremony_comp.py "$D/plates" --wide
```

预览可用以下两步。Metal 在本机启动时偶有内核编译退出，已用 CPU 复跑这 6 帧通过。若正式重建时也遇到，可在 "$D/plates" 后加 `--cpu`，或用 `--frames` 指定缺失的帧号补渲。正式合成后调整码率可在合成命令末尾加 `--resume --crf 22` 复用已合成的 PNG。修改动作、灯光或合成参数后需重出对应缓存。

```sh
"$B" -b assets/blender/bigfish-assets.blend -t 6 --python-exit-code 1 \
  -P scripts/blender/ceremony.py -- "$D/test" --cpu --preview --frames 12 34 44 70 96 131
"$P" scripts/blender/ceremony_comp.py "$D/test" --preview "$D/review" --frames 12 34 44 70 96 131
```

本机为 Apple M5 Max。正式角色通道约 6 分 35 秒，分前后两段并行，最多同时运行两个 Blender 进程。两版合成与渲染交叠，首次编码合计约 11 秒。从正式开渲到两版首轮 MP4 约 7 分钟，不含前期试片和后续横屏构图、码率复核。单进程串行重建通常更久。

## 接入建议

1. 到鹏阶段再按当前屏幕方向预取对应 MP4，靠近进化时检查缓冲。静音内联播放一次，允许跳过。低流量、减少动态效果、加载超时或播放失败时直接显示末帧，避开 1.4 秒附近的强闪光。
2. 在 4.5 秒开始淡入独立 UI。竖屏把标题、成绩及按钮放在下方约 40%，避开上半屏的龙眼和鹿角。横屏可利用左右暗区。视频已合成背景，正常不透明覆盖，不用加色混合。超长屏建议保留构图、用深色延展，避免居中裁掉龙须。结束停在最后一帧，不循环。横版需用本版末帧。
3. 完整序列保留在重建目录的 portrait 和 landscape 子目录。单版全部解码成 RGBA 约 1.02 GiB，未将两套序列入库。网页优先用 MP4，另转小尺寸 WebP 末帧作降级。若需要把龙叠在实时场景上，可从透明角色通道单独导出短序列。WebM 或 AV1 待目标机解码和体积对比后再选，保留 H.264 回退。
