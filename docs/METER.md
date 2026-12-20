# 传感器仪表

[打开离线模拟器](../sim/ShoreUI.html) 后，点屏幕下方的「传感器」。这里可以用真实记录检查布局和触摸，也可以先试随库提供的模拟数据。温度、湿度、电压各自保存一份记录，切换类型时互不覆盖。

![拖动曲线回看、追加温度样本、回到最新值，切换湿度和电压](meter.webp)

## 用一组记录试手

1. 选「温度」，点「导入 CSV」，选择 [跨午夜温度示例](../examples/data/temperature.csv)，或者直接粘贴下面这段内容。点击「应用记录」。
2. 拖动曲线到 23:55，仪表显示 −1.8 °C。追加 3.1 后，所选读数仍停在 23:55。点读数区或「回到最新」，会看到刚追加的值。使用下方五行数据时，追加时间是 00:15。
3. 切换圆屏或竖屏，检查数字、单位和时间。屏幕获得焦点后，左右方向键每次移动一个样本，Home 和 End 分别定位到最早和最新。按 T 轮换配色。
4. 点「导出 CSV」保存这组记录。点右上角「接入代码」，可以复制包含整数样本、起始时刻、间隔、配色、屏幕形状和选中位置的 C 函数。

```csv
time,value
23:50,-3.2
23:55,-1.8
00:00,0.0
00:05,2.6
00:10,4.3
```

文件、输入和样本只在当前页面内处理，刷新或关闭页面会丢失未导出的编辑。新导入的数据通过完整校验后才会替换当前类型的记录。切回海岸不会清空仪表数据。海岸的「刷新对比」仅用于原有动画。

![桌面离线模拟器及温度曲线](meter.png)

## 数据约定

采集失败时保留时间，数值列留空。丢失整行时，请在导入框指定采样间隔。曲线会断开并标记缺测，统计只计算有效值。点「定位缺测」可以逐个检查和补录。详见 [缺测处理与跨午夜示例](GAPS.md)。

| 类型 | CSV 的单位和范围 | C 接口使用的单位 | 示例 |
| --- | --- | --- | --- |
| `SHORE_TEMPERATURE` | −999.9 至 999.9 °C | 0.1 °C | [温度](../examples/data/temperature.csv) |
| `SHORE_HUMIDITY` | 0.0 至 100.0 % | 0.1 % | [湿度](../examples/data/humidity.csv) |
| `SHORE_VOLTAGE` | 0.00 至 99.99 V | 0.01 V | [电压](../examples/data/voltage.csv) |

- 支持 UTF-8 的两列文本，文件上限 16 KiB。时间使用两位小时和分钟，英文逗号分隔，数值用小数点，不带单位。可省略表头。暂不接受引号、科学计数法、日期或额外列。
- 导入 2 至 96 条读数，时间按固定的 1 至 15 分钟间隔递增。可跨一次午夜。时间没有时区或日期，不能区分多天数据。首尾时间标注和选中时间按分钟显示，中间刻度四舍五入到分钟。
- 读数列出当前窗口的最低、平均、最高值。平均值按最小单位四舍五入，恰好半个单位时远离零。曲线按当前窗口的高低值自适应，恒定值画在中线。回看时选择实际样本，不会生成虚构的中间读数。
- 在长横屏上，读数与曲线左右分栏。直径小于 220 像素的圆屏隐藏底部统计值，读数和回看仍可用。推荐每边至少 128 像素。紧凑布局会缩短状态标签，指示点和时间保留。圆形裁切仍由面板或外层容器负责。

<p><img src="meter-round.png" height="212" alt="圆屏湿度回看">　<img src="meter-voltage.png" height="250" alt="竖屏电压"></p>

## 接入已有 LVGL 工程

添加 [shore_meter.h](../include/shore_meter.h)。组件自带数据窗口和绘制逻辑，可以直接创建，不需要创建海岸界面。下面的函数在 LVGL 线程中调用，输入的数组会复制到组件内部。

```c
#include "shore_meter.h"

shore_meter_t *open_temperature(lv_obj_t *parent)
{
    shore_meter_config_t cfg = SHORE_METER_DEFAULT;
    cfg.interval = 5;
    static const int16_t samples[] = {-32, -18, 0, 26, 43};
    shore_meter_t *m = shore_meter_create(parent, &cfg);
    if (!m) return NULL;
    if (!shore_meter_load(m, 23 * 60 + 50, samples, 5)) {
        lv_obj_delete(shore_meter_object(m));
        return NULL;
    }
    return m;
}
```

- 新建控件为空，显示短横线。直接调用 `shore_meter_push(m, 238)` 即可追加 23.8 °C。首次使用 `push` 时，起始时刻取 `cfg.first_minute`。也可用 `shore_meter_load` 一次加载 1 至 96 条，首个参数后的时刻是当天分钟数。相邻读数相隔 `cfg.interval` 分钟，由应用负责按时采样。数据无效时返回 false 并保留旧记录。
- 第 97 次写入会移出最早的读数。正在回看的样本会保持选中，直到它被移出，再选中窗口内最早的读数。选择末尾或调用 `shore_meter_latest` 恢复跟随。
- `shore_meter_read` 返回选中样本、时刻、从零开始的下标和整个窗口的统计值。空窗口返回 false。调用 `shore_meter_select` 或追加数据不发事件。触摸切换样本会在 `shore_meter_object(m)` 上发送 `LV_EVENT_VALUE_CHANGED`。
- 96 个 `int16_t` 占用 192 字节，此外还有对象状态、字体、LVGL 绘制开销和显示缓冲。控件没有内部定时器。没有新数据和交互时，可以保持静止。
- 从 FreeRTOS 采样任务接入时，让采样任务通过队列传值，再由 LVGL 线程取出并调用 `shore_meter_push`。使用 esp_lvgl_port 时也可以持锁调用，避免在持锁期间等待传感器。采样失败时调用 `shore_meter_push_gap`，有采集时间时也可调用 `shore_meter_push_at` 自动插入缺测时刻。详见 [缺测接口](GAPS.md)。
- 触摸驱动失去触点时调用 `shore_meter_cancel_touch`。删除控件或父对象前先停止外部更新回调，删除后句柄失效。

## ESP32-S3 板端示例

按 [固件说明](../examples/esp32s3/README.md) 配置屏幕。在 **ShoreUI startup** 打开 `SHORE_METER_DEMO`。示例预载 48 条虚构温度，每 3 秒追加一次，代表 5 分钟采样间隔。它保留触摸校准、轴向、配色和横竖屏设置，不访问实际传感器。默认关闭此选项，原海岸界面保持不变。

串联真实采样时，请替换 [main.c](../examples/esp32s3/main/main.c) 的示例数组、时钟和 `next_reading` 回调，并让采样间隔与配置一致。这里的显示时间由样本位置计算，组件不会主动校时。
