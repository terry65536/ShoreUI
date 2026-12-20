# 同刻对照

在一条时间轴上查看两种或三种传感器的历史读数。曲线从上到下依次为温度、湿度和电压，未注册的类型会略去。每行按自己的有效数值范围绘制，不能根据曲线的垂直位置比较不同单位的大小。

## 试一试

| 场景 | 互动演示 | 载入模拟器 | ESP32-S3 配置 |
| --- | --- | --- | --- |
| 480 × 320，温湿度与电压 | [白屿湾晨间记录](../examples/demos/compare.html) | [横屏方案](../examples/projects/compare.shore.json) | [compare.h](../examples/profiles/compare.h) |
| 360 × 360，跨日与不同采样间隔 | [松岬港午夜记录](../examples/demos/compare-overnight.html) | [圆屏方案](../examples/projects/compare-overnight.shore.json) | [compare-overnight.h](../examples/profiles/compare-overnight.h) |

两套示例均为模拟数据。打开横屏演示，拖动任意一行的曲线到 07:50。此时温度是 21.2 °C，电压是 3.37 V，湿度标为「缺测」。再到 07:55，湿度恢复为 63.9 %。

![横屏同刻对照](compare.png)

打开圆屏演示，点左箭头从 01:00 退到 00:55，湿度位置显示短横线。再点一次到 00:54，此时只有湿度有记录。这个例子里温度和电压每五分钟采一次，湿度每六分钟采一次。电压从次日 00:00 开始。

![次日开始记录电压的圆屏演示](compare-overnight.png)

- 在[总览](SENSORS.md)长按一张卡片即可进入。轻点仍会打开单项详情。轻点对照页底部短横条返回总览。
- 拖动曲线吸附到最接近的采样时刻。顶部箭头每次前进或后退一个时刻。多路同时采样只停一次。点中央时间或前进到末尾即可跟随最新值。
- 空缺有两种。短横线代表该通道在这个时刻没有保留的采样点。「缺测」代表有采样位置但读数缺失，图上用断线与短标记表示。数字 0 会正常显示。曲线仅连接相邻有效读数，游标不会使用插值得到的数值。
- 独立演示中按 7 打开对照，左右方向键逐点移动，End 回到最新，2 回到三项总览。点「采样回放」可[逐组加入新数据](FEED.md)。回看时保持所选时刻，原有单项详情的选中点和精读状态互不影响。

## 导出和跨日设置

在[离线模拟器](../sim/ShoreUI.html)中选择「方案」→「体验触屏桌面」→「同刻对照」。这会把三项历史都包含在导出的 HTML 与 C 头文件中。仅需一项记录时，选择单项导出。模拟器以外的 C 程序可以只注册两种传感器。

同一通道从 23:55 递增到 00:00 会自动跨日。若一条记录的**首个采样点**本来就属于次日，请在下方「首条记录在次日」勾选对应通道。勾选会重新初始化预览。日期选择写入本次导出的 HTML 和 C 文件，原有的方案 JSON 格式保持不变。重新载入上表的圆屏 JSON 时需再次勾选「电压」。

将所选配置接入[开发板示例](../examples/esp32s3/README.md)时，使用 `SHORE_DESK_DEMO` 与 `SHORE_DESK_LOCAL`。保留已有本地配置，再把所选头文件放到 `examples/esp32s3/main/shore_desk_local.h`。也可以直接运行内置三项总览，通过长按进入。

## C 接口

以下调用在 LVGL 线程或端口锁内执行。先[创建桌面并注册两到三路仪表](SENSORS.md)。下例假定电压首条记录确实比温湿度晚一天开始。

```c
#include "shore_desk.h"

bool open_overnight(shore_desk_t *desk)
{
    shore_meter_t *v = shore_desk_sensor(desk, SHORE_VOLTAGE);
    if (!v) return false;
    shore_meter_set_day(v, 1);
    shore_desk_compare_latest(desk);
    shore_desk_refresh_sensor(desk, SHORE_VOLTAGE);
    return shore_desk_show(desk, SHORE_DESK_COMPARE);
}

bool temperature_at_cursor(shore_desk_t *desk, int16_t *tenths)
{
    shore_comparison_t r;
    if (!tenths || !shore_desk_compare_read(desk, &r)) return false;
    if (!(r.scheduled & (1u << SHORE_TEMPERATURE))) return false;
    if (r.value[SHORE_TEMPERATURE] == SHORE_METER_MISSING) return false;
    *tenths = r.value[SHORE_TEMPERATURE];
    return true;
}
```

- `shore_meter_set_day(m, day)` 设置最旧保留位置的日号。新建或成功载入历史后日号从零开始，追加时按实际间隔推进。各通道使用相同的日期原点。重新载入后如有需要再设置日号。不要在每次采样时重置日号。
- `shore_desk_compare_read(desk, &r)` 在少于两个仪表或所有通道均为空时返回 false。否则 `r.first`、`r.time`、`r.last` 为相对原点的累计分钟数。用 `r.time / 1440` 得到日号，`r.time % 1440` 得到当天分钟。位掩码 `installed` 和 `scheduled` 分别标识已注册和恰好有该时刻采样位置的类型。
- `shore_desk_compare_seek(desk, 1455)` 定位到次日 00:15 附近，等距时选较早的时刻。`shore_desk_compare_step(desk, -1)` 后退一个位置，传入 1 则前进。到边界或方向无效时返回 false。`shore_desk_compare_latest(desk)` 恢复跟随。程序调用不会触发页面导航事件。
- 数据源仍是各仪表最多 96 个位置的环形缓冲。只对照距最新点不足 1440 分钟的位置，避免在一屏出现两天的同名时刻。选中点被挤出窗口后会显示最近仍可用的时间。直接写仪表后调用 `shore_desk_refresh_sensor`，使用 `shore_feed_apply` 时会自动刷新。对照页的三行共用横轴，任一通道写入都可能改变全部曲线的位置。

[公开接口](../include/shore_desk.h) · [绘制与时间对齐实现](../src/compare.c) · [构建和测试](BUILD.md)
