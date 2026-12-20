# ShoreUI · 潮间

[TraceKit 触摸采样与巡检](TraceKit/README.md) · [离线巡检页](TraceKit/TraceKit.html) · [48 秒演示视频](media/README.md) · [版本验证记录](verification/README.md)

主库 0.31.0 与独立调试工具 TraceKit 1.4.0 同仓提供。下载后用浏览器打开 HTML 文件。历史快照保存在 `v0.x.0` 和 `tracekit-v1.x.0` 标签中。

面向 ESP32-S3 的 LVGL 9.6 触屏组件库，使用 C 编写。拖动潮汐曲线，看潮水从白屿湾的灯塔下退去，露出一条沙洲。点海湾名可以去松岬港看风车，也可以去月牙岛看入夜的楼阁。长按海面，整块屏幕就变成一座海岸时钟。

[离线模拟器](sim/ShoreUI.html) · [传感器仪表](docs/METER.md) · [局部刷新与测试表](docs/REFRESH.md) · [五点触摸校准](docs/TOUCH.md) · [固件示例](examples/esp32s3/README.md) · [C 接口](include/shore_ui.h) · [版本记录](CHANGELOG.md)

![在 480×320 的 LVGL 界面拖动潮线，再长按进入全景时钟](docs/touch.webp)

[查看静态画面](docs/shore.png)

**先体验**　打开 `sim/ShoreUI.html`，无需联网、安装工具或连接串口。浏览器运行与固件共用的 C 代码和 LVGL 软件渲染器。选择屏幕和时刻后，点「接入代码」可生成对应的初始化函数。点「保存截图」预览原始分辨率的 PNG，圆屏保留透明边角。若浏览器未响应下载按钮，可右键或长按预览图另存。

**数据说明**　白屿湾、松岬港、月牙岛和潮汐数据均为虚构。一天内有两次高低潮，按 24 小时循环。适用于交互演示，不能用于出海、赶海或通行判断。

## 同一条触摸轨迹，比较两块调光面板

打开[触摸滤波实验室](examples/demos/filter.html)，在任一面板上滑动，或载入一次真实按压的 CSV。左边直接用输入坐标，右边通过与 ESP32-S3 示例共用的 C 滤波器。拖动图表下的滑块，可以找到触摸跳点、对比控件变更次数，并核对最终亮度是否符合预期。

![圆屏调光面板与逐点轨迹对照](docs/filter.png)

实验室默认使用示例数据。板端滤波默认关闭，可选用实验室导出的参数。查看[触摸滤波接入指南](docs/FILTER.md)或[下载 240 × 240 圆屏样例](examples/data/touch-jumps.csv)。

## 切去调灯，专注计时仍在继续

打开[暮湾 · 5 秒体验](examples/demos/focus-dusk.html)，点底部的「00:05」，再点表盘中间的播放键。切到「对照」选一个采样点。时间到时，返回条会亮起，选中的读数留在原处。

![白屿湾专注桌面，海景下方的计时按钮可打开完整表盘](docs/focus-bay.png)

也可以直接打开[白屿湾 · 25 分钟](examples/demos/focus-bay.html)。在主模拟器的「方案 → 体验触屏桌面」中选择倒计时时长，即可导出自己的 HTML 和 C 头文件。查看[桌面计时接入指南](docs/DESK_COUNTDOWN.md)。

## 拖动表盘，开始一次专注

打开[专注倒计时](examples/demos/countdown.html)，选「5 秒」再点「开始」，就能体验一次完整倒计时。也可以拖动刻度设置 1 到 60 分钟。到时画面变成暖色，停在 00:00，等待下一次手动启动。

![圆屏专注倒计时，右侧可精确设时并导出](docs/countdown.png)

在主模拟器中选择「方案 → 专注倒计时」，可以沿用当前屏幕和配色。横屏把按键和时间排在右侧，竖屏把按键放到下方。查看[组件说明与接入代码](docs/COUNTDOWN.md)或[直接使用示例头文件](examples/profiles/countdown.h)。

## 给小屏阅读灯留出更大的触区

打开[双屏试触](examples/demos/light-reach.html)，分别点按两边的电源键，拖动亮度环和色温条。想换颜色，可以在[主模拟器](sim/ShoreUI.html)载入[琥珀阅读灯方案](examples/projects/amber.shore.json)，再打开主题工坊。灯光和海岸可以分别开启大触区。

