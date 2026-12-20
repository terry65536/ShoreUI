# 滚轮调时

[横屏](../examples/demos/timewheel.html) · [竖屏](../examples/demos/timewheel-tall.html) · [方屏](../examples/demos/timewheel-square.html) · [圆屏](../examples/demos/timewheel-round.html) · [C 接口](../include/shore_timewheel.h) · [独立表单](../examples/timewheel/clock_form.h)

![三块真实 LVGL 画布同步编辑同一个时刻](timewheel-lab.png)

## 从海岸选择时刻

1. 在[主模拟器](../sim/ShoreUI.html)中点「滚轮调时」，也可在海岸画面长按倍速数字，如 60×。短按仍然切换速度。全景控件已隐藏时先轻触唤醒。
2. 左列是小时，右列是分钟。上下滑动任一列或点相邻数字。上滑增大数值，下滑减小数值。当前列带有短下划线。两列各自循环，将 23:59 的分钟加一会得到 23:00。需要到午夜时将小时也加一。
3. 点勾确认后，海岸暂停在所选分钟。点叉取消后，保留原来的时间和播放状态，编辑期间的耗时不会补入播放进度。编辑中的选择只保存在内存里。调时只改变虚构海岸的演示时间。
4. 用键盘时，左右键选列，上下键增减，Enter 确认，Escape 取消。单屏演示点「还原」回到起始设置。

「多屏预览」中可从任一海岸画面长按倍速，三块屏幕同步选择。确认只改变预览，关闭后主屏保留原设置。触屏桌面的海岸页也支持调时。离开该页会取消未确认的修改。

在[主题工坊](../examples/demos/palette.html)的示例下拉框选择「滚轮调时」，可同时预览底色、文字、当前列、分隔符和按键。全景插画保留原色。

![手机浏览器里的圆屏调时](timewheel-mobile.png)

## 嵌入自己的 LVGL 页面

在 LVGL 线程或持有移植层锁时操作。下例给专用父容器添加一个五分钟步长的表单。初始值为 07:30。挂载的父对象需至少为 128 × 128 像素，圆屏使用正方形区域。示例头文件位于 `examples/timewheel`，编译时把该目录加入头文件搜索路径。

```c
#include "clock_form.h"

static clock_form_t alarm_time = {.minute = 7 * 60 + 30};

bool show_time(lv_obj_t *parent)
{
    return clock_form_open(&alarm_time, parent, SHORE_RECT);
}

unsigned selected_minute(void)
{
    return alarm_time.minute;
}
```

- 每个表单各自持有一份状态，存储期要覆盖 LVGL 父对象的生命周期。只有确认会更新 `minute`。表单在确认或取消后隐藏，再次打开时复用现有对象。删除父容器后示例会清空控件指针。
- 独立使用 `shore_timewheel_create` 时，`minute` 取 0 至 1439，`step` 取 1 至 30 且整除 60。初始分钟和后续程序赋值都需对齐步长。非法配置会被拒绝。触摸与按键改变数值时发送 `LV_EVENT_VALUE_CHANGED`，确认和取消分别发送 `LV_EVENT_READY`、`LV_EVENT_CANCEL`。应用负责提交数据及关闭页面。程序赋值不发送上述事件。
- `shore_timewheel_geometry` 返回相对控件左上角的两列数字中心、行距和按钮中心。创建或改变尺寸后，先让 LVGL 完成布局。输入中断时可调用 `shore_timewheel_cancel_touch`，已选中的草稿值保留。通过 `shore_timewheel_palette` 单独设置配色，传入空指针恢复内置主题。
- 已有海岸组件可调用 `shore_edit_time(ui)` 按需打开，`shore_time_editor(ui)` 返回仅在编辑时有效的借用句柄，`shore_finish_time(ui, true)` 提交，传入 `false` 取消。请保留借用对象的父子关系和生命周期。通过 `shore_set` 写入完全相同的配置不会关闭滚轮，写入变化的配置会取消编辑并使用新设置。
- 滚轮没有后台任务或常驻刷新定时器。拖动每跨约半个行距调整一格。对齐后只在数值改变时重绘相应列，按键反馈、切换列和切换主题也会引起重绘。

[复测方法](BUILD.md) · [ESP32-S3 示例](../examples/esp32s3/README.md)
