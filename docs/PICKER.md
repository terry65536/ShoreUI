# 触摸取色盘

[打开横屏演示](../examples/demos/picker.html) · [打开圆屏演示](../examples/demos/picker-round.html) · [手机截图](picker-mobile.png) · [公开接口](../include/shore_picker.h)

在[离线模拟器](../sim/ShoreUI.html)点「方案」里的「触摸取色盘」，也可以单独打开演示。编辑器沿用主屏的尺寸与主题。关闭时主方案保持原样，想保留新配色可先保存演示或导出 C 头文件。

![横屏调色与两种颜色格式](picker.png)

## 试一次取色

1. 在色盘上拖动。右侧是红色，顺时针经过黄色、绿色、青色、蓝色和品红。向外增加饱和度，中心为灰阶。色盘始终展示最高亮度下的颜色，调暗后仍能看清色相。
2. 拖动渐变条改变亮度。试着在 HEX 框输入 `#0A46F3` 后按 Enter，查看 RGB888 原色和屏幕的 RGB565 近似色。HEX 只接受六个十六进制数字，可带开头的井号。聚焦输入框时按 Esc 恢复当前读数。
3. 轻点四个色块中的任意一个即可取回该颜色。按住色块至少 650 毫秒再松手，把当前色存入该位置。移出色块会取消本次保存。也可以点「存入色板」后在侧栏选位置。
4. 画面获得焦点时，方向键左右改变色相，上下调亮度，加减键调整饱和度，数字 1 至 4 取回常用色。按钮「还原」恢复打开页面时的设置，包括四个色块。

## 在 LVGL 中使用

控件默认填满父对象。宽和高各至少 128 像素，圆屏用正方形对象。使用 LVGL 9.6 的软件绘制时，保留 RGB565、RGB565A8 和复杂绘制支持。示例使用原生 RGB565 帧缓冲区。面板总线上是否交换字节由显示驱动处理。

```c
#include "shore_picker.h"

static void color_changed(lv_event_t *ev)
{
    shore_picker_t *picker = lv_event_get_user_data(ev);
    shore_picker_config_t cfg;
    shore_swatch_t *last = lv_obj_get_user_data(shore_picker_object(picker));
    if (last && shore_picker_read(picker, &cfg))
        shore_hsv_color(cfg.hsv, last);
}

shore_picker_t *make_color_picker(lv_obj_t *parent, shore_swatch_t *last)
{
    if (!last)
        return NULL;
    shore_picker_config_t cfg = SHORE_PICKER_DEFAULT;
    cfg.theme = SHORE_DEEP;
    cfg.shape = SHORE_RECT;
    shore_picker_t *picker = shore_picker_create(parent, &cfg);
    if (!picker)
        return NULL;
    shore_hsv_color(cfg.hsv, last);
    lv_obj_t *obj = shore_picker_object(picker);
    lv_obj_set_user_data(obj, last);
    lv_obj_add_event_cb(obj, color_changed, LV_EVENT_VALUE_CHANGED, picker);
    return picker;
}
```

`last` 应在控件存活期间保持有效。父对象删除后句柄失效。控件操作在 LVGL 线程或移植层锁内完成。若交给另一个 FreeRTOS 任务处理，建议通过队列按值传递最新颜色，避免在拖动回调中阻塞。

| 接口或事件 | 含义 |
| --- | --- |
| `shore_picker_read`、`shore_picker_configure` | 读取或整体替换屏幕形状、主题、HSV 与四个常用色。校验失败保留原配置 |
| `shore_picker_set`、`shore_picker_set_rgb` | 按 HSV 或 24 位 RGB 设置当前颜色。灰阶 RGB 沿用上一次色相 |
| `shore_picker_store`、`shore_picker_recall` | 用下标 0 至 3 存取常用色，色位存储 RGB888，不保存灰色的色相信息 |
| `shore_picker_geometry` | 布局更新后读取色盘中心、半径、滑条端点及色块的对象内坐标 |
| `shore_picker_cancel_touch` | 取消当次按压，已发生的颜色变化保留 |
| `LV_EVENT_VALUE_CHANGED` | 用户操作导致 HSV 发生变化。相邻 HSV 可能量化为同一个 RGB565 值 |
| `LV_EVENT_READY` | 用户长按松手后实际修改了色位。参数是指向 unsigned 下标的临时指针，只在回调期间有效 |

程序主动更新不发送以上事件。按住色盘或亮度条拖出边缘时读数会限制在有效区间。触点离开常用色后再移回，也不会意外存色。控件没有后台任务或定时器。色盘纹理为 128×128 RGB565 加透明度，静态占用 49,152 字节，多实例共用。绘图缓冲、控件状态与字体另计。

## 定点数与导出

- 色相单位为 0.1°，范围为 0 至 3599。饱和度和亮度单位为 0.1%，范围为 0 至 1000。独立换算函数 `shore_hsv_from_rgb` 和 `shore_hsv_color` 使用整数，无需创建控件。
- `shore_swatch_t.rgb` 是 `0xRRGGBB`，`rgb565` 使用红色高 5 位、绿色高 6 位和蓝色高 5 位拼成一个 16 位数。右侧预览将各通道重新展开到 8 位，屏幕实际显色还受面板与背光影响。
- 「保存演示」导出可离线操作的单个 HTML。「导出 C 头文件」保存当前主题、HSV 与色板。调用 `shore_picker_from_project(parent, shape)` 时传入目标屏幕形状。控件自动按容器尺寸重新布局。
- [板端示例](../examples/esp32s3/README.md)开启 `SHORE_PICKER_DEMO`。自定义色板可使用导出的 `main/shore_picker_local.h`，并开启 `SHORE_PICKER_LOCAL`。板端长按保存只改变 RAM 中的颜色，重启会回到编译时的配置。

[横屏头文件](../examples/profiles/picker.h) · [圆屏头文件](../examples/profiles/picker-round.h) · [构建和验证](BUILD.md)