![琥珀阅读灯在 160 × 160 圆屏上的大触区布局](docs/lamp-editor.png)

[单页演示](examples/demos/amber-light.html) · [触屏桌面](examples/demos/amber.html) · [33 屏测量表](examples/data/light-layouts.csv) · [C 接入和实物尺寸](docs/LIGHT_TOUCH.md)

## 选面板前，看看手指能按到多大

打开[实物尺寸工具](examples/demos/scale.html)，把圆屏直径从 32 mm 改成 24 mm。点「潮汐曲线」比较两种布局。大触区的曲线仍能容纳 32 × 32 像素的正方形，实际边长却从 6.4 mm 变成了 4.8 mm。也可以按自己的目标边长反推需要多大的显示区。

![同一块圆屏两种布局的触区毫米对照与面板直径建议](docs/scale.png)

[使用与计算方法](docs/SCALE.md) · [原尺寸 SVG](examples/data/scale-round.svg) · [毫米数据 CSV](examples/data/scale-round.csv) · [灯光示例](docs/scale-light.png)

## 把试好的触摸布局带到设备上

打开[暮潮圆屏](examples/demos/harbor-ui.html)，拖动底部潮线，长按顶部的倍速调时。要换屏幕，在[模拟器](sim/ShoreUI.html)点「方案」→「载入 JSON」，选择[暮潮方案](examples/projects/harbor.shore.json)。点「试触对照」并选「应用大触区」，或直接在右侧切换布局。点「接入代码」即可下载当前页面的 C 文件。

![160 × 160 圆屏上的暮潮方案与触摸布局开关](docs/layout-main.png)

[操作与接入](docs/LAYOUT_PROJECT.md) · [三页桌面](examples/demos/harbor.html) · [单页 C 文件](examples/profiles/harbor-coast.c) · [桌面头文件](examples/profiles/harbor.h)

## 用同一块屏试两种触摸布局

打开[大触区对照](examples/demos/reach.html)，左右两块屏都能点按、拖动和长按。试试 160 × 160 圆屏。右侧把播放键移到顶部，给底部潮汐曲线更多高度。点「潮汐曲线」就能比较两边的热区。固件默认保留标准布局。

![160 像素圆屏的两种布局和六个触摸区域](docs/reach.png)

[大触区接入与局限](docs/LARGE_TOUCH.md) · [33 种规格对照数据](examples/data/touch-layouts.csv) · [手机预览](docs/reach-mobile.png)

## 看清按钮实际能点到哪里

打开[屏型总览](examples/demos/atlas.html)，点一张卡片，再点「触摸热区」。选择右侧的亮度环或直接点图，查看按下这个像素会命中哪个控件。虚线框显示热区能容纳的最大正方形，支持调整参考边长并导出本页全部热区。

![圆形灯光控制器的亮度环、开关和色温条，虚线框位于环形热区内](docs/targets.png)

[热区说明和板端 C 接口](docs/TARGETS.md) · [33 种屏幕的海岸热区清单](examples/data/targets-coast.csv) · [手机预览](docs/targets-mobile.png)

## 一次检查所有屏幕尺寸

在离线模拟器里调到想看的画面，点分辨率旁的「屏型总览」。同一时刻的海湾会按 33 种预设和你的自定义尺寸逐一排版。点开任意一屏检查文字和边缘，再点「用于主屏」就能回到模拟器试触控。

![白屿湾在横屏、竖屏、方屏和圆屏上的同一刻](docs/atlas.png)

[独立屏型总览](examples/demos/atlas.html) · [查看 33 屏对照图](docs/atlas-all.png) · [导出 PNG、尺寸清单和 RGB565 原始帧](docs/ATLAS.md)

## 直接在屏幕上调到某一分钟

长按海岸的倍速数字，滑动左列选小时、右列选分钟，点勾确认。短按倍速和拖动潮汐曲线的操作照旧。滚轮也能单独用在其他 LVGL 页面，支持自定义步长和主题。

![滚轮调时，横屏右侧放置确认与取消，竖屏和圆屏下方放置按键](docs/timewheel-lab.png)

[横屏体验](examples/demos/timewheel.html) · [圆屏体验](examples/demos/timewheel-round.html) · [使用与接入](docs/TIMEWHEEL.md) · [五分钟步长示例](examples/timewheel/clock_form.h)

