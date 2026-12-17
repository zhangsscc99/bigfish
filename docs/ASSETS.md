# 大鱼吞噬进化 · 扶摇出海

![八阶同尺度正俯视图](../assets/renders/top-contact-sheet.png)

[俯视八格放大细览](../assets/renders/top-detail-sheet.png) · [侧视同尺度总览](../assets/renders/contact-sheet.png) · [侧视细览](../assets/renders/detail-sheet.png) · [鲲的斜侧图](../assets/renders/hero-3q.png) · [Blender 场景](../assets/blender/bigfish-assets.blend)

[鲲、鹏、神龙体长对照](../assets/renders/top-scale-compare.png) · [八阶同步动图](../assets/renders/anim/anim-preview.gif) · [循环规格与验收](ANIM.md)

**蝌蚪 → 青蛙 → 金鱼 → 鲨鱼 → 鲸鱼 → 鲲 → 鹏 → 神龙**。原第六阶移到鹏之后，改名神龙，旧模型与序列已移除。新场景在独立的 `08 神龙 · shenlong` 集合中保存全新网格。前五阶与鲲、鹏的单图和动画 PNG 沿用 `e794507` 的文件，鲲、鹏单图分别由 07、08 改为 06、07。

## 神龙造型与参考

- [图一 · 配色](reference/shenlong/ref1-colors.jpg) 的深色鳞身在转折处才见铜光，象牙白的腹面和须角把剪影提亮。长鬃由深绯转朱砂，穿插少量奶金色的长绺。取这三组色彩关系，省去红日、云山和背景。
- [图二 · 雕塑](reference/shenlong/ref2-pose.jpg) 用大弯的长躯衬托回探的龙首。后掠分杈角、高眉和露齿的上下颌构成侧影。近看还有密排的切片鳞、折角回纹与张握的钩爪。
- 从零搭建第八阶，沿用前五阶，鲲、鹏顺次移至第六、七阶。让脊柱在水平面连续反弯，头骨绕吻部轴线侧翻，使正上方也能看到口腔、獠牙与眼神。两图只作观察，未参与贴图、背景或渲染合成。

[神龙俯视原图](../assets/renders/top-08-shenlong.png) · [侧视](../assets/renders/stage-08-shenlong.png) · [腾跃预览](../assets/renders/anim/shenlong-swim-preview.gif) · [建模与动作脚本](../scripts/blender/shenlong.py)

沿空间曲线等弧长布置 73 排鳞甲，每排 21 片。盾形鳞有凸脊、斜边和暗色根部。躯干沿脊线扭转，双侧嵌金回纹与分节腹甲随弯曲露出。头部两侧各有一支多杈角，卷鼻下引出两根长须。眼窝里分层嵌入发光虹膜、竖瞳和高光。前肢抬起，后肢向外蹬，每足四趾，指甲末端内钩。深色爪尖用 `#080910`，反光边用 `#DE9A4D`。鬃毛由 `#501123`、`#8B101A`、`#C72119` 过渡至 `#F94A21`，穿插 `#FFEBC0`。角尖用 `#FFF4D4`。

## 俯视体长、模型与颜色

俯视单图和 288 张动画帧均为 **2048 × 2048、8 位透明 RGBA PNG**。正交相机从 +Z 看向 −Z，头朝 +X。视野宽 20.48 单位，**100 px / 世界单位**。锚点固定在 **(1024, 1024)**。显示时八种画布共用同一缩放比例。若裁掉透明区，保留相对于原锚点的偏移。

| 阶序与俯视图 | 侧视与 slug | 体长倍率 | 几何投影 px | 实测 px | 最小边距 px | 网格件数 / 面数 | 顶点色选样 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| [01 蝌蚪](../assets/renders/top-01-tadpole.png) | [tadpole](../assets/renders/stage-01-tadpole.png) | 1.00× | 100.00 | 100 | 973 | 29 / 14,106 | `#17294F` `#208BD6` `#57FADB` |
| [02 青蛙](../assets/renders/top-02-frog.png) | [frog](../assets/renders/stage-02-frog.png) | 1.41× | 141.42 | 142 | 952 | 30 / 26,030 | `#088958` `#27B666` `#98E53B` |
| [03 金鱼](../assets/renders/top-03-goldfish.png) | [goldfish](../assets/renders/stage-03-goldfish.png) | 2.00× | 200.00 | 199 | 923 | 42 / 26,748 | `#F33C17` `#FFB52D` `#FFF3C5` |
| [04 鲨鱼](../assets/renders/top-04-shark.png) | [shark](../assets/renders/stage-04-shark.png) | 4.00× | 400.00 | 399 | 823 | 49 / 83,146 | `#274660` `#86AEC5` `#F1FDFF` |
| [05 鲸鱼](../assets/renders/top-05-whale.png) | [whale](../assets/renders/stage-05-whale.png) | 5.66× | 565.69 | 566 | 740 | 70 / 34,156 | `#254B9F` `#3785D1` `#92EFF9` |
| [06 鲲](../assets/renders/top-06-kun.png) | [kun](../assets/renders/stage-06-kun.png) | 11.31× | 1131.37 | 1132 | 457 | 146 / 82,256 | `#22338A` `#21E6EF` `#FFB52D` |
| [07 鹏](../assets/renders/top-07-peng.png) | [peng](../assets/renders/stage-07-peng.png) | 14.70× | 1470.00 | 1470 | 81 | 150 / 121,404 | `#AE2540` `#FF9820` `#FFDA38` |
| [08 神龙](../assets/renders/top-08-shenlong.png) | [shenlong](../assets/renders/stage-08-shenlong.png) | 19.11× | 1911.00 | 1911 | 68 | 64 / 244,824 | `#27252A` `#B67C40` `#FFE29B` |

