# 主题工坊

[暮湾三屏演示](../examples/demos/palette.html) · [杏仁三屏演示](../examples/demos/palette-sand.html) · [手机预览](palette-mobile.png) · [公开接口](../include/shore_palette.h)

打开演示或在[主模拟器](../sim/ShoreUI.html)中选择「方案」→「主题工坊」。每块屏独立运行 LVGL，配色同时应用到三块屏幕。默认左下是温度曲线，右下是圆屏刻度尺。

![暮湾主题，桌面、仪表和圆屏刻度尺](palette.png)

## 试用与保存

1. 拖动温度曲线选中一个时刻，再点刻度尺读数，输入两个数字。切换右侧的配色预设，观察选点和输入草稿是否保留。选中桌面中的卡片后，可点底部短条返回。
2. 点「主色」前的色块，使用 LVGL 取色盘。从色盘中心向外拖动会增加饱和度，滑动渐变条可调节亮度。下方四个色块对应当前的底色、文字、主色和标记。点「应用颜色」才会改动主题。也可直接输入六位 HEX 色值。
3. 在每块屏上方选择控件与尺寸。更换控件或尺寸只重置该屏。键盘操作请先点入相应屏幕，刻度尺支持方向键与 Enter，数字键盘用 Esc 退出，仪表可用左右方向键选点。
4. 如果配色对比偏低，可点「提升对比」。撤销和重做只作用于配色，最近 64 次配色修改可撤销。「还原」会重新载入打开演示时的配色和三屏布局。

| 文件 | 保存内容 |
| --- | --- |
| 保存配色 | `ShoreUI.palette.json`，只包含格式标识与四个颜色，适合在不同界面之间复用 |
| 保存演示 | 单个离线 HTML，保留配色、各屏尺寸和示例类型。重新打开时加载示例初始读数，不记录输入草稿、当前选点或临时页面 |
| 导出 C 头文件 | `shore_palette_local.h`，含常量 `shore_project_palette`，可交给任一支持配色的 C 控件 |

从主模拟器进入时，第一屏继承主屏尺寸，演示使用内置样本。编辑器不会改动原方案。只加载本地、最多 2 KiB 的 `shore-palette/1` 配色文件。载入失败时原配色保留。

[暮湾 JSON](../examples/profiles/palette.json) · [暮湾 C 配置](../examples/profiles/palette.h) · [杏仁 JSON](../examples/profiles/palette-sand.json) · [杏仁 C 配置](../examples/profiles/palette-sand.h)

![杏仁主题，三项总览、数字键盘与灯光](palette-sand.png)

## 在 LVGL 中使用

下面的函数给一个独立仪表设置「暮湾」配色。控件会复制颜色，局部变量可在函数结束后释放。所有对象操作在 LVGL 线程或移植层锁内执行。

```c
#include "shore_palette.h"

bool set_dusk(shore_meter_t *meter)
{
    const shore_palette_t colors = {
        0x171932, 0xF4F3FF, 0xA49DFF, 0xFFB882
    };
    return shore_meter_palette(meter, &colors);
}

bool restore_meter_theme(shore_meter_t *meter)
{
    return shore_meter_palette(meter, NULL);
}
```

四个字段按顺序为 `panel`、`text`、`accent` 和 `marker`。每个字段是一个 24 位 RGB 值，高字节必须为 0。主色用于曲线、刻度和操作按钮，标记色用于游标、提示和辅助强调。次要文字、卡片底色从底色和文字色混合得到。海岸插画、色盘纹理、色温渐变和验屏图保留各自原色。

| 控件 | 设置函数 | 作用范围 |
| --- | --- | --- |
| 桌面 | `shore_desk_palette` | 桌面、海岸、所有仪表、灯光、三项总览和同刻对照，后添加的仪表自动继承 |
| 海岸 | `shore_ui_palette` | 仪表面板和时间轴 |
| 独立曲线 | `shore_timeline_palette` | 曲线、网格和游标。设置或清除配色时重新设置线色与游标色 |
| 传感器 | `shore_meter_palette` | 读数、图标、曲线、精读和缺测提示 |
| 灯光 | `shore_light_palette` | 控制环和交互标记 |
| 刻度尺 | `shore_ruler_palette` | 包括正在编辑和稍后创建的键盘 |
| 独立键盘 | `shore_keypad_palette` | 数字、功能键、错误提示 |
| 取色盘 | `shore_picker_palette` | 面板与控件边缘，原有颜色和色位保持不变 |

传入无效色值时返回 false，当前界面不变。配色生效期间仍可切换内置主题。传入空配色指针会恢复控件当前的内置主题，设置颜色不会发送用户调值事件。桌面统一配色会覆盖其子页面已有的自定义颜色，若某个子页面需要单独配色，在桌面配色后设置即可。

[ESP32-S3 示例](../examples/esp32s3/README.md)支持把导出的头文件放在 `main/shore_palette_local.h` 并启用 `SHORE_PALETTE_LOCAL`。保留已有的同名文件。此设置不影响验屏图和触摸校准向导。

## 如何理解对比度提示

编辑器先将每个 RGB888 色值按 5、6、5 位截取，再用模拟器的位复制方式展开，计算线性化后的相对亮度。显示值为较亮一方亮度加 0.05 后，除以较暗一方亮度加 0.05 的结果。工坊采用文字 4.5 倍、主色和标记 3 倍作为设计参考。提升对比时保留底色，把未达目标的颜色逐步向黑色或白色调整，找到达到目标的量化颜色。

提示只比较三种原色与底色，没有逐项检测卡片叠色、半透明文字、抗锯齿或插画背景。实际清晰度还取决于字号、面板、背光与环境光。建议在目标屏幕上试读和试按。

[构建与复测](BUILD.md)
