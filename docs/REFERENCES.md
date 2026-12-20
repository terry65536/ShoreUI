# 开源项目调研

这次筛选关注三个问题。界面怎样在小屏上安排信息，输入怎样改变画面，哪些部分可以脱离特定板子复用。

| 项目 | 已有做法 | ShoreUI 的取舍 |
| --- | --- | --- |
| [Smartwatch-ESP32](https://github.com/muki01/Smartwatch-ESP32) · MIT | ESP32-S3 与 LVGL 9，表盘、通知、应用和滑动导航 | 保留一眼读懂的大时钟。首版只用一个界面，手势直接改变模拟状态。 |
| [ESP Nest](https://github.com/petronijus/esp_nest) · MIT | 圆屏旋钮控制灯光、风扇等家居设备，通过 MQTT 联动 | 把“上一次、下一次、播放”等操作抽成命令，便于接入触摸、按键或旋钮事件。 |
| [Even Flow](https://github.com/lr/even-flow-tide-clock) · BSD-3-Clause | 面向 ESP32-S3 圆屏的 24 小时表盘，叠加潮汐和天气信息，并提供 LVGL 桌面模拟器 | 用可以拖动的曲线控制同一片海岸，将水位呈现在沙洲、岸线和光照上。圆形和矩形共用一套交互状态。 |

另一个接近的作品是 [TidalTool](https://github.com/Triskelle3D/Tidaltool)。它为 ESP32-C3 和 128×64 OLED 设计，以旋钮操作，读取在线潮汐和天气。仓库标注 CC BY-NC-SA 4.0，这里只作为公开案例参考。

## 选题

已有项目覆盖手表、旋钮控制、潮汐钟和实时预报。ShoreUI 的核心问题是能否用一次拖动，同时解释抽象曲线和具体景象的关系。例如，在白屿湾跳到 14 时，再跳到 20 时，可以看到满潮和低潮时岸线的变化。四个时段可用于快速检查强光背景、暗色背景和中文字体的对比度。

代码、海岸几何、配色、动效与简化水位模型均为本项目编写，上述应用只用于选题比较。代码中没有接入上述服务，也不使用真实地名、坐标或潮站数据。

## 界面评审

0.2 版参考了 [marcusjhang/lvgl-ui 的设计技能](https://github.com/marcusjhang/lvgl-ui)，用按压反馈和配色一致性检查小屏交互。这里的按钮会在按下时高亮，移出按键则取消，主题色同时用于趋势标签、曲线和游标。该技能无需安装，也不随源码分发。

## 技术资料

- [Espressif 的 esp_lvgl_port](https://components.espressif.com/components/espressif/esp_lvgl_port/versions/2.9.2) 管理 LVGL 的任务、锁和显示驱动。
- [ESP-IDF 5.5 系列的 SPI LCD 接口](https://docs.espressif.com/projects/esp-idf/en/v5.5.6/esp32s3/api-reference/peripherals/lcd/spi_lcd.html) 提供 ST7789 面板初始化示例。
- [FT6x36 触摸芯片寄存器说明](https://www.elecrow.com/download/product/CrowPanel/ESP32-HMI/DLC35010R/FT6236-FT6336-FT6436L-FT6436_Datasheet.pdf) 用于核对触点计数和第一触点坐标。
- [LVGL 组件源码](https://components.espressif.com/components/lvgl/lvgl/versions/9.6.0~1) 是本次构建所用的图形库。