[体长表](../scripts/blender/stages.py)按静态网格的水平跨度计长，包含尾、须、爪与羽尖。鲲为 8√2，鹏为其 1.3 倍向下取至两位小数，神龙为 **14.70 × 1.3 = 19.11**。[测量脚本](../scripts/blender/sprites.py)取 Alpha ≥ 128 的最左到最右列，含两端。抗锯齿造成约 1 px 舍入差。静帧实测 **1470 ÷ 1132 = 1.29859**，**1911 ÷ 1470 = 1.30000**。边距按 Alpha > 0 计算。

面数按 Blender 多边形计，包含端盖。每阶集合内的同名空物体控制整体位置和比例。在材质预览中查看 `Pigment` 顶点色。重复鳞片、指节等按类型合并为网格，在编辑模式下可用 L 选中独立连通块。场景保存静态造型，逐帧动作由脚本从静态坐标计算。

## 图鉴与其他视角

- 俯视主图 5960 × 2820，将八张正交单图按原尺寸排入同一张图。标尺长 400 px。俯视细览 3960 × 1995，相邻两阶共用一个倍率，跨组请用主图量尺。
- 侧视 `stage-*.png` 沿用独立取景的 1024 × 1024 透明图。侧视总览 5700 × 2200，由 Blender 同尺度渲染，侧视细览 3580 × 1625。鲲的斜侧图 1800 × 1300。
- [三阶体长对照](../assets/renders/top-scale-compare.png) 为 2820 × 2490，上下两排采用 50% 等比缩放，标注原图像素。下排取同步第 28 帧，摆尾引起的水平投影变化见 [动画表](ANIM.md)。

## 鲨鱼的俯视轮廓

[第 04 阶俯视](../assets/renders/top-04-shark.png) · [侧面](../assets/renders/stage-04-shark.png) · [游动循环](../assets/renders/anim/shark-swim-preview.gif)

| 俯拍参考 | 画面里看到了什么 | 模型怎么处理 |
| --- | --- | --- |
| [Surfer 海面俯拍](https://www.surfer.com/news/great-white-shark-surfer-newport-beach) | 吻向前收尖，头后两片胸鳍的前缘向后弯，背部中央有一块较深的背鳍投影。 | 重画尖吻和胸鳍曲线，背鳍略向一侧倾，让三角形鳍面在正交俯视下保持可见。 |
| [Los Angeles Times 加州航拍](https://www.latimes.com/california/story/2026-04-13/socal-sees-great-white-shark-surge-scientists-say-thats-good-thing) | 灰蓝背部在胸鳍附近最宽，腹侧露出细亮边，尾柄明显变窄。 | 躯干最大半宽从 1.62 收到 0.99，白腹沿两侧露出窄边。小眼位于吻的两侧，五道鳃裂从眼后排到胸鳍根部。 |
| [DMAX 浅水俯拍](https://www.dmax.com.tr/blog/buyuk-beyaz-kopekbaliklari-hakkinda-bilinmeyenler) | 后半身弯曲，尾柄与竖尾在俯视图上呈细长弧线，头前看不到牙圈。 | 去掉粗眉和外露牙圈。牙齿留在腹侧嘴线内。竖尾上叶略长，适当倾斜，保留缩略图里可见的小月牙。 |

照片只用于观察轮廓。所有鳍面、牙齿和色带由 Blender 网格与顶点色生成。背鳍与尾鳍的倾角是为了让手机上也能看见轮廓而做的造型取舍。

## 重建

在仓库根目录运行。验证环境为 macOS、Blender 4.5.3 LTS、Cycles、Blender 自带 NumPy、Pillow 11.3.0，以及系统字体 Songti SC、Hiragino Sans GB、Avenir Next。排版默认使用 `/usr/bin/python3`，可用 `FISH_PYTHON` 指定已安装 Pillow 的解释器。模型无外部贴图依赖。

[建模入口](../scripts/blender/build.py)写入侧视单图与图鉴、斜侧图、场景和全部俯视图。命令会覆盖同名文件。若需保留原 PNG 字节，请在独立目录重建并选择性取回新产物，Blender 直接输出的 PNG 可能含时间等元数据。

```sh
B=/Applications/Blender.app/Contents/MacOS/Blender
"$B" --background --python-exit-code 1 --python scripts/blender/build.py
FISH_METAL=1 "$B" --background --python-exit-code 1 --python scripts/blender/swim.py
```

仅从已保存场景重新输出俯视图时使用以下命令。相机以各阶的 `top_origin` 还原单图取景，场景文件保持原样。第二条命令要求八套动画齐全。

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background assets/blender/bigfish-assets.blend --python-exit-code 1 --python scripts/blender/top.py
/usr/bin/python3 scripts/blender/swim_sheet.py --overview
```