## 给自己的仪表配色

在[模拟器](sim/ShoreUI.html)里点「主题工坊」，选好颜色后点「应用到方案」。打开「多屏预览」就能用自己的读数比较横屏、竖屏和圆屏。点「恢复内置」可找回各页面原来的主题。

![杏桃色温度曲线和方案配色操作区](docs/themed.png)

试试「暮港」示例。在「方案」里载入[可编辑 JSON](examples/projects/themed.shore.json)，或直接打开[三项对照桌面](examples/demos/themed.html)，拖动曲线查看湿度缺测时刻。配套的 [C 头文件](examples/profiles/themed.h)包含相同的读数和四种颜色。

## 让三块屏幕共用一套配色

打开[主题工坊](examples/demos/palette.html)，试试改变曲线、刻度和卡片的颜色。三块屏幕可分别选择尺寸和示例，支持直接触摸。工坊按 RGB565 量化后的颜色估算对比度，可导出配色 JSON、独立 HTML 或 ESP32-S3 使用的 C 头文件。

![暮湾主题，桌面、曲线与圆屏刻度尺](docs/palette.png)

[杏仁浅色演示](examples/demos/palette-sand.html) · [接入与保存](docs/PALETTE.md) · [配色接口](include/shore_palette.h) · [手机预览](docs/palette-mobile.png)

## 触摸取色盘

打开[横屏取色盘](examples/demos/picker.html)或[圆屏色板](examples/demos/picker-round.html)，在色盘上拖出想要的颜色，再用渐变条调整亮度。长按下方色块后松手即可存色。右侧同时显示 RGB888 和 RGB565，选好的颜色和四个常用色都能导出为独立 HTML 或板端 C 头文件。

![横屏触摸取色盘与色值对照](docs/picker.png)

[操作与接入](docs/PICKER.md) · [C 接口](include/shore_picker.h) · [手机圆屏预览](docs/picker-mobile.png) · [板端配置](examples/profiles/picker.h)

## 数字键盘

打开[精确输入演示](examples/demos/keypad.html)，把增益从 −12.30 dB 调到 −7.45 dB。点「确定」前原值保持不变。输入超出范围、位数或步长时，键盘会提示修正。横屏左右分栏，竖屏和圆屏把按键排在读数下方。

![精确输入与增益范围](docs/keypad.png)

[独立接入与按键说明](docs/KEYPAD.md) · [手机圆屏预览](docs/keypad-mobile.png) · [C 接口](include/shore_keypad.h)

## 触摸刻度尺

打开[刻度尺编辑器](examples/demos/ruler.html)，拖动刻度细调数值，滑动底栏快速定位，点减号或加号移动一步。试试[圆屏增益](examples/demos/ruler-gain.html)，每格 0.05 dB。配置好范围、步长与当前值后，可保存独立 HTML 或导出板端 C 头文件。

![触摸刻度尺，横屏温度预览与配置面板](docs/ruler.png)

[交互与接入](docs/RULER.md) · [C 接口](include/shore_ruler.h) · [转速示例](examples/demos/ruler-rpm.html) · [ESP32-S3 示例配置](examples/profiles/ruler.h)

## 一条游标，对齐三种读数

打开[横屏同刻对照](examples/demos/compare.html)，拖到 07:50，看看湿度缺测时的温度和电压。再试试[圆屏跨日记录](examples/demos/compare-overnight.html)，点顶部箭头逐个查看错开的采样时刻，点时间回到最新。也可在三项总览长按卡片进入。

![白屿湾晨间记录，三条曲线共用时间轴](docs/compare.png)

[操作、次日设置与 C 接口](docs/COMPARE.md) · [横屏配置](examples/profiles/compare.h) · [圆屏配置](examples/profiles/compare-overnight.h)

## 手动回放一次漏采和补录

打开[采样回放](examples/demos/sensors.html)，点两次「下一组」。温度会从 09:35 跳到 09:45，湿度显示缺测。再点一次，09:40 的温湿度会补齐，重复的电压记录会被忽略。也可导入自己的 CSV，接入板端时沿用同一套采样序号规则。

![使用 480×320 屏幕回放第二组传感器数据](docs/feed.png)

[CSV 示例](examples/data/feed.csv) · [采样规则和 FreeRTOS 接入](docs/FEED.md) · [通用 C 接口](include/shore_feed.h) · [队列封装](include/shore_feed_freertos.h)

