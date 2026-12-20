# 灯光调节器

[离线模拟器](../sim/ShoreUI.html) · [头文件](../include/shore_light.h) · [实现](../src/light.c) · [ESP32-S3 示例](../examples/esp32s3/README.md)

点模拟屏下方的「灯光」。沿外环拖动，观察亮度数字和右侧输出条。再拖动下方或右侧的色温条，观察两路输出如何重新分配。点「多屏预览」可在不同尺寸上同时试用。关闭多屏后，主屏仍保留原设置。

![阅读预设在横屏、长竖屏与圆屏上的同一状态](light.png)

小屏上可选择[灯光大触区](LIGHT_TOUCH.md)，也可直接打开[双屏试触](../examples/demos/light-reach.html)。此设置独立于海岸页。

## 操作

| 位置 | 手势 | 效果 |
| --- | --- | --- |
| 外环 | 点按，或沿弧线拖动 | 亮度由左下端的 1% 顺时针增加至右下端的 100%。跨过底部缺口不会从一端跳到另一端 |
| 电源图标 | 点按后松手 | 关闭时保留亮度和色温，两路输出归零。再次点按恢复输出 |
| 渐变条 | 点按或横拖 | 2700 至 6500 K，步长 100 K。左端为暖光，右端为冷光 |
| 夜灯 / 阅读 / 日光 | 点按场景键 | 分别设为 18% / 2700 K、68% / 4000 K、96% / 6000 K，同时开灯 |

旋转或拖动期间，变化会立即提交。取消触摸时保留已经提交的值。电源和场景键在松手时才生效，按住后移开可取消。关灯时也能预调参数，输出仍为零。模拟器中让屏幕获得焦点后，按左右方向键每次移动 1%，按上下方向键调整 100 K，空格开关。

## 怎样适配尺寸

- 最小显示区域为 128 × 128 像素。横屏宽度至少 216 像素且宽高比不小于 1.3 时左右分栏。长竖屏高宽比不小于 1.3 时上下排列。
- 其余矩形屏和所有圆屏使用紧凑布局，保留外环、电源及色温条，隐藏场景键。可从模拟器侧栏或代码设置相同参数。圆屏需正方形父容器，圆形裁切由屏幕或外层容器完成。
- 控件按父容器的可用空间布局。浏览器使用与固件相同的 LVGL 绘制和触摸代码。触控映射需要在具体面板上[单独校准](TOUCH.md)。

![128 像素圆屏上的夜灯](light-128.png)

## 接入已有 LVGL 页面

以下代码来自模拟器的「接入代码」，选择了浅沙配色和圆形夜灯。矩形屏请将 `SHORE_ROUND` 改成 `SHORE_RECT`。

```c
#include "shore_light.h"

static void output(shore_light_t *lamp)
{
    shore_light_state_t state;
    shore_light_mix_t mix;
    if (shore_light_read(lamp, &state) && shore_light_mix(state, 1023, &mix)) {
        /* Pass mix.warm and mix.cool to your driver here. */
    }
}

static void changed(lv_event_t *event)
{
    output(lv_event_get_user_data(event));
}

shore_light_t *open_light(lv_obj_t *parent)
{
    shore_light_config_t cfg = SHORE_LIGHT_DEFAULT;
    cfg.shape = SHORE_ROUND;
    cfg.theme = SHORE_SAND;
    cfg.state = (shore_light_state_t){18, 2700, true};
    shore_light_t *lamp = shore_light_create(parent, &cfg);
    if (lamp) {
        lv_obj_add_event_cb(shore_light_object(lamp), changed, LV_EVENT_VALUE_CHANGED, lamp);
        output(lamp);
    }
    return lamp;
}
```

在 LVGL 线程内调用 `open_light(lv_screen_active())`。返回空指针表示初始化失败。父对象负责销毁子控件，也可用 `lv_obj_delete(shore_light_object(lamp))` 单独释放。销毁后请停止使用原句柄。

- `shore_light_read` 读取亮度、开尔文值和开关。只有触摸改变状态才发送 `LV_EVENT_VALUE_CHANGED`，同一值不会重复通知。
- `shore_light_set` 用程序更新状态，无回调。若外部指令同时需要改变输出，请在成功后调用上面的 `output(lamp)`。传入非法亮度、色温或步长时保留原状态。将较宽的输入转为结构体成员前应先检查范围。
- `shore_light_theme` 可切换三种面板配色。触控中断或总线异常时调用 `shore_light_cancel_touch`，忽略当前触点直至释放。
- 使用 `esp_lvgl_port` 时，控件创建和外部任务更新应在 LVGL 任务中执行，或在取得端口锁后执行。耗时的驱动操作可把计算好的 `shore_light_mix_t` 按值交给工作任务。不要把控件指针交给不持锁的任务。

## 输出值的含义

`shore_light_mix(state, full_scale, &mix)` 是纯整数换算。满量程可选 1 至 65535，例如 8 位取 255，10 位取 1023。输入无效时返回 `false`，保持输出参数原值。开灯时先将总量四舍五入到整数，再按色温的相对位置分配冷光，暖光取余量。

| 10 位示例 | 暖光 | 冷光 | 合计 |
| --- | ---: | ---: | ---: |
| 阅读，68%，4000 K | 458 | 238 | 696 |
| 满亮，2700 K | 1023 | 0 | 1023 |
| 满亮，6500 K | 0 | 1023 | 1023 |
| 关灯 | 0 | 0 | 0 |

色温与通道比例采用演示用的线性关系。实际灯具的色温、亮度和驱动范围需要结合器件标定。示例不发送 PWM，不改变屏幕背光设置。

## 在示例工程中启用

在 **ShoreUI startup** 选择 `SHORE_LIGHT_DEMO`。若已启用独立验屏，请先将面板配置的 `SHORE_LCD_TEST` 设为 0。灯光模式和传感器演示互斥。示例在 LVGL 任务中创建控件，使用串口日志输出起始状态和触摸后的两路数值。初始设置为阅读模式。

[测试命令](BUILD.md) · [触控和分块渲染测试](../tests/light.cjs) · [浏览器测试](../tests/light.py)
