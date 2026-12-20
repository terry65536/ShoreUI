# 用 ESP32-S3 运行潮间

需要减小触摸抖动时，在启用 `SHORE_TOUCH` 后可选择 `SHORE_TOUCH_FILTER`。默认关闭。启用后内置静止容差为 2 px，突跳阈值为 24 px。使用[离线实验室](../demos/filter.html)导出的参数时，将 `shore_filter_local.h` 放在本例的 `main/`，再选 `SHORE_FILTER_LOCAL`。可参考[示例参数](../profiles/filter.h)与[板端验证步骤](../../docs/FILTER.md)。

这是一个可修改的 ST7789 SPI 起点。示例使用 240×320 原生面板，默认旋转到横屏 320×240。FT6x36 触摸使用独立的 I²C 读回调。实际引脚、颜色顺序、偏移、背光电路及触摸方向请按你的模组原理图核对。尚未在实体模组上验证。

## 选用专注倒计时

在 `menuconfig` 关闭其他独立演示和屏幕测试，启用 `SHORE_COUNTDOWN_DEMO` 及触摸。默认待机 25 分钟，点中间播放键才开始。到时会输出一次 `Countdown finished`。示例仅显示画面和写日志，不连接蜂鸣器。

使用[模拟器](../demos/countdown.html)的「导出 C 头文件」，把下载的 `shore_countdown_local.h` 放到本例的 `main/`，再启用 `SHORE_COUNTDOWN_LOCAL`。也可以将[默认头文件](../profiles/countdown.h)复制为同名文件。板级配置决定屏幕尺寸、形状与方向。若同时启用 `SHORE_PALETTE_LOCAL`，板级配色覆盖导出的配色。详见[倒计时接入指南](../../docs/COUNTDOWN.md)。

## 选用海岸大触区

灯光或桌面示例可单独开启 `CONFIG_SHORE_LIGHT_LARGE_TOUCH`，放大电源键和色温条的触区。关闭该选项时沿用控件或本地头文件指定的布局。[琥珀头文件](../profiles/amber.h)已在两个页面上开启大触区。[双屏对照与 C 接入](../../docs/LIGHT_TOUCH.md)

在示例配置中启用 `CONFIG_SHORE_LARGE_TOUCH` 可给海岸页和桌面内的海岸页切换布局。此选项默认关闭。触控接线、校准和传感器页面保持原样。可先[离线试触](../demos/reach.html)，再参照[按实例配置方法](../../docs/LARGE_TOUCH.md)接入。

## 换用不同尺寸的 ST7789

1. 打开 [离线模拟器](../../sim/ShoreUI.html) 中的「面板适配」。选原生尺寸和方向，核对 X、Y 偏移。需要独立测试时勾选「导出为独立验屏模式」。
2. 下载 `shore_display_local.h`，将它放在 `main/main.c` 旁。已有配置请先另存。这个本地头文件默认不加入版本控制。
3. 在 **ShoreUI board wiring** 启用 `SHORE_DISPLAY_PROFILE`，确认实际引脚与触控设置，随后构建。编译时会检查原生尺寸、显示窗口和缓冲行数。
4. 独立验屏模式下显示五个目标，输入坐标和边框可用于检查方向与偏移。要恢复应用，请取消验屏模式并重新导出配置，或设置 `SHORE_LCD_TEST` 为 `0`。

更换屏幕或旋转方向时，重新检查 [shore_panel.h](main/shore_panel.h) 中的旧触摸校准。显示参数和触摸校准使用两个独立文件。详见[面板指南](../../docs/PANEL.md)和[可载入的测试样例](../profiles/test-240x135.h)。

## 构建

在已激活的 ESP-IDF 5.5 终端中，从此目录运行。第一次构建会解析并下载组件，Windows 上建议用较短的工程路径。

```sh
idf.py set-target esp32s3
idf.py menuconfig
idf.py build
```

