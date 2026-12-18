# 化龙 · 朱日出海

[竖屏成片](../assets/fx/dragon-ascension/dragon-ascension-portrait.mp4) · [横屏成片](../assets/fx/dragon-ascension/dragon-ascension-landscape.mp4) · [16 格抽帧](../assets/fx/dragon-ascension/contact-sheet.png)

鹏振翅越过蓝黑海面，金丝从翅下绕到胸前。光柱吞没鹏，日轮转为朱红。神龙从金光中游出，镜头从正上方垂直看向龙背。龙头向右，尾鬃在左，四爪沿横向 S 形长躯两侧舒展。结尾回到[游戏俯视图](../assets/renders/top-08-shenlong.png)的姿态，底部留给结算 UI。画面不带标题、数值或按钮。

| 时间 | 动作与剪辑点 | 竖屏无损静帧 |
| --- | --- | --- |
| 0–1.00 s | 蓝夜、海面倒影，鹏向日蚀飞去 | [F012 · 0.50 s](../assets/fx/dragon-ascension/frame-012.png) |
| 1.00–1.83 s | 金柱收拢，F033–034 在强光中由鹏切到正俯视全龙，第一圈冲击波扩散 | [F044 · 1.83 s](../assets/fx/dragon-ascension/frame-044.png) |
| 1.83–3.08 s | 俯视全身随云海推进，脊线起伏，鬃须、爪尖和尾焰随动。F066 下颌张至最大，金屑向外迸射 | [F070 · 2.92 s](../assets/fx/dragon-ascension/frame-070.png) |
| 3.08–4.50 s | 保持正俯视，稍稍拉远，流光从龙首扫向尾部，金丝沿日轮回旋，S 形游动减速 | [F096 · 4.00 s](../assets/fx/dragon-ascension/frame-096.png) |
| 4.50–5.50 s | F108 龙身和构图定格，底部渐暗，云层和余烬减速，F126–131 全画面静止 | [F131 · 5.46 s](../assets/fx/dragon-ascension/frame-131.png) |

## 交付与验收

文件位于 `assets/fx/dragon-ascension/`。两版都是 24 fps 恒帧率，共 132 帧、5.50 秒。MP4 为 H.264 High 4.0、BT.709、yuv420p、无音轨，moov 在 mdat 前。帧号从 0 起算，表中时间为该帧开始显示的时间。

| 文件 | 分辨率 | 字节 |
| --- | --- | ---: |
| dragon-ascension-portrait.mp4 | 1080 × 1920 | 6,967,350 |
| dragon-ascension-landscape.mp4 | 1920 × 1080 | 7,428,930 |
| contact-sheet.png | 1160 × 2208 | 3,245,755 |

两版使用 libx264 slow，竖版 CRF 23，横版 CRF 22。五张静帧来自编码前的竖屏 RGB 合成图，联系表从竖屏 MP4 解码抽取。

- 抽查两版成片的 F039、044、053、061、066、070、080、089、096、108、126、131。出光后始终能看到右向龙头、左侧尾鬃、沿背脊起伏的朱鬃和身侧四爪。F108 的轮廓与游戏俯视图一致。
- 逐帧检查 F034–131 透明通道的非零范围，按合成变换换算到画面内，竖版最近边距约 32 px，横版约 77 px。两版各解码 132 帧，无黑帧。竖、横版最低帧均亮度分别为 46.3/255、35.4/255。F126–131 相邻帧 RGB 平均绝对差均小于 0.04/255。

## 制作

- Blender 4.5.3 LTS 从 `assets/blender/bigfish-assets.blend` 读取 07 鹏和 08 神龙。鹏沿用原来的肩、腕、飞羽延迟动作。神龙从 F034 起使用 `top.configure_camera()` 的正交相机，朝世界 −Z 轴看，画面右侧为 +X。相机固定，龙头和躯干全程不侧翻。
- `ceremony.py` 读取网格的 Bind 和 Motion 属性，直接调用 `shenlong.pose()` 驱动背脊、鬃须、四爪和尾部。F044 到 F108 游动一个周期，最终相位为零。张口时单独旋转下颌并将两侧略微外展，保留俯视双眼。F108 起复用同一张透明角色图。原模型文件不写回。
- Cycles 使用 Metal、AgX、最多 64 采样和 2 次反弹。鹏的透明通道为 2592 × 1920，神龙为 1800 × 1152。两版合成分别控制角色的等比缩放和平移，缩小前预乘透明度并滤波，保持金须和钩爪边缘连续。
- `ceremony_comp.py` 用 NumPy 和 OpenCV 生成云海、山脊、海面、日轮和光柱。强光过后山海隐去，云层绕日轮旋转。两束金丝从龙须后掠过，柔影分开金爪和日轮亮边。固定随机种子驱动 1120 个金尘和两次各 330 个放射粒子。末段单独保护龙身亮度，保留压暗的底部。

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

下列命令用 CPU 预览 6 帧。若 Metal 启动失败，可在正式命令的 `"$D/plates"` 后加 `--cpu`，或用 `--frames` 指定缺失的帧号补渲。正式合成后调整码率可在合成命令末尾加 `--resume --crf 22` 复用已合成的 PNG。修改动作、灯光或合成参数后需重出对应缓存。

```sh
"$B" -b assets/blender/bigfish-assets.blend -t 6 --python-exit-code 1 \
  -P scripts/blender/ceremony.py -- "$D/test" --cpu --preview --frames 12 34 44 70 96 131
"$P" scripts/blender/ceremony_comp.py "$D/test" --preview "$D/review" --frames 12 34 44 70 96 131
```

本机为 Apple M5 Max。正式渲染使用两个 Blender 进程，按鹏和神龙分段，透明通道共约 65 秒。两版合成与渲染交叠，从开渲到首轮两版 MP4 共约 2 分 01 秒，不含试片、编码参数复核和验收。上方单进程串行命令耗时会更长。

## 接入建议

1. 到鹏阶段再按当前屏幕方向预取对应 MP4，靠近进化时检查缓冲。静音内联播放一次，允许跳过。低流量、减少动态效果、加载超时或播放失败时直接显示末帧，避开 1.4 秒附近的强闪光。
2. 在 4.5 秒开始淡入独立 UI。竖屏把标题、成绩及按钮放在下方约 40%，避开上半屏的龙眼和鹿角。横屏优先用底部约 25%。视频已合成背景，正常不透明覆盖，不用加色混合。超长屏建议保留构图、用深色延展，避免居中裁掉龙须。结束停在最后一帧，不循环。横版需用本版末帧。
3. 完整序列保留在重建目录的 portrait 和 landscape 子目录。单版全部解码成 RGBA 约 1.02 GiB，未将两套序列入库。网页优先用 MP4，另转小尺寸 WebP 末帧作降级。若需要把龙叠在实时场景上，可从透明角色通道单独导出短序列。WebM 或 AV1 待目标机解码和体积对比后再选，保留 H.264 回退。
