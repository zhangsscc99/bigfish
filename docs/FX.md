# 化龙 · 朱日出海

[竖屏成片](../assets/fx/dragon-ascension/dragon-ascension-portrait.mp4) · [16 格抽帧](../assets/fx/dragon-ascension/contact-sheet.png)

鹏振翅越过蓝黑海面，金丝从翅下绕到胸前。光柱吞没鹏，日轮转为朱红。神龙从画面下方向上游出，龙首在上，尾鬃在下。镜头始终从正上方看向龙背，朱鬃随竖向 S 形脊线摆动，四爪向两侧舒展。结尾龙身停在日轮前，尾下留暗区给结算 UI。视频不含标题、数值或按钮。

| 时间 | 动作与剪辑点 | 竖屏无损静帧 |
| --- | --- | --- |
| 0–1.00 s | 蓝夜、海面倒影，鹏向日蚀飞去 | [F012 · 0.50 s](../assets/fx/dragon-ascension/frame-012.png) |
| 1.00–1.83 s | 金柱收拢，F033–034 在强光中由鹏切到神龙，第一圈冲击波扩散 | [F044 · 1.83 s](../assets/fx/dragon-ascension/frame-044.png) |
| 1.83–3.08 s | 龙头上冲，S 波从颈部传向尾端，鬃须与爪尖随动。F066 下颌张至最大，金屑迸射，F068 全龙约占画高 91% | [F070 · 2.92 s](../assets/fx/dragon-ascension/frame-070.png) |
| 3.08–4.50 s | 保持正俯视，拉远收势。流光由龙首扫向尾鬃，金丝绕日轮回旋 | [F096 · 4.00 s](../assets/fx/dragon-ascension/frame-096.png) |
| 4.50–5.50 s | F108 龙身和构图定格，底部渐暗，云层和余烬减速，F126–131 全画面静止 | [F131 · 5.46 s](../assets/fx/dragon-ascension/frame-131.png) |

## 交付与验收

文件位于 `assets/fx/dragon-ascension/`，只交付竖屏版。成片为 24 fps 恒帧率，共 132 帧、5.50 秒。使用 libx264 slow、CRF 23、H.264 High 4.0、BT.709、yuv420p，无音轨，启用 faststart。帧号从 0 起算。五张 PNG 取自编码前的 1080 × 1920 RGB 序列，联系表从最终 MP4 解码抽取。

| 文件 | 分辨率 | 字节 |
| --- | --- | ---: |
| dragon-ascension-portrait.mp4 | 1080 × 1920 | 7,333,550 |
| contact-sheet.png | 1160 × 2208 | 3,420,828 |

- 逐帧检查角色透明通道的非零范围，再按合成变换换算到画面内。鹏的最小边距约 42 px（F011），神龙约 49 px（F060）。F108 起，尾鬃下方约 495 px 无角色遮挡。
- 抽检成片 F033–034 的强光切换及 F039、044、053、061、066、070、080、089、096、108、118、126、131。出光后龙头在上、尾鬃在下，背脊呈竖向 S 形，两侧四爪可见。
- MP4 逐帧解码 132 帧，无黑帧，最低帧均亮度约 46.0/255。F126–131 合成原帧完全相同，编码后相邻帧 RGB 平均绝对差小于 0.02/255。

## 制作