## 一屏查看温度、湿度和电压

打开[三项总览](examples/demos/sensors.html)，点一张卡片进入曲线，拖动回看，再点屏幕底部短横条返回。三类记录的选中时刻和精读状态分别保留。再点一次短横条就能回到海岸桌面。

<p><img src="docs/sensors.png" alt="横屏三项总览" width="480">　<img src="docs/sensors-round.png" alt="圆屏上分别回看三个时刻" width="285"></p>

[圆屏回看](examples/demos/sensors-round.html) · [午夜缺测](examples/demos/sensors-midnight.html) · [示例方案、配置与数据更新](docs/SENSORS.md) · [C 接口](include/shore_desk.h)

## 把海岸、仪表和灯光放在同一个桌面

打开[触屏桌面](examples/demos/desk.html)，点海景、温度或亮度进入对应页面。点屏幕底部的短横条返回。试着关灯再回到桌面，亮度卡片会变成「已关」。点进仪表拖动曲线，返回后卡片会保留刚选中的读数。

<p><img src="docs/desk-home.png" alt="白屿湾桌面" width="480">　<img src="docs/desk-face.png" alt="圆屏桌面" width="252"></p>

在[离线模拟器](sim/ShoreUI.html)中打开「方案」→「体验触屏桌面」，可将当前设置导出为 HTML 或 ESP32-S3 示例可用的 C 头文件。默认只带当前一类记录。选「三项总览」会包含温度、湿度、电压的全部记录。

[圆屏夜景](examples/demos/desk-round.html) · [缺测回看](examples/demos/desk-log.html) · [用法与接入](docs/DESK.md) · [原生 LVGL 接口](include/shore_desk.h)

## 保存方案，分享可操作的屏幕

在[离线模拟器](sim/ShoreUI.html)顶部点「方案」。想下次接着调，选「保存可编辑方案」。想让别人直接试手感，选「导出互动演示」。演示只有一个 HTML 文件，在支持 WebAssembly 的浏览器里就能离线操作。

![白屿湾的独立互动演示](docs/project-player.png)

[拖动潮线](examples/demos/bay.html) · [试试圆屏调光](examples/demos/lamp.html) · [查找午夜缺测](examples/demos/log.html) · [示例方案与数据范围](docs/PROJECTS.md)

## 触摸调光

打开[离线模拟器](sim/ShoreUI.html)，点屏幕下方的「灯光」。拖动外环调亮度，拖动渐变条调色温。点电源键关灯，再点一次恢复设置。右侧显示暖光和冷光两路的相对输出。

![在 LVGL 里拖动亮度环和色温条，切换预设与开关](docs/light.webp)

调光器是独立的 C 控件。可以[查看三屏效果](docs/light.png)，或点「接入代码」生成当前设置的 C 函数。ESP32-S3 示例中选择 `SHORE_LIGHT_DEMO` 可从日志读取两路数值，示例没有接管灯具或背光驱动。

[手势与接入](docs/LIGHT.md) · [C 接口](include/shore_light.h) · [模拟器截图](docs/light-panel.png)

## 同一时刻，看三块屏

在模拟器顶部点「多屏预览」，可同时操作横屏、竖屏和圆屏。拖动一块屏的曲线，另外两块会跟到同一时刻。选好三个尺寸，点「导出对照图」即可把三块屏的原始像素保存在一张 PNG 里。

![白屿湾 17 时 42 分的横屏、竖屏与圆屏布局](docs/multiscreen.png)

[多屏操作与验证](docs/MULTISCREEN.md) · [传感器精读对照图](docs/multiscreen-meter.png) · [离线模拟器](sim/ShoreUI.html)

## 换屏时先验屏

打开模拟器，在「屏幕规格」旁点「面板适配」。选择 ST7789 的原生尺寸和旋转方向，检查偏移、RGB565 缓冲区和坐标。点亮四角与中心，下载可用于示例工程的配置头文件。支持重新载入和修改配置。

![验屏图中依次点亮五个目标并滑动查看坐标](docs/testcard.webp)

[配置与接入](docs/PANEL.md) · [面板工具截图](docs/panel.png) · [240×135 验屏样例](examples/profiles/test-240x135.h) · [独立 LVGL 验屏控件](include/shore_testcard.h)

