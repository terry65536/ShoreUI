# 从采集任务到触屏

[手动回放](../examples/demos/sensors.html) · [样本 CSV](../examples/data/feed.csv) · [采样接口](../include/shore_feed.h) · [FreeRTOS 队列](../include/shore_feed_freertos.h) · [板端示例](../examples/esp32s3/main/main.c)

## 先在电脑上试一次

打开横屏演示，点「下一组」四次。每次处理三条样本。用「下一条」可拆开观察每一次写入。点一行可查看对应传感器的曲线，点底部短横条返回。收起面板后保留进度。

| 进度 | 可以观察到的变化 |
| --- | --- |
| 3 / 12 | 三张卡片更新到 09:35，显示 24.6 °C、57.8 % 和 3.31 V |
| 6 / 12 | 温度 09:40 漏采，最新值为 09:45 的 25.4 °C。湿度 09:40 显式缺测 |
| 9 / 12 | 09:40 补入 25.0 °C 和 56.5 %。电压 #2 重复，不增加记录 |
| 12 / 12 | 最新读数分别为 25.7 °C、57.2 % 和 3.29 V |

![第二组的跳号和缺测](feed.png)

在[模拟器](../sim/ShoreUI.html)里选「方案」→「体验触屏桌面」→「三项总览」→「采样回放」也能使用。独立的三项演示会直接展开面板。单项演示隐藏此功能。选择[圆屏](../examples/demos/sensors-round.html)或[跨日竖屏](../examples/demos/sensors-midnight.html)时，原先选中的历史点会留在原时刻，直到被挤出窗口。点详情中的读数区可回到最新值。

## 用自己的文件测试

使用 UTF-8 文本，第一行固定为 `sensor,slot,value`，其余行按到达顺序排列。英文逗号分隔，使用小数点，无单位、引号或科学计数法。最多 512 条记录，整个文件不超过 64 KiB。

```csv
sensor,slot,value
temperature,1,-0.3
humidity,1,
voltage,1,3.31
humidity,1,62.0
voltage,1,3.40
```

湿度 #1 先缺测再补录。电压 #1 出现冲突，保留 3.31 V。输入中的空值表示缺测，数字零是有效读数。

| CSV 名称 | CSV 值 | C 枚举 | C 整数单位 |
| --- | --- | --- | --- |
| temperature | −999.9 至 999.9，最多一位小数 | `SHORE_TEMPERATURE` | 0.1 °C |
| humidity | 0 至 100.0，最多一位小数 | `SHORE_HUMIDITY` | 0.1 % |
| voltage | 0 至 99.99，最多两位小数 | `SHORE_VOLTAGE` | 0.01 V |

导入前先校验整个文件。失败时保留原进度。成功后恢复演示初始画面，等待手动推进。「从头开始」和「还原」重置当前回放及桌面，「内置样本」切回内置文件。导入内容只在当前页面的内存中，试用操作不会写回方案、导出的头文件或 HTML。关闭页面或切换单项与三项会丢弃进度。

## 序号和时间

每种传感器独立分配序号，每到一个采样周期，序号加一。取值为 1 至 4,294,967,295。已有历史时，#1 接在最后一条之后。空历史从配置的 `first_minute` 开始。时间按本通道的 1 至 15 分钟间隔计算，跨午夜后从 00:00 继续。序号保持递增，不随午夜归零。

窗口只保留最近 96 个位置，包含缺测。跳号时自动补空，跨度大于窗口时直接重建最近 96 个位置。晚到的读数仅能填入本次会话的空位，不能覆盖有效值或修改启动前的历史。C 代码以 `SHORE_METER_MISSING` 表示缺测。

| 返回值 | 含义 | 处理方式 |
| --- | --- | --- |
| `SHORE_FEED_INVALID` 0 | 序号为零、类型未注册、值越界或无有效桌面 | 丢弃，序号不变 |
| `SHORE_FEED_APPENDED` 1 | 新位置 | 写入并推进，允许缺测 |
| `SHORE_FEED_FILLED` 2 | 保留窗口内的旧空位 | 原位补录，保持最新序号 |
| `SHORE_FEED_DUPLICATE` 3 | 相同序号和数值 | 忽略 |
| `SHORE_FEED_CONFLICT` 4 | 已有值与新值不同 | 保留原读数 |
| `SHORE_FEED_EXPIRED` 5 | 早于窗口 | 忽略 |

## 在 FreeRTOS 里接入

先在 LVGL 线程上[创建桌面并注册传感器](SENSORS.md)，然后初始化下方的队列。只有采集任务调用 `publish_temperature`。在已有的 LVGL 回调里调用 `consume_samples`，或在持有 LVGL 端口锁时调用。示例不会自动创建任务或定时器。

```c
#include "shore_feed_freertos.h"

static shore_feed_queue_t samples;
static shore_feed_t feed;

bool start_sampling(shore_desk_t *desk)
{
    if (!desk || !shore_feed_queue_create(&samples, 16))
        return false;
    shore_feed_init(&feed, desk);
    return true;
}

bool publish_temperature(uint32_t slot, int32_t tenths)
{
    shore_sample_t p = {SHORE_TEMPERATURE, slot, tenths};
    return shore_feed_post(&samples, p);
}

unsigned consume_samples(void)
{
    return shore_feed_drain(&samples, &feed, 4, NULL);
}

void stop_sampling(void)
{
    shore_feed_queue_destroy(&samples);
    shore_feed_init(&feed, NULL);
}
```

- 队列对象在首次使用前清零。创建可能失败，确认成功后再启动生产者。队列按值复制。发送和接收的等待时间为零，仅在任务上下文使用。
- 每个传感器有一个序号来源。例如温度 #1 为 24.6 °C 时，调用 `publish_temperature(1, 246)`。队列满时返回 `false`。保留原序号重试，或跳过该次发送并照常为下一次采样分配新序号。后续跳号会显出空位。末尾丢失且没有后续样本时无法自动推断。
- 每次读取最多四条，包括被拒绝的包。需要逐条结果时，向最后一个参数传入至少四个元素的 `shore_feed_result_t` 数组，只读取返回数量以内的元素。可以用 `shore_feed_last(&feed, SHORE_TEMPERATURE)` 查看温度最新序号。无队列时可在 LVGL 线程直接调用 `shore_feed_apply`。
- 一个桌面对应一个采样状态，桌面须比采样状态活得更久。活动期间统一通过采样接口写入，不要同时调用仪表的其他写入或加载函数。重置序号、重新载入历史或删除桌面前，先停止生产者和消费者，再调用 `stop_sampling`。序号不能回绕。新会话从 #1 开始，旧队列中的样本不能混入。
- [ESP32-S3 示例](../examples/esp32s3/README.md)打开 `SHORE_DESK_DEMO`、`SHORE_DESK_SENSORS` 和 `SHORE_FEED_DEMO`，每次从详情返回总览时消费三条。板端使用模拟样本，初始历史与网页各自独立。接入实际器件需要自行提供驱动和采样周期。