- Blender 4.5.3 LTS 读取 `assets/blender/bigfish-assets.blend` 的 07 鹏和 08 神龙，不写回模型。鹏沿用原来的肩、腕和飞羽动作，展翅时略向左移给右翅尖留边。
- `ceremony.py` 使用 `top.configure_camera()` 的正交相机，沿世界 −Z 轴垂直向下看。将[俯视神龙](../assets/renders/top-08-shenlong.png)的根节点绕世界 Z 轴转 +90°，使龙首从 +X 转向 +Y。三盏灯同步旋转，保留背鳞、腹带与鹿角的高光。相机不倾斜。
- 网格的 Bind 和 Motion 属性交给 `shenlong.pose()` 驱动。F044 到 F108 完成一个游动周期，末段减速回到零相位。张口时单独旋转下颌并略向两侧展开。F108 起复用同一张透明角色图。
- Cycles 使用 Metal、AgX、最多 64 采样和 2 次反弹。鹏的透明通道为 2592 × 1920，神龙为 1344 × 2100。`ceremony_comp.py` 按画高等比缩放，神龙缩小前预乘透明度并滤波，保持金须和钩爪边缘连续。
- 合成使用 NumPy 和 OpenCV 生成云海、山脊、海面、日轮、法阵和光柱。强光过后山海隐去，云层绕日轮旋转。固定随机种子驱动 1120 个金尘和两次各 330 个放射粒子。末段单独保护龙身亮度。

## 从仓库根目录重建

以下命令使用 macOS、zsh、Blender 4.5.3、Python 3.9 和带 libx264 的 FFmpeg 7.1。预留约 2 GB 临时空间。鹏和神龙由两个 Blender 进程分段渲染，待两者成功退出后再合成。

```sh
B=/Applications/Blender.app/Contents/MacOS/Blender
D=$(mktemp -d)
python3 -m venv "$D/env"
P="$D/env/bin/python"
"$P" -m pip install numpy==2.0.2 pillow==11.3.0 opencv-python-headless==5.1.0.95

(
  set -e
  "$B" -b assets/blender/bigfish-assets.blend -t 6 --python-exit-code 1 \
    -P scripts/blender/ceremony.py -- "$D/plates" --frames {0..33} &
  peng=$!
  "$B" -b assets/blender/bigfish-assets.blend -t 6 --python-exit-code 1 \
    -P scripts/blender/ceremony.py -- "$D/plates" --frames {34..131}
  wait "$peng"
  "$P" scripts/blender/ceremony_comp.py "$D/plates"
)
```

若 Metal 启动失败，可在渲染命令的 `"$D/plates"` 后加 `--cpu`，用 `--frames` 指定缺失帧补渲。仅调整压缩率时，可在合成命令末尾加 `--resume --crf 22` 复用合成缓存。修改动作、灯光或合成参数后需重出对应帧。

快速预览可使用同一环境，另存六帧到临时目录。

```sh
"$B" -b assets/blender/bigfish-assets.blend -t 6 --python-exit-code 1 \
  -P scripts/blender/ceremony.py -- "$D/test" --cpu --preview --frames 12 34 44 70 96 131
"$P" scripts/blender/ceremony_comp.py "$D/test" --preview "$D/review" --frames 12 34 44 70 96 131
```

本次在 Apple M5 Max 上用两个 Blender 进程渲染透明通道，耗时约 85 秒。合成、编码及导出静帧约 98 秒。实测合成和渲染有约 13 秒重叠，总计约 2 分 50 秒，不含预览和验收。上方命令按顺序执行渲染和合成，预计约 3 分钟。

## 接入建议

1. 到鹏阶段预取 MP4，静音内联播放一次，允许跳过。低流量、减少动态效果、加载超时或播放失败时直接显示末帧，避开 1.4 秒附近的强闪光。
2. F108（4.50 秒）起淡入独立 UI，建议将文字和按钮放在底部 25%（1080 × 1920 下的最后 480 px），避开尾鬃。超长屏保留完整画面，用深色延展。结束时停在末帧，不循环。
3. 完整合成序列保留在临时目录 `$D/plates/portrait/`。全部解码成 RGBA 约 1.02 GiB；网页端现行采用 [CEREMONY-WEB.md](CEREMONY-WEB.md) 所述的 `720×1280` WebP 帧序列（发布于 `public/fx/dragon-ascension/frames/` 与 `manifest.json`，原始 MP4 归档保留于 `assets/fx/dragon-ascension/`）+ Canvas 2D 滑动窗解码播放，不再依赖 `<video>`。
