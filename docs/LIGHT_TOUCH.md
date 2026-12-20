# 灯光大触区

[双屏试触](../examples/demos/light-reach.html) · [琥珀阅读灯](../examples/demos/amber-light.html) · [三页桌面](../examples/demos/amber.html) · [代码接口](../include/shore_light.h)

## 先试一次

在双屏试触中，两块 160 × 160 圆屏各有独立的 LVGL 灯光控件。先点右边的电源键，再拖动左边的亮度环。长条形电源键给出了大触区布局的视觉提示。两边都支持拖动色温条。按空格切换电源，左右调亮度，上下调色温。点「复位」还原最初状态。

![160 像素圆屏上可以独立操作的两盏灯](lamp-pair.png)

切换到 240 × 135 横屏，选择「夜间」查看预设键。大触区模式拉开相邻按钮的中心距离，给色温条和下方的预设键留出各自的操作空间。紧凑屏只在屏内显示开关、亮度环和色温条。切换到紧凑屏时，若此前选中的预设键不再显示，热区标记会回到电源键。

![240 × 135 横屏上的六个操作区域](lamp-wide.png)

## 以 38 mm 圆屏为例

切到 466 × 466 圆屏，点「实物尺寸」，输入有效直径 38 mm。参考边长设为 6 mm。每像素约 0.0815 mm，至少需要 74 px 的边长。

| 操作 | 标准布局 | 大触区 |
| --- | --- | --- |
| 灯光开关 | 67 px · 5.46 mm | 81 px · 6.61 mm |
| 亮度环 | 88 px · 7.18 mm | 88 px · 7.18 mm |
| 调节色温 | 69 px · 5.63 mm | 81 px · 6.61 mm |

![圆屏上开关、亮度和色温的物理尺寸对照](lamp-scale.png)

每个数字表示按下区域可以容纳的最大轴对齐正方形边长。范围来自 C 控件的按下判定。33 种预设中有 147 个可见热区，87 个边长增大，60 个不变。小于 32 px 的从 40 个降到 0 个。大触区会让原本没有动作的部分位置响应触摸，请在自己的模组上验证误触和滑动手感。自定义尺寸及桌面里的子容器要单独核对。

[33 屏像素对照表](../examples/data/light-layouts.csv) · [毫米数据](../examples/data/light-mm.csv) · [原尺寸 SVG](../examples/data/light-layouts.svg) · [显示尺寸假设与打印方法](SCALE.md)

## 保存和分享

1. 在[主模拟器](../sim/ShoreUI.html)点「灯光」→「试触对照」。点「应用大触区」回到主屏，只应用布局。也可以直接使用右侧开关。
2. 点「方案」→「保存可编辑方案」。灯光大触区使用方案版本 4。海岸页单独设置。切回灯光标准布局后再保存即可回到旧格式。[载入、撤销和版本说明](PROJECTS.md)
3. 用「导出互动演示」单独展示灯光。只有通过「体验触屏桌面」导出时才会带上其他页面及所选的传感器记录。分享前请核对导出范围。

[琥珀方案](../examples/projects/amber.shore.json)同时使用灯光和海岸大触区，含三组演示读数。独立灯光页仅包含本页设置和配色。换尺寸后无需重新启用布局。

## C 与 ESP32-S3

在 LVGL 线程里，或持有移植层锁时，按实例切换。

```c
#include "shore_light.h"
#include "shore_desk.h"

bool use_large_lamp(shore_light_t *lamp, bool enable)
{
    return shore_light_set_large_touch(lamp, enable);
}

bool use_large_desk_lamp(shore_desk_t *desk, bool enable)
{
    return desk && use_large_lamp(shore_desk_light(desk), enable);
}
```

- 新建控件默认为标准布局。`shore_light_large_touch(lamp)` 查询当前值。原配置结构不变。重复设置相同值返回成功。
- 传入空对象或在控件正处理按下手势时请求切换会返回 false。松手或取消触摸后可重试。切换不会改变开关、亮度和色温，也不会发送 `LV_EVENT_VALUE_CHANGED`。取消拖动保留此前已提交的值。
- 独立接入可用「接入代码」下载[圆屏 C 函数](../examples/profiles/amber-light.c)。将函数加入项目后调用 `open_light(parent)`。输出回调预留给应用自己的驱动。
- [板端示例](../examples/esp32s3/README.md)中，启用灯光或桌面后可选 `CONFIG_SHORE_LIGHT_LARGE_TOUCH`。要使用[琥珀桌面头文件](../examples/profiles/amber.h)，按桌面说明配置 `SHORE_DESK_LOCAL`。该文件已经启用两个页面的大触区，采用示例配色，使用时保留独立配色覆盖选项关闭。

[手机预览](lamp-mobile.png) · [灯光调节器说明](LIGHT.md) · [复测步骤](BUILD.md)
