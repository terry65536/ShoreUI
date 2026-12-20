# 触屏桌面

如需在切页后继续计时，可选用[桌面倒计时](DESK_COUNTDOWN.md)。默认桌面保持下文的三页布局。

打开[白屿湾桌面](../examples/demos/desk.html)，轻触海景进入潮汐页，或点温度、亮度卡片查看详情。点屏幕底部短横条或从横条向上滑动即可返回。模拟器和 ESP32-S3 共用 [desk.c](../src/desk.c) 中的 LVGL 组件。

![海岸桌面独立演示](desk-player.png)

## 三个可以直接打开的例子

| 演示 | 屏幕 | 试一试 |
| --- | --- | --- |
| [白屿湾的黄昏](../examples/demos/desk.html) | 480 × 320 横屏 | 点亮度卡片，关灯再返回。桌面显示「已关」，重新开灯恢复原有亮度 |
| [松岬港的夜晚](../examples/demos/desk-round.html) | 360 × 360 圆屏 | 点湿度卡片，沿曲线拖动，返回查看选中的读数 |
| [午夜缺测](../examples/demos/desk-log.html) | 480 × 320 横屏 | 点温度卡片看午夜缺口。轻点读数区回到最新，再返回桌面 |

演示需要支持 WebAssembly 的浏览器。可按数字键 1、2、3 切换详情，按 0 或 Home 回桌面。底部导航和「还原」属于浏览器演示工具。真机界面只包含模拟屏内的内容。示例数据为虚构值，灯光页面没有连接实际设备。

## 用自己的配置

1. 打开[模拟器](../sim/ShoreUI.html)。选择屏幕尺寸、海湾、时间、传感器类型和灯光设置。也可以直接载入[示例方案](../examples/projects/desk.shore.json)。
2. 点「方案」→「体验触屏桌面」。操作只影响试用窗口。需要调整导出内容时，关闭窗口，在主屏修改后重新打开。
3. 默认只带当前类型的历史。若需要一起查看温度、湿度和电压，请选[三项总览](SENSORS.md)。窗口底部会显示导出范围。
4. 点「导出 HTML」得到单文件演示，或点「下载 C 头文件」得到 `shore_desk_local.h`。两者都带有所选类型的整组历史读数，包含缺测和选中位置。文件没有加密。面板接线、校准和撤销记录不会写入这两种导出。

![在模拟器里试用桌面并下载代码](desk-window.png)

需要保留三类记录用于以后编辑时，请另外[保存 JSON](PROJECTS.md)。普通「导出互动演示」仍然只导出主屏当前的单页。

## 在 ESP32-S3 示例里使用

按[示例说明](../examples/esp32s3/README.md)配置屏幕和触摸。在 **ShoreUI startup** 打开 `SHORE_DESK_DEMO` 就能编译内置桌面。使用自己的设置时，把模拟器生成的头文件放入 `examples/esp32s3/main/`，再打开 `SHORE_DESK_LOCAL`。也可以使用[随附的头文件](../examples/profiles/desk-sunset.h)，保存为同一文件名。

头文件中的初始化函数根据传入的屏幕形状重新排版。固件沿用实际显示尺寸、触摸映射和板级引脚。海岸从设定时刻和动画第一帧开始，波浪与全景控件的临时进度不会写入 C 文件。示例只载入初始记录，真实数据可通过下方的仪表句柄追加。

<p><img src="desk-wide.png" alt="宽屏左右分区" width="536">　<img src="desk-tall.png" alt="竖屏上下排列" width="135"></p>

## 独立接入

在 LVGL 线程或持有端口锁时调用。下例使用内置配置，也可将创建调用替换为 `shore_desk_from_project(parent, shape)`，并包含自己的配置头文件。

```c
#include "shore_desk.h"

shore_desk_t *open_desk(lv_obj_t *parent, shore_shape_t shape)
{
    shore_desk_config_t cfg = SHORE_DESK_DEFAULT;
    cfg.coast.shape = shape;
    cfg.meter.interval = 5;
    shore_desk_t *desk = shore_desk_create(parent, &cfg);
    if (!desk) return NULL;
    const int16_t samples[] = {214, 219, SHORE_METER_MISSING, 236};
    if (!shore_meter_load_slots(shore_desk_meter(desk), 480, samples, 4)) {
        lv_obj_delete(shore_desk_object(desk));
        return NULL;
    }
    shore_desk_refresh(desk);
    return desk;
}
```

- 在父容器中创建一个桌面。最短边至少 128 像素，圆屏使用正方形父容器。桌面直接复用海岸的纹理和时钟，进入仪表或灯光时暂停海岸，返回继续。三个详情控件都保留在内存中。
- 桌面显示仪表当前选中的点，空间足够时会标出「回看」。小图展示选中位置附近最多 16 个采样点，缺测用淡色短点。完整时间、单位和统计可在详情中查看。
- 调用 `shore_desk_meter(desk)`、`shore_desk_light(desk)` 和 `shore_desk_coast(desk)` 取得已有控件。程序写入后调用 `shore_desk_refresh(desk)` 更新桌面卡片。实际采集任务可用 FreeRTOS 队列把数据交给 LVGL 线程。
- 要由硬件按键返回，可在 LVGL 线程内调用 `shore_desk_show(desk, SHORE_DESK_HOME)`。用户切页在桌面对象上发送 `LV_EVENT_VALUE_CHANGED`，用 `shore_desk_page(desk)` 查询。程序切页不会发出此事件。
- 触点丢失时调用 `shore_desk_cancel_touch(desk)`。页面对象由桌面管理，释放时删除 `shore_desk_object(desk)` 或其父容器，随后停止使用全部关联句柄。

![仪表详情底部的返回短横条](desk-return.png)

[完整接口](../include/shore_desk.h) · [验证方法](BUILD.md) · [仪表缺测处理](GAPS.md) · [调光状态与输出](LIGHT.md)
