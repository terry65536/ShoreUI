# 断采后保留真实时间

每 5 分钟采一次温度，如果 09:00 至 09:10 的三次采样失败，09:15 的读数仍应留在 09:15。ShoreUI 用斜纹标出缺测时段，折线在这里断开。选中其中一个时刻，屏幕显示「缺测」和时间。只有实际读数参与最低、平均和最高值计算。

![在 LVGL 上回看缺测时刻，逐次补回示例原值](gaps.webp)

[查看静态画面](gaps.png) · [返回仪表指南](METER.md) · [查看接口](../include/shore_meter.h)

## 在离线模拟器中试用

1. 打开 [ShoreUI.html](../sim/ShoreUI.html)，依次点「传感器」「导入 CSV」「缺测示例」。预览应显示每 5 分钟、共 48 条、缺测 4 条。
2. 点「应用记录」和「定位缺测」，会选中 09:00。可以直接拖动曲线，也可以点「下一处」逐条检查。条带上的深色块表示当前选择。
3. 点「补录」查看前后最近的有效读数。示例中 09:00 的原值是 20.1 °C。输入 `20.1`，确认后缺测数从 4 变为 3。真实采集时只填有依据的值，没有记录就保留空白。
4. 点「追加缺测」模拟下一次采样失败。「回到最新」会定位到最后一个时刻，即使该时刻没有读数。
5. 点「导出 CSV」保存当前窗口，或点「接入代码」复制带缺测标记的 C 函数。数据留在当前页面，关闭或刷新前请先导出。

<p><img src="gaps-round.png" width="208" alt="圆屏上的湿度缺测时间和统计">　<img src="gaps-wide.png" width="320" alt="横向窄屏的电压和缺测标记"></p>

## CSV 空值与漏行

[跨午夜示例](../examples/data/temperature-gaps.csv) 中漏掉了 23:50 和 23:55 两行，00:05 有时间但读数为空。导入时选择「5 分钟，补齐漏行」，预览会显示 7 条记录、3 条缺测。导出的文件会明确写出每个时刻，之后可按默认的「严格等间隔」重新导入。

```csv
time,value
23:40,-3.2
23:45,-1.8
23:50,
23:55,
00:00,0.0
00:05,
00:10,4.3
```

- 空值表示缺测。午夜的 `0.0` 是有效温度，参与统计。日期、时区、额外列、`NaN` 和科学计数法不在支持范围内。
- 默认从前两行推算固定间隔，后续各行必须保持相同间隔。如果整行丢失，请显式指定 1 至 15 分钟的采样间隔。只在首尾两个时间之间补出缺失的时刻。首尾本身缺测时，请写出带时间的空行。
- 输入至少两行数据，补齐后最多 96 个时刻。相邻输入行的时间须向前推进整数个间隔，且小于 12 小时。仅有时分无法区分日期，请按真实时间顺序提供单个不足一天的窗口。重复、未对齐或超长的记录会报错，当前数据保持不变。

## ESP32-S3 与 FreeRTOS

在 [板端示例](../examples/esp32s3/README.md) 中启用 `SHORE_METER_DEMO` 和 `SHORE_METER_GAPS`，即可查看合成温度中的单点缺测和连续缺测。板端支持触摸回看。手动补录窗口在浏览器中提供，固件接收延迟读数时可调用下方的 C 接口。

在 LVGL 线程或持有端口锁时调用。下面的例子用 5 分钟间隔演示三种写入，返回后选中补回的 23:55。

```c
#include "shore_meter.h"

shore_meter_t *gap_demo(lv_obj_t *parent)
{
    shore_meter_config_t cfg = SHORE_METER_DEFAULT;
    cfg.interval = 5;
    shore_meter_t *m = shore_meter_create(parent, &cfg);
    if (!m) return NULL;

    // 23:45 有读数，23:50 采样失败。00:00 到达时，自动保留 23:55。
    if (!shore_meter_push_at(m, 23 * 60 + 45, -18) ||
        !shore_meter_push_gap(m) ||
        !shore_meter_push_at(m, 0, 0) ||
        !shore_meter_fill_at(m, 23 * 60 + 55, -7) ||
        !shore_meter_select(m, 2)) {
        lv_obj_delete(shore_meter_object(m));
        return NULL;
    }
    return m;
}
```

| 采集情况 | 接口与行为 |
| --- | --- |
| 本次正常采样或明确失败 | `shore_meter_push(m, value)` 或 `shore_meter_push_gap(m)`，各推进一个间隔 |
| 收到带时间的有效数据 | `shore_meter_push_at(m, minute, value)`，首次写入设定时间，之后允许向前 1 至 95 个间隔，跨度小于 12 小时。跳过的时刻标为缺测 |
| 迟到的数据 | `shore_meter_fill_at(m, minute, value)`，只填仍在窗口中的指定缺测时刻，保留当前选择。已有值不会被覆盖 |
| 批量恢复 | `shore_meter_load_slots` 接受 1 至 96 项。空值用 `SHORE_METER_MISSING` 表示。原有 `shore_meter_load` 和 `shore_meter_push` 仍只接受正常量程内的值 |

`minute` 是当天分钟数，范围为 0 至 1439。数据窗口使用 96 个 `int16_t`，共 192 字节。缺测标记复用量程外的 `INT16_MIN`。超出窗口时最早的时刻被移出，包括缺测时刻。保存历史的应用应在进入组件前处理日期与时钟重置，跨日的迟到样本须先核对日期。长时间断开后可从新的起始时刻批量加载。

从采样任务向队列传递采集时刻、有效标志与原始值。由 LVGL 线程消费队列，避免持锁等待传感器。将采集时刻对齐到配置的采样周期，再传给控件。数据无效时接口返回 `false`，不移动时间轴。

`shore_meter_read` 在空窗口返回 `false`。有记录时，`count` 包含缺测，`valid_count` 只统计有效样本。选中的读数可能为 `SHORE_METER_MISSING`，请先检查再换算单位。全窗口缺测时，最低、平均和最高值也都是该标记。升级时请重新编译使用 `shore_reading_t` 的代码。

运行 `node tests/gaps.cjs` 可检查随包模拟器中的触摸、补录、统计值和 CSV 往返。[完整验证方法](BUILD.md)