几何预设不包含特定开发板的接线参数。居中偏移只是估算值，请按自己模组的规格核对。使用其他控制器时，仍可用已有 BSP 加载验屏控件。

## 把自己的数据放上屏幕

点模拟器下方的「传感器」，切换温度、湿度或电压，导入两列 CSV。拖动曲线回看，轻触读数区返回最新。点「接入代码」即可取得包含当前数据的 C 函数。可以导出当前类型的 CSV，或用「方案」一次保存三类记录和界面设置。

![温度回看及追加样本，湿度和电压示例](docs/meter.webp)

独立控件使用 96 条读数的环形缓冲。可以不创建海岸场景，直接在已有 LVGL 页面中调用 `shore_meter_create`。ESP32-S3 示例提供 `SHORE_METER_DEMO` 开关。

[用法与示例文件](docs/METER.md) · [C 接口](include/shore_meter.h) · [跨午夜温度 CSV](examples/data/temperature.csv)

### 小圆屏上逐条精读

当一整段记录挤在小屏幕上，长按曲线放大附近的时刻。点左右箭头每次只走一条，点「总览」回到原曲线。位置条标出当前可见范围。模拟器中也可以点「精读」或在屏幕获得焦点后按 Z。

![在 LVGL 上长按曲线进入精读，逐条查看、补录并返回总览](docs/detail.webp)

[128 像素圆屏操作与接入](docs/DETAIL.md) · [模拟器截图](docs/detail.png) · [触摸测试](tests/detail.cjs)

### 遇到漏采怎么办

点「导入 CSV」→「缺测示例」→「应用记录」。拖到斜纹处或点「定位缺测」，可以看见断采时刻。点「补录」填入当时的实际读数。曲线和统计立即更新，其他时刻保持原位。

![触摸回看并补回四个缺测的温度值](docs/gaps.webp)

[缺测处理与 FreeRTOS 接入](docs/GAPS.md) · [缺行与空值 CSV](examples/data/temperature-gaps.csv) · [缺测回归测试](tests/gaps.cjs)

## 哪些像素需要重发

在预览下方点「刷新对比」，可以逐帧比较整块场景和局部刷新。框线标出 LVGL 实际提交的区域，取消高亮可看原画。选择「当前」倍速，可以看到快速播放跨分钟时仪表如何更新。

![同一秒的白屿湾，局部刷新把像素传输从 1290.0 KiB 减到 642.8 KiB](docs/refresh.png)

局部刷新默认开启。33 种预设的对照中，1 倍速下合计少传 50.1% 的 RGB565 像素数据，60 倍速少传 41.5%，900 倍速没有节省。这里仅测量模拟器的传输量。部分小屏会增加提交次数，真机效果取决于屏幕和驱动。调用 `shore_set_partial(ui, false)` 可切回整块场景刷新。

[测试方法和接入示例](docs/REFRESH.md) · [1,584 组测试数据](docs/refresh.csv)

## 换屏后的触摸校准

在模拟器里点「触摸校准」，跟着亮圈点四个角，再点第五个验证点。通过后可以直接试拖潮汐曲线。校准期间支持按 Esc 退出。

![第三个校准目标，480×320](docs/touch-targets.png)

ESP32-S3 示例默认保留手动轴向选项。打开 `SHORE_CALIBRATE` 后可以在板上采样，并从串口取得可复用的面板配置。浏览器模拟的是虚拟传感器，真实屏幕需要单独校准。详见 [五点校准、坐标映射与接入](docs/TOUCH.md)。

## 触摸操作

| 操作 | 效果 |
| --- | --- |
| 轻点海面 | 暂停或继续，动画和模拟时间一起停止 |
| 长按海面 | 在潮汐仪表与全景时钟之间切换，保留时刻及播放状态 |
| 长按倍速数字 | 打开时分滚轮。点勾确认并暂停，点叉取消并恢复原播放状态 |
| 轻触已收起控件的全景时钟 | 唤醒控件，首次触摸不会改变播放、倍速或海湾 |
| 横向滑动海面 | 左滑跳至下一次高低潮，右滑返回上一次 |
| 点按或拖动曲线 | 定位到一天中的一个时刻，同时暂停播放 |
| 轻点海湾名 | 轮换三个海湾，更新潮差、潮次、地形和地标 |
| 点按潮高信息行 | 跳到下一次高低潮 |
| 点播放标志或右侧倍速数字 | 左侧切换播放，右侧循环 1×、60×、300×、900× |