到菜单 **ShoreUI board wiring** 调整配置。未连接触摸时可关闭 `SHORE_TOUCH`。启用触摸但探测不到 0x38 时，示例继续自动播放。板型与串口确认后可使用 `idf.py -p COM5 flash monitor`，其中 COM5 换成实际端口。

菜单 **ShoreUI startup** 可设置初始画面。默认启动为白屿湾、深海仪表、60 倍速。模拟器的「接入代码」也能生成同样的配置。将生成函数中的 `cfg` 赋值复制到 `main/main.c` 时，请把变量名改为 `start`，并保留原有的 `shore_create` 和触摸注册调用。屏幕带宽较低时可设 `SHORE_STILL=y` 和 `SHORE_SPEED=1`，界面仍响应触摸并在模拟时间跨分钟时更新。

| 选项 | 取值 |
| --- | --- |
| `SHORE_DISPLAY_PROFILE` | 位于接线菜单，默认关闭。启用后从 `main/shore_display_local.h` 读取显示配置，优先于原有的横竖屏和反色菜单 |
| `SHORE_PALETTE_LOCAL` | 默认关闭。将[主题工坊](../demos/palette.html)导出的头文件放在 `main/shore_palette_local.h`，保留已有同名文件。可与各演示组合，校准向导和验屏图保持原色。参见[配色指南](../../docs/PALETTE.md) |
| `SHORE_PICKER_DEMO` | 默认关闭。桌面关闭时可选，显示[触摸取色盘](../../docs/PICKER.md)，串口输出 RGB888 和 RGB565，不驱动 LED |
| `SHORE_PICKER_LOCAL` | 启用取色盘后可选。把[取色盘](../demos/picker.html)导出的头文件放到 `main/shore_picker_local.h`，保留已有同名文件。色板在运行期间保存在 RAM 中 |
| `SHORE_RULER_DEMO` | 默认关闭。桌面和取色盘关闭时可选，显示[触摸刻度尺](../../docs/RULER.md)，用户调值后写入串口日志 |
| `SHORE_RULER_LOCAL` | 启用刻度尺后可选，从 `main/shore_ruler_local.h` 读取导出的配置 |
| `SHORE_KEYPAD_START` | 默认关闭。启用刻度尺后可选，启动时打开[数字键盘](../../docs/KEYPAD.md)。关闭此选项仍可点读数输入 |
| `SHORE_LIGHT_DEMO` | 默认关闭。启用[灯光调节器](../../docs/LIGHT.md)，在串口日志中显示暖光、冷光通道的 10 位相对数值。保留触控校准和配色。独立验屏优先 |
| `SHORE_METER_DEMO` | 默认关闭。关闭灯光演示后可选。打开后显示传感器仪表，使用合成温度序列，保留配色和触控配置 |
| `SHORE_METER_GAPS` | 启用仪表后可选，默认关闭。开机显示 4 个缺测时刻，后续每 24 次模拟采样连续漏采 2 次 |
| `SHORE_METER_DETAIL` | 启用仪表后可选，默认关闭。直接进入精读，能与缺测演示一起使用 |
| `SHORE_BAY` | 0 白屿湾、1 松岬港、2 月牙岛 |
| `SHORE_THEME` | 0 深海、1 浅沙、2 纯黑 |
| `SHORE_PANORAMA` | 开启后直接进入全景时钟 |
| `SHORE_SPEED` | 1 至 1800，表示每秒推进的模拟秒数 |
| `SHORE_STILL` | 关闭逐帧动画，保留模拟时间和交互 |
| `SHORE_WHOLE_SCENE` | 默认关闭。打开后每步动画刷新整块海岸场景，便于做板上对照 |

默认按海面和其他运动物体的位置做局部刷新。若要比较两种方式，请保持相同的屏幕、时刻和倍速，关闭 `SHORE_STILL`。建议从 1 倍速开始，记录相同时间内的像素量和提交次数，再测刷新耗时。模拟器的「刷新对比」在两边都使用 24 行的绘制容量，详见 [局部刷新](../../docs/REFRESH.md)。

