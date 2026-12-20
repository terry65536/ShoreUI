# 温度、湿度与电压总览

打开[横屏演示](../examples/demos/sensors.html)。点温度卡片，拖动曲线，轻触屏幕底部的短横条。温度停在你选中的时刻，湿度和电压仍显示各自的最新值。再点一次短横条回到桌面。桌面上的仪表卡片显示上次查看的类型，点它可重新进入总览。

![横屏温度、湿度和电压](sensors.png)

长按任意一张卡片可进入[同刻对照](COMPARE.md)。在三项演示中也可以直接按 7。各通道分别回看的位置不会改变。

## 试用三套配置

| 场景 | 直接操作 | 载入模拟器 | ESP32-S3 示例头文件 |
| --- | --- | --- | --- |
| 480 × 320 横屏，查看最新值 | [白屿湾](../examples/demos/sensors.html) | [横屏 JSON](../examples/projects/sensors.shore.json) | [sensors.h](../examples/profiles/sensors.h) |
| 360 × 360 圆屏，三种采样间隔 | [松岬港](../examples/demos/sensors-round.html) | [圆屏 JSON](../examples/projects/sensors-round.shore.json) | [sensors-round.h](../examples/profiles/sensors-round.h) |
| 320 × 480 竖屏，午夜电压缺测 | [月牙岛](../examples/demos/sensors-midnight.html) | [竖屏 JSON](../examples/projects/sensors-midnight.shore.json) | [sensors-midnight.h](../examples/profiles/sensors-midnight.h) |

示例都是固定的模拟数据。每类最多保存 96 个采样点，可分别设置 1 至 15 分钟的采样间隔。温度按 0.1 °C、湿度按 0.1%、电压按 0.01 V 保存。三张卡片的时间可以不同。每张小图以自己的数值范围绘制，亮色柱是当前选择，缺测时显示短标记。

<p><img src="sensors-round.png" alt="圆屏回看不同时间的记录" width="310">　<img src="sensors-midnight.png" alt="竖屏显示午夜电压缺测" width="260"></p>

小屏会根据可用空间省略趋势、时间或状态标签。极端读数放不下单位时，点进详情查看。详情页支持拖动曲线、长按切换精读、轻点读数区回到最新。无样本时显示短横线，缺失的样本显示「缺测」，有效的零值保留为数字。

浏览器演示可用 0 或 Home 返回桌面，1 打开海岸，2 打开总览，3 打开灯光，4、5、6 直接打开温度、湿度、电压。「还原」恢复演示打开时的画面。真机界面使用模拟屏内的触摸操作。

## 导出自己的数据

1. 打开[离线模拟器](../sim/ShoreUI.html)，在「传感器」中分别调整记录或[导入 CSV](METER.md)。也可以通过「方案」→「载入 JSON」加载上表中的示例。
2. 点「方案」→「体验触屏桌面」。默认只有当前类型，点「三项总览」会重新载入打开桌面时的三组记录。试用操作不会写回原方案。
3. 核对底部的记录范围，再下载 HTML 或 C 头文件。**三项模式会包含三类传感器的全部历史，文件没有加密。** 切回单项后导出只包含当前类型。每次重新打开窗口都默认单项，JSON 仍按原格式保存三类记录。

![选择三项并核对包含的记录数](sensors-window.png)

## 配置开发板示例

在 [ESP32-S3 示例](../examples/esp32s3/README.md)的 **ShoreUI startup** 下打开 `SHORE_DESK_DEMO` 和 `SHORE_DESK_SENSORS`，可直接使用内置三项数据。需要自己的数据时，将导出的文件保存为 `examples/esp32s3/main/shore_desk_local.h` 并启用 `SHORE_DESK_LOCAL`。已有同名文件请先另存。此时头文件决定显示哪些记录，开发板配置决定实际屏幕方向、形状与触摸映射。

## 在自己的程序中更新读数

采集任务和界面分开运行、数据可能晚到或漏采时，优先用[采样队列与回放](FEED.md)。以下示例用于按顺序直接写仪表。同一个桌面启用采样队列后，请统一通过采样接口更新，避免两套写入方式打乱序号。

[桌面接口](../include/shore_desk.h)默认只创建一个仪表。调用 `shore_desk_add_sensor` 即可增添第二、第三类，也可以只加一种。每个仪表都有自己的记录缓冲和选中位置。重复添加同一类型或传入无效参数时返回 `NULL`，原有记录不变。

```c
#include "shore_desk.h"

shore_desk_t *open_sensors(lv_obj_t *parent, shore_shape_t shape)
{
    shore_desk_config_t cfg = SHORE_DESK_DEFAULT;
    cfg.coast.shape = shape;
    cfg.meter.first_minute = 9 * 60;
    cfg.meter.interval = 5;
    shore_desk_t *desk = shore_desk_create(parent, &cfg);
    if (!desk) return NULL;

    cfg.meter.quantity = SHORE_HUMIDITY;
    shore_meter_t *rh = shore_desk_add_sensor(desk, &cfg.meter);
    cfg.meter.quantity = SHORE_VOLTAGE;
    cfg.meter.interval = 10;
    shore_meter_t *volts = shore_desk_add_sensor(desk, &cfg.meter);
    if (!rh || !volts || !shore_desk_show(desk, SHORE_DESK_SENSORS)) {
        lv_obj_delete(shore_desk_object(desk));
        return NULL;
    }
    return desk;
}

bool add_sample(shore_desk_t *desk, shore_quantity_t kind, int value)
{
    shore_meter_t *m = shore_desk_sensor(desk, kind);
    if (!m) return false;
    bool ok = value == SHORE_METER_MISSING ? shore_meter_push_gap(m)
                                           : shore_meter_push(m, value);
    if (ok) shore_desk_refresh_sensor(desk, kind);
    return ok;
}
```

在 LVGL 线程里或持有端口锁时调用。采集任务可以将类型和读数通过 FreeRTOS 队列交给界面线程。按固定间隔调用 `add_sample(desk, SHORE_TEMPERATURE, 243)` 会追加 24.3 °C。第一次采样使用配置的起始时间，之后每次向前推进一个间隔。带时间戳或需要补录时，使用[缺测处理接口](GAPS.md)，成功后同样调用 `shore_desk_refresh_sensor`。

- 写入时通过 `shore_desk_sensor(desk, kind)` 指定类型。原有 `shore_desk_meter(desk)` 跟随当前选择，切页会改变它返回的句柄。
- `shore_desk_quantity` 返回上次选中的类型。调用 `shore_desk_open_sensor` 可从硬件按键直接打开指定仪表。用户切页会触发桌面对象的 `LV_EVENT_VALUE_CHANGED`，程序切页不发送此事件。
- 卡片更新只请求刷新其可见区域，打开详情时由仪表控件更新。所有仪表都由桌面管理，删除桌面前应停止传入数据，删除后不要继续使用任何关联句柄。

[测试与构建](BUILD.md) · [桌面手势](DESK.md) · [传感器接口](../include/shore_meter.h)
