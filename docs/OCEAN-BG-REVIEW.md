# 海水地图背景 · Blender 方案（待审核，未接入游戏）

> 用户原话：「我感觉海水的样式色彩不太行 能不能放到blender里做一版更加精致的我审核呢 也就是游戏地图背景」
> 状态：**仅供审核**，`src/game/oceanBg.js` 与 `douyin/shared/game/oceanBg.js` 未改动；选定方案后再接入。

## 怎么做的

`scripts/blender/ocean_bg.py`（Blender 4.5 / Cycles CPU / 64 samples / 正交俯视相机，Standard 色彩管理）：
一个纯程序化海水着色器渲染成图，分 6 层叠加：

1. **深海底色**：低频三维噪声 → 三段墨青渐变（每方案不同色板）+ 低噪声「深墨块」下沉到近黑（边缘柔化，不再块状）。
2. **深度衰减**：球面渐变（屏幕中心略亮、四周下沉）→ 让玩家所在的中区成为视觉光池。
3. **涌浪明暗**：中频噪声 0.07 幅度轻微调制底亮度。
4. **光池（pool）**：低频噪声掩膜决定「哪里有阳光透下来」，其它区域保持安静深色。
5. **焦散光网**：大尺度 Voronoi（Distance to Edge）+ 两级噪声域扭曲；
   - 锐亮芯（细线，近白青）+ 宽柔光晕（halo）双层结构；
   - 沿网线用中频噪声调制粗细/亮度，避免均匀霓虹感；
   - 乘 pool 掩膜（光池里才亮）+ 乘「中央镇静」径向掩膜（中心 0.95，向边缘 0.42 渐强）——**玩家操作的核心区不被光网抢戏**。
6. **微粒**：当前 `sparkle_gain = 0`，关闭（试渲染时容易被看成噪点/可吞物，等选定方案可另做柔和光尘层）。

## 三个色板方案

| 方案 | 名称 | 底色（深→浅） | 焦散色 | 光池色 | 感觉 |
|---|---|---|---|---|---|
| A | 碧海琉璃 | `#03151f → #082f3c → #115c66` | `#b6fff1` 青白 | `#1a8e90` 青碧 | 清澈青碧、琉璃感，最接近现状色相但层次更深 |
| B | 靛蓝静渊 | `#030b1b → #071b36 → #0d3358` | `#9fe4ff` 冰青 | `#1a5c99` 靛蓝 | 深邃、冷、夜里深海；暖色/亮色生物对比最强 |
| C | 暮金碧潮 | `#041c21 → #0a3a3b → #15665c` | `#b5ffe9` 碧青 | `#d8a85f` 暮金 | 碧绿海面 + 光池泛暮金暖光，冷暖对比最特别 |

## 预览文件（`docs/ocean-bg-review/`）

- `options-sheet.jpg` — A / B / C 竖屏三联对照
- `A-phone.jpg` `B-phone.jpg` `C-phone.jpg` — 720×1560 竖屏构图（按游戏取景）
- `A-tile.jpg` `B-tile.jpg` `C-tile.jpg` — 1024×1024 方形纹理样张
- `mock-A-game.jpg` `mock-B-game.jpg` — 把游戏现有精灵（鲨鱼/金鱼/青蛙/蝌蚪）合成到背景上的观感示意（非实际游戏渲染）

## 重新生成

```bash
cd ~/bigfish-wt/ocean
/Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/blender/ocean_bg.py -- docs/ocean-bg-review A B C
```
脚本同时保存场景到 `assets/blender/ocean-bg.blend`（可打开手调）。每张图约 10–20 秒。

## 审核后还要做的事（选定方案再做）

1. 接入 `src/game/oceanBg.js`（网页版）与 `douyin/shared/game/oceanBg.js`（抖音版，逐字节同步 `scripts/sync-shared-dy.mjs --check`）：
   - 从 Blender 方案导出**可无缝平铺**的基底贴图（或烘焙 2048² tile + 运行时镜像/混合拼接），或把该着色器等价移植成 Canvas 程序化（不建议重写全部，优先烘焙贴图）；
   - 保留现有无限海面「看向哪边海就在动」的视差滚动（贴图平铺 + 低开销 `drawImage`）。
2. 动画（可选）：叠加一层缓慢流动的光池/焦散（两帧或相位微移），或只让静态底图 + 现有浮游微粒漂浮。
3. 体积：参考目前首屏 600KB 预算，贴图需 WebP 压缩并计入来源/字节；抖音版需过 `check`。
4. 性能：Canvas 平铺 `drawImage` 应保持 60fps（沿用现 `OceanBackground` 缓存思路）。
