# 精确输入

打开[离线数字键盘](../examples/demos/keypad.html)，试着把增益从 −12.30 dB 改成 −7.45 dB。依次点 **±、7、小数点、4、5、确定**。每格为 0.05 dB，若最后一位误按成 3，确定键会变灰。退格改为 5 即可。整个过程可离线完成。

![横屏增益输入](keypad.png)

## 触摸与按键

- 点刻度尺读数或按 Enter 打开。初值处于选中状态，输入首位会替换它。直接退格可在原值末尾修改。输入中用 ± 切换符号，也可先按负号再输入数字。
- 右侧从上到下是退格、清空、取消、确定。紧凑布局用图标表示。按下后移出键区再松开会放弃这次按键。触摸被系统取消时调用 `shore_keypad_cancel_touch`，草稿仍在。
- 小数位为 0 时禁用小数点，最小值非负时禁用 ±。未完成、越界、步长不符的输入都不能确认。多输数字、重复小数点或使用不允许的符号后，请退格修正或清空。不会把越界值自动截到端点，也不会自动取整。
- 电脑可用数字键、加减号、小数点、Backspace、Delete、Esc 和 Enter。修改侧栏配置后先点「应用刻度」。输入期间导出按钮暂停使用。确认后保存的独立 HTML 和 C 头文件只记录已接受的读数。
- [手机圆屏预览](keypad-mobile.png)展示了小屏布局。对象宽高各至少 128 像素，圆形对象用相等的宽高。实际触点大小还取决于面板尺寸与像素密度，小表盘建议先用真机试按。

## 独立用于 LVGL

在 LVGL 线程或持有移植层锁时调用。下例保存百分之一 dB 为单位的增益，`gain` 指向的变量应在控件存活期间保持有效。

```c
#include "shore_keypad.h"

static void store_gain(lv_event_t *ev)
{
    int32_t *gain = lv_event_get_user_data(ev);
    const int32_t *next = lv_event_get_param(ev);
    if (gain && next)
        *gain = *next;
}

shore_keypad_t *make_gain_pad(lv_obj_t *parent, int32_t *gain)
{
    const shore_ruler_config_t cfg = {
        SHORE_RECT, SHORE_DEEP, SHORE_RULER_GAIN,
        -4800, 600, 5, -1230, 2
    };
    if (!gain)
        return NULL;
    shore_keypad_t *pad = shore_keypad_create(parent, &cfg);
    if (pad) {
        *gain = cfg.value;
        lv_obj_add_event_cb(shore_keypad_object(pad), store_gain, LV_EVENT_READY, gain);
    }
    return pad;
}
```

键盘共用[刻度尺的配置](RULER.md)，步长从最小值起算。默认填满父对象，所有按键由一个 LVGL 对象绘制，不增加定时器或任务。删除父对象后句柄失效。

| 接口或事件 | 行为 |
| --- | --- |
| `shore_keypad_begin` | 载入新配置并选中初始值。无效配置返回 false，保留旧草稿 |
| `shore_keypad_read` | 返回草稿字符串、状态和选中标记。只有 `SHORE_ENTRY_VALID` 的整数值可用于提交 |
| `shore_keypad_press` | 传入 ASCII 数字、符号或 LVGL 按键码。返回值表示是否处理，确认结果以事件为准 |
| `shore_keypad_area` | 布局更新后查询对象内的按键矩形，两端均含。禁用键或不存在的键返回 false |
| `LV_EVENT_READY` | 确认时提供指向定点整数的临时指针。回调内复制值，跨任务传递时按值入队 |
| `LV_EVENT_CANCEL` | 取消时恢复上次接受的值。独立键盘保持可见，可由应用决定是否关闭 |

## 与刻度尺组合

调用 `shore_ruler_edit` 打开，第一次使用时才创建子对象。后续重复使用同一个键盘。`shore_ruler_keypad` 只在编辑期间返回借用的句柄，可读取状态或转发按键，请勿单独删除或重新配置它。

确认时仅当读数确实改变，刻度尺才发一次 `LV_EVENT_VALUE_CHANGED`。取消或点回相同数值不触发调值事件。`shore_ruler_cancel_edit` 安静丢弃草稿。有效的程序设置、配置更新或实际移动的 `shore_ruler_nudge` 会结束编辑，避免旧草稿覆盖新值。

在 [ESP32-S3 示例](../examples/esp32s3/README.md) 中启用 `SHORE_RULER_DEMO`，再按需打开 `SHORE_KEYPAD_START`。示例只记录读数，不控制外设。

[公开接口](../include/shore_keypad.h) · [组件源码](../src/keypad.c) · [验证方法](BUILD.md)
