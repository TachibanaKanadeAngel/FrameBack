# 素材记录

## 机身与标识

内置的八款机身（FUJIFILM X100VI、LEICA Q3、NIKON Zf、RICOH GR III、SONY α7C II、LUMIX S5M2、HASSELBLAD X2D 100C、CANON EOS R6 II）均在 `app/models.js` 中通过 Canvas 2D 路径、渐变、刻度和程序纹理绘制，不包含任何官方产品摄影或第三方位图资产。相关品牌与型号名称归各自商标权利人所有，本项目为独立非官方工具，与各相机厂商无关联。界面图标和 FrameBack 标识使用内联 SVG，界面调用操作系统字体，仓库没有分发字体文件。

## 双景样片

`sunset.jpg` 和 `moonrise.jpg` 是为 FrameBack 制作的两幅 2400 × 1600 数字场景。远山、天空、光源和水面由程序合成，帆船和飞鸟由路径绘制。二者描绘同一构图的两个时刻，不含实拍机身或摄影署名。仓库随附最终 JPEG，场景生成工具不属于网页运行依赖。

|文件|SHA-256|
|---|---|
|`assets/sunset.jpg`|`7fdcfdffc937c91e266cc9bc2ed53c0d1f002a884e0d3065ba159fad973ad2d0`|
|`assets/moonrise.jpg`|`1e61115a0e00d3dae4d90b819b78ea1e9d40cdde3e374c2ab09db62479e00059`|

`docs/frameback.jpg` 展示了用内置的「潮汐」机身与这组样片合成的作品。左侧文字和品牌标识是展示排版，导出时不会自动附加到照片上。

## 巴黎双景

`eiffel-dawn.jpg` 和 `eiffel-night.jpg` 是两幅实拍照片，尺寸统一裁切为 2400 × 1600，来自 Wikimedia Commons，已核实原始文件不含水印或作者署名。界面中的「巴黎双景」按钮载入这一组，题签预填「巴黎 · 两个时刻」。

|文件|作者|授权|来源|
|---|---|---|---|
|`assets/eiffel-dawn.jpg`|Tristan Nitot|CC BY-SA 3.0|[Eiffel tower at dawn horizontal](https://commons.wikimedia.org/wiki/File:Eiffel_tower_at_dawn_horizontal.jpg)|
|`assets/eiffel-night.jpg`|Getfunky Paris|CC BY 2.0|[Eiffel Tower and Pont Alexandre III at night](https://commons.wikimedia.org/wiki/File:Eiffel_Tower_and_Pont_Alexandre_III_at_night.jpg)|

两幅照片均以横向原图为底做了居中裁切和等比缩放，未做色彩处理或内容修改。按 CC 授权要求，公开使用含这两幅照片的合成作品时需保留作者署名与授权说明。

|文件|SHA-256|
|---|---|
|`assets/eiffel-dawn.jpg`|`1f262d5f72905aad14e1d79059b33df5265c92a25e271c3a96c36ac81a1bfbe9`|
|`assets/eiffel-night.jpg`|`67909f95a36c1c648c5d81a555706a4d46919d30e1543c9f415e0a9079627782`|

`docs/eiffel-pair.jpg` 是这组样片用「潮汐」机身导出的成品，导出尺寸 2048 × 2560。

> 埃菲尔铁塔的结构本身已进入公有领域，但其**夜间灯光照明**在法国被视为受保护的作品。`eiffel-night.jpg` 是蓝调时刻的常态照明，授权以 Commons 页面标注为准；若将夜景照片用于商业发行，建议先单独核对这一情形。

## 个人导入

自定义机身、照片和用户填写的题签只用于当前编辑会话。发布合成作品前请核对导入素材的使用权限，并检查画面和题签中是否有不希望公开的信息。
