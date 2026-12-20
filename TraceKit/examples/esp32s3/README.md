# 在 ESP32-S3 上采集一次触摸

[返回 TraceKit](../../README.md) · [打开离线工具](../../TraceKit.html) · [输入回调](main/main.c) · [菜单配置](main/Kconfig.projbuild)

本例基于 ShoreUI 0.31.0，采用 ESP-IDF 5.5、LVGL 9.6 和 FreeRTOS。示例按 ST7789 SPI 原生 240 × 320、横向显示 320 × 240、FT6x36 I²C 地址 0x38 编写。请先对照实际模组原理图核对引脚、偏移、颜色顺序、背光与方向。本示例尚未在实物验证。

## 构建

使用[批量标定](../../docs/TUNING.md)时，先在同一设备、方向与布局下收集多次独立的短按和长按。每次启动只能获得一条记录。可在浏览器里同时导入它们，选出阈值后用「导出建议 .h」下载 `shore_press_local.h`。它与下方的 B 参数共用同一设置。随包的[525 ms 头文件](../profiles/tune.h)只来自合成样例，使用前请核对实板验证结果。

若要对照长按操作，保留默认海岸启动页。将「长按对照」中导出的 `shore_press_local.h` 放到本例 `main/` 目录，保留已有同名文件的副本。在 **ShoreUI board wiring** 开启 `SHORE_TOUCH` 和 `SHORE_PRESS_LOCAL`。也可将[650 ms 样例](../profiles/press.h)另存为该文件名。固件对该输入设备调用 `lv_indev_set_long_press_time`，支持 150 至 1500 ms。此设置影响使用该指针设备的所有页面。关闭后沿用工程自己的 LVGL 配置。

仅试用长按阈值时可关闭串口采集。需要记录时再启用 `SHORE_TRACE_ONCE`。ST1 不保存长按阈值，请自行记下测试时的配置。不要把长按头文件与 `shore_filter_local.h` 混用。

保留包中的目录结构。在已激活 ESP-IDF 的终端进入本目录，首次解析依赖可能需要联网。

```sh
idf.py set-target esp32s3
idf.py menuconfig
idf.py build
```

1. 在 **ShoreUI board wiring** 检查板级设置。默认 SPI MOSI 11、SCLK 12、CS 10、DC 9、RST 8，背光引脚为 -1。默认触摸 SDA 5、SCL 6。若使用自定义 ST7789 参数，参考[配置样例](../profiles/test-240x135.h)。它仅适合对应的 240 × 135 验屏场景。
2. 开启 `SHORE_TOUCH` 和 `SHORE_TRACE_ONCE`。建议在 **ShoreUI startup** 选 `SHORE_LIGHT_DEMO`，便于对照调光界面。其他演示也可以采集，网页固定用调光器评估坐标。
3. 可选 `SHORE_CALIBRATE`。若使用五点向导，先完成校准，再按下并滑动。圆屏的手动映射与校准映射使用相同像素中心，矩形坐标范围仍为 0 至宽或高减一。
4. `SHORE_TOUCH_FILTER` 默认关闭，此时日志记录 0 / 0 px。启用后默认 2 / 24 px。要试用网页参数，请在没有同名文件的情况下将导出的 `shore_filter_local.h` 放到 `main/`，再打开 `SHORE_FILTER_LOCAL`。亦可参考[3 / 32 px 参数](../profiles/filter.h)。
5. 只在已确认的测试板上部署固件。保存串口中从 `ST1,B` 到 `ST1,E` 的完整文本，再打开网页导入。若混有无关输出，可只复制这一段。日志含触摸位置，请避免在输入隐私信息时启用。

## 采集行为

- 只记录启动后的第一段有效单指接触，最多 512 个按下样本、600 秒。坐标已经过方向转换与校准，仍保留滤波前的跳点和重复位置。时间是读取回调中取得的相对毫秒。
- 校准向导的数据跳过。多指、总线异常、越界、样本过多会放弃整段，等到真实抬手后再尝试下一段。若滤波器在抬手时仍在等待突跳确认，则保留完整采样并标记为取消，供分析误触。
- 开启采集后静态缓冲约 4 KiB，另需一个二值信号量。原有 LVGL 输入任务只写缓冲并通知。主任务在释放 LVGL 锁后等待，抬手后输出一次，完成后退出。没有控制器时跳过等待。未触摸时主任务栈会保留。
- 不自动写入闪存。重新启动才能再次采集。调试结束后关闭 `SHORE_TRACE_ONCE`，避免持续保留调试缓冲和主任务栈。

## 移植到其他驱动

[头文件](../../include/shore_trace.h)和[实现](../../src/trace.c)可单独集成。每个输入设备使用一份静态状态。先调用 `shore_trace_init`。在每个有效单指样本上调用 `shore_trace_press`，传入单调时钟的低 32 位毫秒数和滤波前逻辑像素。错误时调用 `shore_trace_abort` 并忽略余下接触。在真实抬手时调用 `shore_trace_release`，最后一个参数传入原始滤波器的取消结果。仅在该函数返回真时通知输出任务调用 `shore_trace_write`，写完前不得重新初始化。

[协议和测试](../../docs/FORMAT.md)