全景时钟播放时静置 3 秒会收起海湾名和播放键。暂停后控件保持可见。通过 `shore_controls_visible(ui)` 可查询当前状态。

模拟器中点右侧的时钟数字，可输入精确到分钟的时刻并暂停。屏幕获得焦点后，`Shift` 加左右方向键每次微调一分钟，支持跨日。空格可切换播放，方向键左右各移动 15 分钟，`V` 切换视图，`T` 轮换仪表配色。圆屏的播放键在下方，横竖屏在右上方。

## 屏幕适配

| 形状 | 模拟器预设，单位为像素 | 布局 |
| --- | --- | --- |
| 横屏 | 160×128、240×135、280×140、320×170、320×240、480×272、480×320、536×240、800×480、1024×600 | 宽度至少 256 且宽高比达到 1.9 时左右分栏 |
| 竖屏 | 128×160、135×240、170×320、240×280、240×320、240×536、320×480、320×536、368×448、410×502、480×800 | 窄屏会将下次潮时拆到第二行，空间不足时省略 |
| 方屏 | 128×128、160×160、240×240、320×320、360×360、480×480 | 小尺寸保留潮高、趋势和曲线，隐藏部分文字与刻度 |
| 圆屏 | 160×160、240×240、360×360、412×412、466×466、480×480 | 时钟居中，缩短曲线，播放控件移至底部 |

除这 33 个预设外，模拟器也接受自定义尺寸。每边 128 至 1024 像素，总计最多 655,360 像素，长短边比不超过 2.8。圆屏的宽高相等。限制来自模拟器帧缓存和布局范围。

<p><img src="docs/day.png" alt="竖屏白昼" height="240">　<img src="docs/night.png" alt="圆屏星夜" height="240">　<img src="docs/dawn.png" alt="窄横屏晨曦" height="150"></p>

布局读取 LVGL 父容器的可用尺寸，在尺寸变化时重排。矩形和方形使用 `SHORE_RECT`，圆屏请提供正方形父容器并选择 `SHORE_ROUND`。圆形裁切由物理表盘或模拟器实现。在矩形屏上模拟圆形时，还需给外层容器设圆角并开启子对象裁切。预设覆盖的是 UI 布局和输入坐标，屏幕控制器、总线和触控驱动由板级工程提供。

## 在已有工程里接入

把仓库放进 ESP-IDF 工程的 `components/shore_ui/`。在使用它的组件中将 `shore_ui` 加入 `PRIV_REQUIRES`。组件清单固定使用 LVGL 9.6.0~1，已有工程需统一 LVGL 版本。普通 CMake 工程先创建 `lvgl::lvgl`，再 `add_subdirectory(ShoreUI)` 并链接 `shore_ui`。

```c
#include "shore_ui.h"

shore_ui_t *open_bay(lv_obj_t *parent)
{
    shore_config_t cfg = SHORE_DEFAULT;
    cfg.minute = 17 * 60 + 42;
    cfg.speed = 60;
    cfg.shape = SHORE_RECT;
    cfg.theme = SHORE_SAND;
    cfg.panorama = false;
    cfg.still = false;
    return shore_create(parent, &cfg);
}
```

初始化好 LVGL 显示器后，在 LVGL 线程内调用 `open_bay(lv_screen_active())`，保留返回的句柄并检查是否为 `NULL`。已有触控输入只需向 LVGL 提供正确方向的 `LV_INDEV_TYPE_POINTER` 坐标。采用 `esp_lvgl_port` 时，从其他 FreeRTOS 任务访问界面要用 `lvgl_port_lock` 和 `lvgl_port_unlock`，不要再启动第二个 LVGL 处理循环。

