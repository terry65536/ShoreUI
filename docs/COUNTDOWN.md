# 专注倒计时

如需一边计时一边查看传感器或调灯，可用[桌面倒计时](DESK_COUNTDOWN.md)。本页介绍独立组件。

[打开独立演示](../examples/demos/countdown.html) · [查看公开接口](../include/shore_countdown.h) · [ESP32-S3 示例](../examples/esp32s3/README.md)

选「5 秒」再点「开始」，就能看到完整的运行过程。到时表盘转为暖色并停在 00:00。组件不会自己启动下一次计时。

![圆屏表盘与离线设置](countdown.png)

## 触摸与按键

| 操作 | 效果 |
| --- | --- |
| 待机或结束时拖动外圈 | 从左下沿上方顺时针设为 1 到 60 分钟。松手确认，滑到圆心取消。 |
| 点中间按钮 | 开始、暂停或继续。结束后再次按下会从设定时长重新开始。 |
| 点左侧回箭头 | 停止并恢复最近一次设定的总时长。 |
| 点右侧加号 | 给设定时长和剩余时间加一分钟。总时长封顶 60 分钟。结束后加时会回到待机。 |
| 在模拟器输入分、秒 | 确认后可设为 1 秒到 60 分钟。运行和暂停时需先复位才能重设。 |

待机时外圈按 60 分钟标尺显示。开始后外圈表示剩余时间占本次总时长的比例，暂停时变成暖色。读数向上取整，最后一秒保持 00:01，实际剩余时间归零才显示 00:00。

横屏、竖屏和紧凑布局使用相同的输入逻辑。建议父对象宽高均不低于 128 像素，圆屏使用正方形区域。可在布局更新后调用 `shore_countdown_geometry` 取得相对组件左上角的圆心、半径、角度和三个按钮中心。

![240 × 135 横屏上的浅沙主题](countdown-wide.png)

## 模拟器与导出

从主模拟器的「方案 → 专注倒计时」打开，可沿用当前尺寸、内置主题以及可用的「方案」配色。关闭时保留原方案，计时会结束。独立页有 33 个尺寸预设。还可以[查看手机上的竖屏操作区](countdown-mobile.png)。

先点击表盘让它获得焦点。空格切换运行状态，R 复位，+ 加一分钟，左右键在待机时减加一分钟，Esc 取消未确认的输入。预览速度可选 1×、10× 或 60×。网页在后台可能暂停绘制，回到页面时按经过的时间补算。关闭页面后不会提醒。

- 「保存演示」生成可离线打开的单页文件，保存屏幕、配色和设定时长。重新打开后初始速度为 1×。
- 「导出 C 头文件」生成 `shore_countdown_local.h`。函数 `shore_countdown_from_project(parent, shape)` 取用所选配色与时长，尺寸和形状由设备传入。可对照[默认文件](../examples/profiles/countdown.h)。
- 两种导出都从待机状态开始，运行进度、预览速度和临时拖动不会写入设备配置。

## LVGL 接入

在 LVGL 线程或端口锁内调用。组件铺满传入的父对象，默认配置为深海主题、矩形、25 分钟。以下示例使用三分钟，直接响应一次到时事件。

```c
#include "shore_countdown.h"

static void finished(lv_event_t *event)
{
    lv_obj_t *label = lv_event_get_user_data(event);
    lv_label_set_text(label, "Done");
}

shore_countdown_t *add_focus(lv_obj_t *parent, lv_obj_t *status_label)
{
    if (!status_label)
        return NULL;
    shore_countdown_config_t cfg = SHORE_COUNTDOWN_DEFAULT;
    cfg.seconds = 180;
    shore_countdown_t *timer = shore_countdown_create(parent, &cfg);
    if (timer)
        lv_obj_add_event_cb(shore_countdown_object(timer), finished, LV_EVENT_READY, status_label);
    return timer;
}
```

将状态标签放在计时区域外，生命周期至少和计时器一样长。设置 `cfg.shape = SHORE_ROUND` 可使用圆屏。外部按钮可调用 `shore_countdown_action` 并传入 `SHORE_CD_TOGGLE`、`SHORE_CD_RESET` 或 `SHORE_CD_ADD_MINUTE`。

- `shore_countdown_read` 返回最近一次更新的快照。字段 `seconds` 表示总时长，`remaining_ms` 用毫秒表示余量。拖动时 `preview` 存放尚未确认的秒数，平时为零。
- `shore_countdown_set` 检查 1 到 3600 秒的范围。成功后停止并复位，不发送事件。传入无效值保持原状。
- 触摸确认和成功的按钮操作会发送 `LV_EVENT_VALUE_CHANGED`。自然结束只发一次 `LV_EVENT_READY`。事件回调可以删除对象，回调后不要再使用已释放的指针。
- `shore_countdown_palette` 按实例复制四个 RGB888 颜色，传入 `NULL` 恢复内置主题。`shore_countdown_theme` 切换内置主题并清除自定义配色。
- 触摸驱动丢失接触点时可调用 `shore_countdown_cancel_touch`。对象尺寸改变或收到 `LV_EVENT_PRESS_LOST` 也会取消未完成手势。

## 时基与资源

每个实例拥有一个 LVGL 定时器，仅运行时每 50 毫秒检查一次。读数按 LVGL 毫秒计数的无符号差值更新，可跨一次 32 位计数回绕。暂停或加时前会结算已过时间，屏幕刷新延迟不会逐帧累积。计时引起的重绘仅发生在显示秒数变化或结束时。删除父对象会一并释放计时器，无需新增 FreeRTOS 任务。

实际到时通知受 LVGL 调度间隔影响。该组件不保存掉电进度，也不负责从深睡眠唤醒设备。若设备睡眠期间 LVGL 时基停止，停走的部分不会计入倒计时。参见[验证命令](BUILD.md)。