| 信号 | 默认 GPIO | 配置 |
| --- | --- | --- |
| MOSI / SCLK | 11 / 12 | SPI2，默认 40 MHz |
| CS / DC / RST | 10 / 9 / 8 | RST 可设为 -1 |
| 背光使能 | -1 | 默认不控制，若启用则输出高电平 |
| 触控 SDA / SCL | 5 / 6 | I²C 0，100 kHz，设备地址 0x38 |

触摸示例轮询第一触点。出现 I²C 读失败或坐标越界时会取消在途点按，等触点全部抬起后再接收新操作。默认横屏交换坐标并镜像 X 轴。若触摸方向不符，先确认面板旋转，再调 `SHORE_SWAP`、`SHORE_FLIP_X`、`SHORE_FLIP_Y`。模块需要的复位和电源使能由实际板子决定。显示偏移或色序不同的模组需在 `main/main.c` 的面板初始化处修改。

## 触摸刻度尺

关闭 `SHORE_DESK_DEMO` 后打开 `SHORE_RULER_DEMO`，可用默认温度刻度。若需要自定义范围，从[编辑器](../demos/ruler.html)导出头文件，保留已有同名文件后放到 `main/shore_ruler_local.h`，再打开 `SHORE_RULER_LOCAL`。也可使用[转速](../profiles/ruler-rpm.h)或[增益](../profiles/ruler-gain.h)配置。

屏幕形状使用开发板配置，导出的头文件提供配色、单位与范围。触摸产生变化时，串口日志输出整数与小数位数，例如 235 和 1 表示 23.5。示例仅显示和记录数值，没有外设控制逻辑。验屏模式仍优先。

## 触屏桌面

需要[桌面倒计时](../../docs/DESK_COUNTDOWN.md)时，启用 `SHORE_DESK_DEMO`，再打开 `SHORE_DESK_COUNTDOWN`，将 `SHORE_DESK_SECONDS` 设为 1 到 3600 秒。也可以使用 `SHORE_DESK_LOCAL`，把[白屿湾](../profiles/focus-bay.h)或[暮湾](../profiles/focus-dusk.h)复制为 `main/shore_desk_local.h`，此时时长由头文件决定。桌面和单独的 `SHORE_COUNTDOWN_DEMO` 是两个入口。

在 **ShoreUI startup** 启用 `SHORE_DESK_DEMO`。默认使用内置温度样本和调光演示，轻触海景或读数卡片进入页面，触摸底部短横条返回。原有独立验屏模式优先，使用桌面时请确认 `SHORE_LCD_TEST` 为 0。

要载入自己的方案，在模拟器点「方案」→「体验触屏桌面」→「下载 C 头文件」，将文件保存为 `main/shore_desk_local.h`，再启用 `SHORE_DESK_LOCAL`。已有同名文件请另存。也可以用[白屿湾示例头文件](../profiles/desk-sunset.h)试编译。这个头文件包含读数，请留意分享范围。屏幕规格、触摸、校准和引脚沿用板级配置。详见[桌面指南](../../docs/DESK.md)。

使用[暮港桌面头文件](../profiles/themed.h)时，项目配色已包含在 `shore_desk_from_project` 中。保留 `SHORE_PALETTE_LOCAL` 关闭即可看到[演示中的配色](../demos/themed.html)。如果另行启用该开关，独立配色会覆盖桌面配色。

### 多项传感器总览

启用 `SHORE_DESK_DEMO` 后，打开 `SHORE_DESK_SENSORS` 即可使用内置温度、湿度和电压示例。示例使用固定样本，不要求传感器接线。若启用 `SHORE_DESK_LOCAL`，启动画面与传感器类型由导出的头文件决定，内置总览选项会隐藏。参阅[导出说明、示例文件和采样更新方式](../../docs/SENSORS.md)。

### 同刻对照

在总览长按任意卡片，拖动曲线或点顶部箭头对照不同通道的同一时刻。点时间恢复跟随，点底部短横条返回总览。也可以用 [compare.h](../profiles/compare.h) 或 [compare-overnight.h](../profiles/compare-overnight.h) 作为本地配置，直接启动对照页。详见[时间对齐与跨日设置](../../docs/COMPARE.md)。