- `shore_get` 和 `shore_set` 用于读写播放状态。无触屏时可从按键事件调用 `shore_action(ui, SHORE_NEXT)` 等命令。
- `SHORE_DEEP`、`SHORE_SAND`、`SHORE_OLED` 分别对应深海、浅沙和纯黑仪表。配色独立于海面的昼夜变化。按键可绑定 `SHORE_CHANGE_VIEW` 或 `SHORE_CHANGE_THEME`。
- `cfg.still = true` 关闭海浪与风车等逐帧动画，时钟继续走，触摸仍能改变界面。适合低速 SPI 或使用真实时间流速的展示屏。模拟进度由 LVGL 时钟驱动，示例不自动校时。
- `shore_cancel_touch(ui)` 可在驱动丢失触点时取消未完成的点按，已拖动的时间轴保留当前位置。
- 每个实例有自己的状态和定时器。删除 `shore_object(ui)` 或其父容器会释放关联状态，删除后不要继续使用句柄。
- 可单独使用下述两个控件。完整接口、数值范围及动作枚举见 [shore_ui.h](include/shore_ui.h)。

### 单独使用时间轴

适合展示一段记录，例如室温或亮度随时间的变化。输入 2 到 97 个等间隔样本，先将数值映射至 0 到 1000。控件会复制样本。拖动时发送 `LV_EVENT_VALUE_CHANGED`，程序设置游标不会触发回调。

```c
static void on_seek(lv_event_t *event)
{
    shore_timeline_t *chart = lv_event_get_user_data(event);
    unsigned position = shore_timeline_cursor(chart);
    // position 为 0 到 1000，可换算为采样下标或回放时间。
    (void)position;
}

void show_curve(lv_obj_t *parent)
{
    shore_timeline_t *chart = shore_timeline_create(parent);
    if (!chart) return;
    const uint16_t data[] = {170, 320, 810, 630, 430, 860, 550};
    shore_timeline_data(chart, data, 7);
    shore_timeline_ticks(chart, false);
    shore_timeline_theme(chart, SHORE_DEEP);
    shore_timeline_colors(chart, 0x54e1ce, 0xffae6c);
    shore_timeline_seek(chart, 500);
    lv_obj_t *obj = shore_timeline_object(chart);
    lv_obj_set_size(obj, lv_pct(100), 86);
    lv_obj_add_event_cb(obj, on_seek, LV_EVENT_VALUE_CHANGED, chart);
}
```

### 单独使用海岸场景

```c
shore_scene_t *scene = shore_scene_create(parent);
if (scene) {
    lv_obj_set_size(shore_scene_object(scene), lv_pct(100), 150);
    shore_scene_set(scene, 1062, 370, 0, 0);
}
```

`scene` 后的四个参数依次为当天分钟数、归一化水位、海湾编号和动画帧号。独立场景不自建定时器，按需要更新即可。全套界面默认每 125 毫秒推进一次，分钟变化才更新曲线游标。速度按 LVGL 经过的毫秒数计算。

![长按海面后的松岬港全景时钟](docs/panorama.png)

## 构建与验证

- [ESP32-S3 示例和引脚配置](examples/esp32s3/README.md) 使用 ESP-IDF 5.5、FreeRTOS、esp_lvgl_port 2.9.2、ST7789 和可选 FT6x36。
- [重建浏览器模拟器与运行测试](docs/BUILD.md) 说明如何生成单文件 HTML、导出 LVGL 帧以及重新生成字体。
- [开源项目调研与设计选择](docs/REFERENCES.md) 记录项目的选题来源和差异。
- 在仓库根目录运行 `node tests/refresh.cjs --panel`，检查带 24 行 RGB565 缓冲区时的逐帧一致性及刷新区域。
- 在仓库根目录运行 `node tests/smoke.cjs`，可直接验证随库附带的模拟器。运行 `node tests/calibration.cjs` 检查五点校准、触摸方向和异常输入。重建后还可运行 `node tests/widgets.cjs build` 验证两个独立控件。

### 资源开销

海岸采用 RGB565 纹理，按整数倍放大，像素上限由 `SHORE_ART_PIXELS` 控制。默认 42,000 像素，最多 84,000 字节，约 82 KiB。`shore_texture_bytes(ui)` 返回当前纹理字节数。内存分配失败时会降低纹理分辨率重试。320×240 示例的两个 24 行 DMA 缓冲共用 30 KiB。还需为 LVGL、任务栈、总线和系统保留内存。这里的数值是缓冲区大小，不代表整机峰值或实测帧率。大尺寸屏需结合实际带宽选择刷新周期和缓冲策略。

## 许可

ShoreUI 的原创代码使用 [MIT](LICENSE)。模拟器包含 LVGL 及字形子集，分别遵循原始许可，见 [licenses](licenses)。随附的模拟器和源码均可离线查看。
