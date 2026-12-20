# 触摸刻度尺

用一个独立的 LVGL 对象设置带单位的数值。所有计算使用定点整数，不创建任务、定时器或外设驱动。控件可加入现有 LVGL 界面，由父对象管理生命周期。

| 场景 | 打开演示 | 下载后用于板端的配置 |
| --- | --- | --- |
| 目标温度，步长 0.5 °C | [横屏温度](../examples/demos/ruler.html) | [ruler.h](../examples/profiles/ruler.h) |
| 音频增益，步长 0.05 dB | [圆屏增益](../examples/demos/ruler-gain.html) | [ruler-gain.h](../examples/profiles/ruler-gain.h) |
| 转速，步长 100 rpm | [转速示例](../examples/demos/ruler-rpm.html) | [ruler-rpm.h](../examples/profiles/ruler-rpm.h) |

## 操作

- **精确输入**　点读数或按 Enter 打开[数字键盘](KEYPAD.md)。确认后才会应用新值。按 Esc 取消。

- **精调**　向左拖动刻度，数值增加。向右拖动，数值减小。松开时停在最近的一格。轻点可见的刻度也可以直接选中。
- **快速定位**　滑动底部两按钮之间的细横条，在整个范围内选值。目标位置仍会吸附到合法刻度。
- **一步调整**　点 − 或 +。浏览器可用方向键逐格调整，Home 和 End 直达两端。在输入框内编辑时，按键由输入框处理。
- **取消**　按住加减按钮后滑出按钮再松开，可取消这次点按。拖动开始后已发出的数值变化会保留。

![横屏温度刻度尺](ruler.png)

## 保存自己的设置

直接打开上表中任意 HTML。也可以在[模拟器](../sim/ShoreUI.html)中打开「方案」→「触摸刻度尺」，沿用当前屏幕尺寸和主题。编辑器提供 33 种预设，还会带入主模拟器中当前使用的自定义尺寸。

1. 选择温度、转速、增益、比例或通用数值。切换用途会载入该用途的预设。屏幕与主题可以另外切换。
2. 填最小值、最大值、步长和当前值，选择小数位，点「应用刻度」。步长必须为正且能等分整个范围，当前值必须落在合法刻度上。无效输入不会替换原有刻度。编辑未应用时导出按钮禁用。
3. 操作屏幕选好数值。「保存演示」会生成一个包含当前配置、界面和许可的 HTML。打开后可离线继续编辑。「还原」恢复打开文件时的配置。刻度设置不写回主模拟器的方案 JSON。
4. 「导出 C 头文件」会生成 `shore_ruler_local.h`。按[板端说明](../examples/esp32s3/README.md)启用 `SHORE_RULER_DEMO` 和 `SHORE_RULER_LOCAL`。示例记录调值事件，不控制实际设备。

![圆屏增益预览](ruler-round.png)

## C 接入

在 LVGL 线程或持有端口锁时调用。这里的 `-1230` 配合两位小数表示 −12.30 dB，步长 `5` 对应 0.05 dB。示例把当前值写入调用者提供的变量。这个变量需要比控件存活得更久。

```c
#include "shore_ruler.h"

static void gain_changed(lv_event_t *ev)
{
    shore_ruler_t *r = lv_event_get_user_data(ev);
    shore_ruler_config_t c;
    lv_obj_t *obj = shore_ruler_object(r);
    int32_t *raw = lv_obj_get_user_data(obj);
    if (raw && shore_ruler_read(r, &c))
        *raw = c.value;
}

shore_ruler_t *make_gain(lv_obj_t *parent, int32_t *raw)
{
    if (!raw) return NULL;
    const shore_ruler_config_t cfg = {
        SHORE_RECT, SHORE_DEEP, SHORE_RULER_GAIN,
        -4800, 600, 5, -1230, 2
    };
    shore_ruler_t *r = shore_ruler_create(parent, &cfg);
    if (!r) return NULL;
    *raw = cfg.value;
    lv_obj_t *obj = shore_ruler_object(r);
    lv_obj_set_user_data(obj, raw);
    lv_obj_add_event_cb(obj, gain_changed, LV_EVENT_VALUE_CHANGED, r);
    return r;
}
```

- `minimum`、`maximum` 和 `value` 是 −99999 至 99999 的整数，实际数值等于整数除以 10 的 `decimals` 次方。小数位数为 0、1 或 2。步长最多可等于整个跨度。模式决定标签和单位，应用负责定义合理的范围。
- `shore_ruler_valid` 检查配置。`shore_ruler_configure` 同时更新配置和当前值，无效时保持原状。`shore_ruler_set` 只接受范围内的整格数值。`shore_ruler_nudge` 按有符号步数移动，到达边界后停止。
- 用户触摸或 LVGL 方向键、Home、End 导致实际变化才发送 `LV_EVENT_VALUE_CHANGED`。主动调用设置函数不会发送事件。拖动期间可能收到多次事件，耗时操作可交给应用自己的任务处理。
- 默认填满父对象。可通过 `shore_ruler_object` 调用 LVGL 定位和尺寸接口。宽高各至少 128 像素，圆屏请使用正方形对象。尺寸变化会取消未完成的手势。上层中断触摸输入时可调用 `shore_ruler_cancel_touch`。删除对象或父对象后不再使用原句柄。

[公开接口](../include/shore_ruler.h) · [绘制与输入](../src/ruler.c) · [构建与验证](BUILD.md)