### 手动处理四组样本

启用内置三项总览后，可再打开 `SHORE_FEED_DEMO`。开机时 `app_main` 将 12 条模拟读数放入 FreeRTOS 队列。点开一张卡片，再轻点屏幕底部短横条返回总览，每次处理 3 条。第二组会漏掉一笔温度并标记湿度缺测，第三组会补齐这两笔，第四组结束后释放队列。使用触摸操作此演示。无需额外传感器。

查看[采样规则、结果码和应用代码](../../docs/FEED.md)。可先在[离线演示](../demos/sensors.html)中点「下一组」，两端使用相同的 12 条样本，各自沿用本机初始历史和采样时间。

## 温度记录演示

在 **ShoreUI startup** 中开启 `SHORE_METER_DEMO`，可单独构建传感器仪表。示例每 3 秒追加一条合成温度，表示 5 分钟的间隔。开机后可以拖动曲线回看，轻触读数区回到最新值。海湾、全景、倍速和海岸动画开关仅在海岸模式下生效。示例不读取真实传感器。详见 [数据接入和时间约定](../../docs/METER.md)。

同时开启 `SHORE_METER_GAPS` 后，拖到 09:00、09:05、09:10 或 10:40 即可看到「缺测」。实际采样任务可以用 `shore_meter_push_at` 按时间写入，延迟到达时用 `shore_meter_fill_at` 补回。详见 [时间限制与接入示例](../../docs/GAPS.md)。

无论是否打开 `SHORE_METER_DETAIL`，在仪表中长按曲线都可以切换[精读视图](../../docs/DETAIL.md)。点左右箭头逐条查看，点中央「总览」保留选择，点读数区跟随最新值。没有触屏时可以在 LVGL 线程中调用 `shore_meter_set_detail` 与 `shore_meter_select`。

## 五点触摸校准

开启 `SHORE_TOUCH` 和 `SHORE_CALIBRATE` 后，无须手动试验 X/Y 交换和镜像。上电依次点四角和第五个验证点。若校准成功，轻触继续，串口会打印当前面板的 `#define SHORE_PANEL_PROFILE`。需要复用时，将这行宏加入 [shore_panel.h](main/shore_panel.h)，下次构建会使用通过检查的配置。若更换面板或方向，请移除旧宏并重新采样。完整操作及误差阈值见 [触摸校准说明](../../docs/TOUCH.md)。

## 换板接入

若已有厂家 BSP，沿用其屏幕初始化和指针输入。等 BSP 的 LVGL 任务就绪后，在同一线程或持锁调用 `shore_create`。不要同时运行本例的 `app_main`。

- RGB、QSPI、AMOLED 或圆形模组各自需要匹配的显示驱动。组件库读取父容器尺寸，圆屏另设 `cfg.shape = SHORE_ROUND`。
- 其他触控芯片只需注册 LVGL 指针或使用 BSP 自带的输入设备。此示例没有实现 GT911 或 CST816 等具体芯片的初始化。
- 若 40 MHz 下出现传输异常，可先减小 `pclk_hz` 排查。高分辨率 RGB 屏的帧缓冲和 PSRAM 由 BSP 管理。

## 建议的上板检查

1. 对照示例截图检查红白灯塔、青色曲线、中文字符和四周边界，确认颜色与方向。
2. 依次触摸曲线左端、中点和右端，时间应接近 00:00、12:00、23:59。检查暂停、倍速和左右滑动。长按海面两次，确认能进出全景时钟。
   长按倍速数字打开[时分滚轮](../../docs/TIMEWHEEL.md)，上下滑动选值后点勾，检查海岸暂停在选定时刻。再次打开后改值并点叉，检查原时刻是否保留。圆屏还应确认两个按钮都在可触摸区域内。
3. 用日志记录堆余量和 LVGL 任务栈最低余量。在目标板上测量实际帧率后，再调整刷新周期。
