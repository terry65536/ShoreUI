# 重建与测试

## 浏览器模拟器

已有 `sim/ShoreUI.html` 时直接打开即可。源模板 `sim/index.html` 没有嵌入二进制数据，需要构建后才能使用。修改 C 代码后可重新生成。

工具版本为 Zig 0.14.1、Python 3 和 Node.js。将 `zig`、`python` 和 `node` 加入路径。构建脚本只用 Python 标准库，Node 测试不需要 npm 包。先构建一次 ESP-IDF 示例，即可在 `examples/esp32s3/managed_components/lvgl__lvgl` 找到匹配的 LVGL 源码，也可以单独下载 [LVGL 9.6.0~1](https://components.espressif.com/components/lvgl/lvgl/versions/9.6.0~1)。

只想验证随库发布的 HTML 时，在仓库根目录运行 `node tests/smoke.cjs` 即可。该命令不需要编译器或联网。

要从源码重新构建，在仓库根目录运行以下命令。

```sh
python sim/build.py examples/esp32s3/managed_components/lvgl__lvgl build
node tests/smoke.cjs build/ShoreUI.html
node tests/calibration.cjs build/ShoreUI.html
node tests/frame.cjs build/shore.wasm 480x320 240x240x1x1320x2x0x2 480x320x0x1062x1x1x0x1
```

- 第一个命令把 LVGL、组件和模拟器宿主编译到 `build/shore.wasm`，再把模块与许可嵌入 `build/ShoreUI.html`。更新随库发布的模拟器时，用生成文件替换 `sim/ShoreUI.html`。
- 第二个命令从 HTML 解出实际的 WASM，检查脚本语法、模块导入、颜色变化、按压和滑动、跨日、三组模型的时间范围以及反复切换尺寸。它不验证浏览器 DOM、显示器硬件或触控电路。
- 第三个命令将预设、校准控制器与指针事件送入 WASM，验证方向、边界、错误重试和校准后的拖动。已有离线模拟器时直接运行 `node tests/calibration.cjs`。
- 第四个命令在当前目录输出 PNG。参数格式为 `宽x高x是否圆屏x当天分钟数x海湾编号x是否播放x仪表主题x是否全景`。从第三项开始均可省略。布尔值取 0 或 1。海湾 0、1、2 依次是白屿湾、松岬港、月牙岛，主题 0、1、2 依次是深海、浅沙、纯黑。示例的第二张图是 22 时月牙岛的纯黑圆盘，第三张图是松岬港的全景时钟。

`sim/host.c` 把 LVGL 的局部刷新结果汇总成模拟屏幕，浏览器只负责显示像素和转发指针输入。宿主的整幅帧缓存不编入 ESP32-S3 固件。多种界面尺寸共用同一个二进制模块。

### 单独验证控件

在运行 `sim/build.py` 后，可执行以下命令。参数是上一步的构建目录。

```sh
node tests/widgets.cjs build
```

脚本复用 `cc.rsp` 和当前编译环境，单独链接 [widgets.c](../tests/widgets.c) 生成 `widgets.wasm`。它通过公开接口在一个 LVGL 页面里创建海岸和曲线，改动原采样数组后比较像素，拖动曲线检查回调，再改动海岸并验证曲线画面没变。最后循环创建两个界面，分别修改状态、调整父容器尺寸、删除实例并推进定时器。附加的测试函数只存在于测试模块。

## 字体

随库附带 `src/fonts`，日常构建无需重新生成。中文采用 [Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc)，数字采用 [Space Grotesk](https://github.com/google/fonts/tree/main/ofl/spacegrotesk)。字形子集使用 4 bpp，12 至 26 像素含中文和单位，更大字号只包含数字及标点。LVGL 自带的 Montserrat 许可也随包附上。

新增中文文案时，把所需字加入 `tools/fonts.py` 中的 `cn`。仅供校准用的 `wizard` 字符集打包在 12、16 和 22 像素三个字号里。在一个临时目录里放入上述两个可变字体，分别命名为 `notosanssc.ttf` 和 `spacegrotesk.ttf`，然后运行以下命令，将最后一行的仓库路径改为实际路径。

```sh
python -m pip install fonttools
npm install lv_font_conv@1.5.3
python /path/to/ShoreUI/tools/fonts.py
```

## 0.31.0 触摸滤波验证

第一条命令直接读取随库模拟器。其余命令使用上面构建的 `build/` 和已安装的 Python Playwright 与 Chromium。最后一条只编译自己刚导出的可信头文件。测试使用示例驱动的读取和取消函数，模拟 I²C 输入、LVGL 输入结构和校准向导界面。

```sh
node tests/filter.cjs sim/ShoreUI.html
python tests/filter.py build/ShoreUI.html build/filter-samples
node tests/filter_driver.cjs build/filter-samples/filter.h build
```

也可单独运行 `node tests/filter_driver.cjs`，使用随库提供的 `examples/profiles/filter.h`。读取路径和参数解释见[触摸滤波实验室](FILTER.md)。

## 0.30.0 桌面倒计时验证

第一条命令可直接测试随库附带的模块。其余从仓库根目录运行，使用前面构建的 `build/` 和本地 Python Playwright 的 Chromium。浏览器离线执行，导出两个可信示例到独立目录。最后两条用相同 LVGL 配置重新编译导出的 C 头文件，比较各页面的原始 RGB565 输出。

```sh
node tests/desk_countdown.cjs sim/ShoreUI.html
node tests/widgets.cjs build
python tests/desk_countdown.py build/ShoreUI.html build/focus-samples
node tests/desk_export.cjs build build/focus-samples/focus-bay.h build/focus-samples/focus-bay.html
node tests/desk_export.cjs build build/focus-samples/focus-dusk.h build/focus-samples/focus-dusk.html
```

覆盖 33 个预设和 9 个边界尺寸、三种主题、不同缓冲区、首帧前连续触摸、跨页计时、局部刷新、同屏双实例、父对象销毁和导出重放。见[交互与接口说明](DESK_COUNTDOWN.md)。

## 0.29.0 专注倒计时验证

在项目根目录运行下列命令。第一条直接检查随库模拟器。其他命令使用前面构建的 `build/`。浏览器测试需要已安装 Python Playwright 及 Chromium，执行期间离线运行。最后一条仅对自己刚生成的可信 C 文件执行。

```sh
node tests/countdown.cjs sim/ShoreUI.html
node tests/widgets.cjs build
python tests/countdown.py build/ShoreUI.html build/countdown-samples
node tests/countdown_export.cjs build build/countdown-samples
```

覆盖 33 个预设和 8 个边界尺寸、三个主题、分块刷新、指针取消、计时回绕、回调内删除、多实例和浏览器导出重放。省略最后一条的第二个参数时，只对比自带的默认头文件和演示。详细操作见[专注倒计时](COUNTDOWN.md)。

## 0.28.0 灯光触区验证

从项目根目录执行。编译测试只使用本地已知的导出源码。

```sh
node tests/light.cjs build/ShoreUI.html
python tests/light_reach.py build/ShoreUI.html build/lamp-samples
node tests/light_reach.cjs build/ShoreUI.html build/lamp-samples/light-layouts.csv
node tests/themed_export.cjs build build/lamp-samples amber light
node tests/desk_export.cjs build build/lamp-samples/amber.h build/lamp-samples/amber.html
node tests/widgets.cjs build
```

覆盖两套布局、实例隔离、手势中切换保护、39 档色温、五点触摸和逐像素恢复。浏览器测试运行在离线 Playwright Chromium 中，检查 33 组多屏画面、毫米与原生像素 CSV、版本 4 方案和导出。再编译两个灯光 C 函数和一个桌面头文件，分别比较 33 帧和 231 帧。[演示和用法](LIGHT_TOUCH.md)

## 0.27.0 实物尺寸验证

执行模拟器构建后，`build/scale.html` 可独立打开。下列命令在项目根目录运行。

```sh
node tests/scale.cjs
python tests/scale.py build/ShoreUI.html build/scale-samples
```

Node 测试使用已有的触区数据独立检查 33 种规格的毫米、英寸、像素密度，以及恰好达到和略低于参考值的情况。Python 测试使用离线 Playwright Chromium，检查五个视图、键盘与触摸、移动布局、选点保留、异常输入、下载内容和 SVG 尺寸。对照 [SVG 样例](../examples/data/scale-round.svg) 的纸面长度时，务必检查实物标尺。测试不会驱动打印机或连接设备。[完整说明](SCALE.md)

## 0.26.0 触摸布局与方案验证

完成上方模拟器构建后，在项目根目录运行。Python 测试使用 Playwright 的无界面 Chromium。Node 测试使用构建目录的 `cc.rsp` 和 Zig。请只编译本地测试生成的源码。

```sh
python tests/layout_project.py build/ShoreUI.html build/harbor-samples
node tests/themed_export.cjs build build/harbor-samples harbor
node tests/desk_export.cjs build build/harbor-samples/harbor.h build/harbor-samples/harbor.html
```

检查试触回传、三种方案格式、取消、撤销、无效文件、换屏、移动端和离线导出。第二条命令编译浏览器下载的六个 C 文件，在 33 种规格上逐像素比较三个页面，共 99 帧。第三条编译导出的桌面头文件，对照桌面演示的 231 帧。样例与接入方法见[触摸布局与方案](LAYOUT_PROJECT.md)。

## 0.25.0 大触区布局验证

`sim/build.py` 同时生成 `reach.html` 和 `atlas.html`。在仓库根目录执行以下命令，第二条使用第一条实际下载的 CSV。

```sh
python tests/reach.py build/ShoreUI.html build/reach-samples
node tests/reach.cjs build/ShoreUI.html build/reach-samples/touch-layouts.csv
node tests/widgets.cjs build
```

浏览器测试使用 Python Playwright 和 Chromium 离线试用两种布局。Node 测试在 33 种预设和 14 种边界规格上点击每个区域内最大正方形的四角与中心，再检查切换布局、长按、取消、主题和返回标准布局后的完整帧。最后一条编译并验证 C 接口在偏移容器内的行为。见[大触区说明](LARGE_TOUCH.md)。

## 0.24.0 触摸热区验证

构建完成后执行以下命令。浏览器测试需要 Python 的 Playwright 和 Chromium。

```sh
node tests/targets.cjs build/ShoreUI.html
python tests/targets.py build/ShoreUI.html build/target-samples
node tests/widgets.cjs build
```

第一条穷举三值 3 × 3 图，并使用 LVGL 模拟指针检查 39 种规格的实际操作。第二条离线检查热区开关、选点、CSV、取消、原始文件和嵌入模拟器。第三条用 C 代码验证短缓冲区、写入边界、空仪表、偏移和改尺寸。详见[热区说明](TARGETS.md)。

## 0.23.0 屏型总览验证

运行 `sim/build.py` 时会在模拟器旁生成独立的 `atlas.html`。构建脚本使用随库的 `examples/projects/themed.shore.json` 作为仪表演示数据。测试需要 Python 的 Playwright、Chromium 和 Pillow。在仓库根目录执行以下命令，输出目录可省略。

```sh
python tests/atlas.py build/ShoreUI.html build/atlas-samples
```

测试离线打开两个页面，读取浏览器实际下载的 ZIP，逐屏用独立的 WASM 实例核对像素和清单。另检查圆屏的两种 RGB565 字节序、切换主题与停止导出、74 种规格分页、主屏及三屏换屏和窄屏布局。详见[屏型总览](ATLAS.md)。

## 0.22.0 时分滚轮验证

构建模拟器后，在仓库根目录运行以下命令。

```sh
node tests/timewheel.cjs build/ShoreUI.html
python tests/timewheel.py build/ShoreUI.html build/wheel-samples
node tests/widgets.cjs build
```

第一条使用实际 WASM 指针驱动，在 33 个预设与 6 个边界尺寸上覆盖三种主题设置、短按与长按、午夜回绕、滑动、撤销、无操作时的刷新和局部重绘一致性。第二条使用 Playwright 离线运行 Chromium，验证五点校准、三屏草稿、桌面换页和四种屏形的互动演示。第三条编译[表单示例](../examples/timewheel/clock_form.h)，检查两个独立控件的事件、步长、颜色、非零偏移、改尺寸和释放。

## 0.21.0 方案配色验证

在仓库根目录完成模拟器构建后运行以下命令。

```sh
python tests/themed.py build/ShoreUI.html build/themed-samples
node tests/themed_export.cjs build build/themed-samples
node tests/desk_export.cjs build build/themed-samples/themed.h build/themed-samples/themed.html
```

第一条通过 Playwright 在离线 Chromium 中操作工坊、导入方案、恢复内置主题并撤销载入。测试逐像素核对海岸、传感器和灯光三类多屏预览，保存三类视图在矩形和圆屏上的六段接入代码、桌面头文件、互动演示及截图。省略两个参数会使用随库的模拟器和临时目录。

第二条用 Zig 编译六段接入代码，在 33 种屏幕上和单屏演示逐像素比较。第三条编译导出的桌面头文件，逐像素对照同一配色和读数的 HTML 桌面。可将第三条命令的最后两个参数替换为 `examples/profiles/themed.h` 和 `examples/demos/themed.html` 复测随库示例。只编译自己生成或信任的代码。

## 0.20.0 主题工坊验证

```sh
node tests/palette.cjs
python tests/palette.py
node tests/widgets.cjs build
node tests/palette_export.cjs build
```

- 第一条直接运行离线模拟器中的 LVGL。33 种预设加 6 种边界尺寸，覆盖 9 种模式。检查 351 组换色与还原画面、1,404 次非法色值写入，以及键盘草稿、曲线选点和常用色。
- 第二条使用 Python Playwright 和 Chromium 在离线模式验证三屏、移动端、HEX、取色盘、对比度、撤销、导入、导出、独立演示和主方案隔离。用 `python tests/palette.py build/ShoreUI.html samples` 可保存样本和截图。模拟器构建时也生成 `build/palette.html`。
- 后两条使用上文的 Zig 构建目录。组件测试覆盖配色复制、同屏实例、后加入的传感器、键盘继承与主题恢复。将两份随包附带的可信 C 配色头文件分别重新编译，对照 594 帧画面和两份配色 JSON。
- 使用本地 ESP-IDF 5.5 编译参数与缓存依赖，交叉编译 96 种示例配置，链接 21 份 ESP32-S3 ELF。覆盖海岸、灯光、仪表、桌面、刻度尺和取色盘的本地主题设置。未烧录实机。

## 0.19.0 触摸取色盘验证

```sh
node tests/picker.cjs
python tests/picker.py
node tests/widgets.cjs build
node tests/picker_export.cjs build
```

- Node.js 验证 33 种预设与 6 种边界尺寸，覆盖 3 个主题。1,521 帧局部更新与完整重绘逐像素一致。每组从正右拖到正下方的刷新面积占全屏至多 24.40%，此比例只对应这组模拟手势。
- Python Playwright 和 Chromium 在离线模式验证触摸、键盘、长按、色值校验、导出与重开、主方案隔离。可传入 `build/ShoreUI.html` 和样本目录作为两个参数。构建同时生成 `build/picker.html`。
- 后两条使用上文的 Zig 构建目录。组件测试枚举 16,777,216 种 RGB888 颜色，验证转为 HSV 后再转回原色，并逐项核对 RGB565。导出测试编译两套可信的随包 C 配置，核对 396 帧原生画面。
- 使用 ESP-IDF 5.5 本地缓存依赖和编译参数，交叉编译 72 种示例配置，链接 15 份 ESP32-S3 ELF。没有烧录实机。
- 色盘纹理和字体已随包提供。需要重新生成时，在前述字体临时目录运行 `tools/picker_assets.py`，使用相同的 Space Grotesk 字体和转换器。

## 0.18.0 精确输入验证

```sh
node tests/keypad.cjs
python tests/keypad.py
```

- 第一条仅需 Node.js。33 种预设和 6 种边界尺寸配合 3 个主题，检查 1,872 个键区、1,404 帧双缓冲配置下的 RGB565 画面和 204,123 次定点输入，覆盖两位小数下全部 199,999 个原始数值。
- 第二条需要 Playwright 和 Chromium，离线验证触摸、物理按键、取消、导出和重新打开。重建模拟器时还会生成 `build/keypad.html`。可传 `python tests/keypad.py build/ShoreUI.html samples` 保存桌面与手机截图。字体已随包提供，重建方式同前文，脚本为 `tools/keypad_fonts.py`。
- 下方的组件测试也覆盖独立键盘的回调、位置偏移、按住时改尺寸和对象复用。用本地 ESP-IDF 5.5 编译参数及缓存依赖交叉编译了 64 种示例配置，链接 13 份 ESP32-S3 ELF，包含键盘启动页。未烧录实机。

## 触摸刻度尺验证

```sh
node tests/ruler.cjs
python tests/ruler.py
node tests/widgets.cjs build
node tests/ruler_export.cjs build
```

- 第一条使用离线模拟器内的 LVGL，覆盖 33 种预设、6 种边界尺寸、3 个主题与 5 个用途。比较两种缓冲下的原生像素，检查数值、事件、触摸取消、越界、键盘输入和空闲重绘。
- 第二条需要 Python Playwright 和 Chromium。可传入模拟器路径与新的样本目录，保存从网页导出的头文件、演示和截图。用上文的构建命令可同时生成 `build/ShoreUI.html` 和 `build/ruler.html`。后者对应随库提供的 [ruler.html](../examples/demos/ruler.html)。
- 后两条使用 Zig 构建目录。分别运行多实例与生命周期测试、编译三套可信的本地配置并核对 495 帧 C 与 HTML 画面。每个预设核对初始、滑条定位、键盘打开、草稿和取消五个状态。字体子集已随包提供。需要时可在前文的字体临时目录下运行 `tools/ruler_fonts.py` 重建。

## 0.16.0 同刻对照验证

```sh
node tests/compare.cjs
python tests/compare.py
node tests/widgets.cjs build
node tests/desk_export.cjs build examples/profiles/compare.h examples/demos/compare.html
node tests/desk_export.cjs build examples/profiles/compare-overnight.h examples/demos/compare-overnight.html
```

- Node.js 使用独立的时间表核对双向逐点查看、错开的间隔、午夜、补录、不同日号和窗口淘汰。33 个预设与 6 个边界尺寸各测 3 种主题，并对照不同绘制缓冲区的 RGB565 画面。
- Python 使用离线 Playwright 和 Chromium，检查触摸、长按、方向键、回放、次日开关和导出范围。可追加模拟器 HTML 路径和一个空目录，保存本次导出的演示、头文件、方案和截图。
- 最后三条使用前面重建的 Zig 构建目录，检查空数据与多实例，并将导出的两套 C 配置与 HTML 启动画面逐像素比较。

## 0.15.0 采样队列与回放验证

```sh
node tests/feed.cjs
python tests/feed.py
node tests/widgets.cjs build
```

- 第一条从离线模拟器提取 WebAssembly，用独立时间窗口对照 33 个预设上的 10,428 条样本，覆盖跨日、环形缓冲、回看、缺测、补录、冲突、过期、最大序号和局部刷新。
- 第二条需要 Python Playwright 和 Chromium。使用离线的独立页面和嵌入预览，验证逐条和分组操作、错误文件、数据隔离及窄屏布局。可追加模拟器 HTML 的路径和空目录以保存截图。
- 第三条使用上文生成的 Zig 构建目录。测试专用的 `tests/rtos` 模拟一个容量为二的先进先出队列，检查零等待、预算、队满、补录和释放。该目录不参与正常的模拟器或固件编译。
- 本版使用 ESP-IDF 5.5 本地缓存依赖交叉编译 40 种示例配置，链接 7 份 ESP32-S3 ELF，包含实际 FreeRTOS 队列接口。没有烧录或验证硬件调度、传感器和触控。操作方式见[采样接入](FEED.md)。

## 0.14.0 多项传感器验证

第一条命令只需要 Node.js。第二条需要 Python Playwright 和配套的 Chromium。第三条和第四条使用上面重建的 Zig 构建目录。

```sh
node tests/sensors.cjs
python tests/sensors.py
node tests/widgets.cjs build
node tests/desk_export.cjs build examples/profiles/sensors.h examples/demos/sensors.html
```

- `sensors.cjs` 在 33 种预设和 9 种边界尺寸上对照两种绘制缓冲区。逐项更新后，读取 LVGL 的提交区域并与整屏重绘比较。另测两项组合、重复注册、触摸取消、午夜、缺测、隐藏页面和历史环绕。
- `sensors.py` 检查从单项切换到三项再切回的导出范围、页面操作、还原与移动端布局。还可在命令末尾传入模拟器 HTML 路径和新的空目录保存样本。
- `widgets.cjs` 测试两个桌面分别注册两种和三种仪表，在非零位置更新各自的历史。
- `desk_export.cjs` 对比 C 头文件和 HTML 演示。三项桌面会核对总览、主屏、海岸、灯光和三种仪表。也可将最后两个参数换成配对的 `sensors-round` 或 `sensors-midnight` 文件。只编译来自可信来源的代码。

## 0.13.0 触屏桌面验证

在仓库根目录运行。第一项只需要 Node.js，HTML 路径可以省略。第二项需要 Python Playwright 和配套的 Chromium。第三、四项需要先运行上面的 Zig 构建命令。

```sh
node tests/desk.cjs sim/ShoreUI.html
python tests/desk.py
node tests/widgets.cjs build
node tests/desk_export.cjs build
```

- `desk.cjs` 检查 33 种预设和 9 种边界尺寸，每种使用三套场景。对比不同分块下的桌面、仪表和灯光。海岸曲线的斜线边缘可能随分块改变几个像素，因此分别与相同分块下的独立海岸页比较，返回条单独对照。可在命令末尾增加上一版模拟器路径作为海岸基准。
- `desk.py` 离线加载方案，操作桌面预览并实际下载 HTML 和 C 头文件。可传入模拟器路径和一个新的空目录以保留样本。
- `widgets.cjs` 检查两个桌面在同一父容器中的事件隔离、更新、缩放和删除。
- `desk_export.cjs` 将示例头文件编译进独立的测试模块，与 HTML 桌面在 33 种预设下比较四个页面。可在构建目录参数后依次传入自己导出的可信头文件和配套 HTML。比较采用动画第零帧，与固件启动一致。运行测试不会烧录设备。

## 0.12.0 本地方案与演示验证

上面的构建命令会把 `sim/device.js`、`sim/project.js`、`sim/project.css` 和 `sim/player.html` 嵌入模拟器。只有模拟器构建启用 `SHORE_SIM_SNAPSHOT`，用于读取和恢复海岸动画进度。

安装了 Python Playwright 和配套的 Chromium 后，在仓库根目录运行以下测试。默认使用随库提供的 HTML，输出写入临时目录。也可指定重建的 HTML 和一个新的空目录，保留生成的演示、方案和截图。

```sh
python tests/projects.py
python tests/projects.py build/ShoreUI.html build/project-samples
```

测试在无头 Chromium 中离线运行，核对三种演示的首帧像素、触摸与键盘、动画与全景、缺测、数据范围、三屏尺寸和面板恢复。它还会载入异常文件，检查取消、延迟返回和撤销逻辑。详见[方案说明](PROJECTS.md)。

## 0.11.0 灯光调节器验证

构建时会嵌入 `sim/light.js` 和 `sim/light.css`。调光器使用单独的 `shore_l` 字形子集，源文件随包附带。补充字形时可按上节准备字体，在临时目录里运行 `tools/light_fonts.py`。

```sh
node tests/light.cjs
python tests/light.py
```

第一条直接使用随包发布的 HTML。33 种预设外加 6 种边界尺寸，组合 3 套主题，检查角度扫描、两端限位、39 个色温值、取消点击、空闲刷新和不同缓冲的像素一致性。另测 7,800 种参数组合与错误输入。

第二条需要 Python、Playwright 和对应的 Chromium。脚本在离线无窗口浏览器中检查校准后的触摸、128 像素圆屏、三屏同步、页面切换、代码与 PNG 导出。使用 `python tests/light.py build/ShoreUI.html build/light` 可将导出结果保存到指定目录。建议使用空目录以避开同名文件。

在重建后运行 `node tests/widgets.cjs build`，额外验证 16 种输出满量程、两块控件的独立事件、非零位置、按下时调整大小和释放。详见[灯光接入说明](LIGHT.md)。

## 0.10.0 多屏验证

构建脚本会把 `sim/multiscreen.js` 和 `sim/multiscreen.css` 内联进 HTML。更新这两个文件后也要重建。使用模拟器本身无需安装 Python 或 Playwright。

要复现[多屏测试](../tests/multiscreen.py)，请在有 Python 3、Playwright Python 包和对应 Chromium 的环境中，从仓库根目录运行下面任一命令。第二个参数是可选的截图输出目录，使用空目录可避免与之前的同名图片冲突。

```sh
python tests/multiscreen.py
python tests/multiscreen.py build/ShoreUI.html build/multiscreen
```

测试在独立的无窗口 Chromium 中打开本地 HTML，浏览器上下文离线。核对 33 种尺寸的潮汐、含缺测的总览与精读，并检查实际下载的五张 PNG。另测跨日、长按、指针取消、同时触摸、按住时关闭、主屏隔离和 320 至 1360 像素宽的布局。详见[验证范围](MULTISCREEN.md)。

## 0.9.0 面板适配验证

- 从仓库根目录运行 `node tests/panel.cjs`。覆盖 7 个预设和 2 个自定义尺寸，支持方形尺寸的圆形可视区。配合四个方向和 4、16、24、48 行缓冲，共 192 组。验证 6 个 RGB565 色块、边界、触摸结果和取消操作，逐像素对比各组缓冲的初始与五点完成画面。
- `node tests/panel_config.cjs` 需要 Zig 0.14.1 和可写的当前目录。它导出配置并编译真正的 [shore_display.h](../examples/esp32s3/main/shore_display.h)，检查 8 种配置、289,600 个像素的触摸变换和 9 个预期编译失败的错误配置。该测试创建独立临时目录，成功时清理本次生成的测试文件。
- 重建之后运行 `node tests/widgets.cjs build`，检查验屏控件在不同偏移容器中的局部坐标、实例隔离、事件、尺寸变化、重置与释放。无窗口浏览器另验证 320 像素窄屏、圆屏触控、回读和错误恢复。
- [面板指南](PANEL.md)中的 240 × 135 样例用于交叉编译。物理颜色、地址偏移、板上 DMA 余量和触摸精度仍需在具体模组上验证。

## 0.8.0 精读验证

- 执行 `node tests/detail.cjs` 检查内嵌 LVGL。33 种预设加一块自定义 128 × 128 圆屏，覆盖三种传感器和三种主题，共 306 组。按 [双版本对比步骤](DETAIL.md) 提供 0.7.0 的 HTML，可核对每组返回总览后的像素。
- 另检查小圆屏逐条选中 96 个时刻、首次和末次按钮边界、长按释放、拖动中追加、取消触点、跨午夜、缺测补录和空闲刷新。重建后执行 `node tests/widgets.cjs build` 检查空仪表、实例隔离与尺寸变化。
- 无窗口 Chromium 在离线状态下验证长按、键盘、滑块、缺测补录、校准后的 128 像素圆屏、桌面预览稳定性和 320 像素宽页面。导出的 C 函数和接入示例通过 ESP32-S3 交叉编译。
- 使用 ESP-IDF 5.5 完整构建 320 × 240 横屏、FT6x36、开机校准、合成温度、缺测与精读同时启用的示例，应用镜像 793,680 字节。另编译 30 种 `main.c` 配置分支。测试没有烧录硬件，触控手感和性能还需实机验证。
- 工具 `tools/meter_fonts.py` 让 14 像素字库保留原有字符集和行高。新增的「精读」「总览」在该字号下使用 16 像素字库。

## 0.7.0 缺测验证

- 在仓库根目录执行 `node tests/gaps.cjs`。要检查重建版本，执行 `node tests/gaps.cjs build/ShoreUI.html`。另运行 `node tests/meter.cjs` 覆盖完整读数。
- 33 种屏幕 × 3 种读数 × 3 种配色，选择缺测时刻并补录。每组结果与直接载入完整数据的 LVGL 帧逐像素比较。另测全窗口缺测、负数舍入、真实零值、跨午夜、错误写入、96 条滚动与 CSV 导出再导入。
- 离线无窗口浏览器验证 320 像素窄屏、补录对话框、跨午夜文件、曲线触控、主题与屏幕切换以及生成代码。可用 [操作步骤与样例](GAPS.md) 手动复查。
- ESP-IDF 5.5 完整构建使用 ESP32-S3、320 × 240、FT6x36、开机校准和缺测演示，应用镜像为 786,416 字节。另对海岸、普通仪表及缺测仪表的 18 种 `main.c` 配置分支做交叉编译。未烧录，未验证实物触控和传感器。

## 0.6.0 验证记录

- 在项目根目录运行 `node tests/meter.cjs` 检查随包模拟器。测试重建版本时传入 `build/ShoreUI.html`。共 33 种屏幕 × 3 种读数 × 3 种配色，验证曲线定位、取消手势、回到最新值和原海岸状态恢复。
- 128 像素圆屏逐个选中 96 个样本，另验证 1,000 次连续追加、回看样本移出、跨午夜、负数舍入、非法输入不改变原记录、CSV 往返和三份示例文件。独立控件测试另检查双实例隔离、事件和删除。
- 通过独立无窗口 Chromium 加载本地文件，测试 CSV 文件导入、错误回退、导出和代码生成，以及触摸校准、窄屏和键盘操作。生成的跨午夜温度示例函数通过 ESP32-S3 交叉编译。与 0.5.0 对照的 5,518 帧海岸画面逐像素一致。
- ESP-IDF 5.5 完整构建为 ESP32-S3、320 × 240、FT6x36、开机校准和传感器演示，应用镜像 782,320 字节。另分别编译海岸和传感器模式的 12 种 `main.c` 配置分支。没有烧录，也未测量实际传感器和触摸硬件。
- `sim/build.py` 还会把 `sim/meter.js` 嵌入页面。新增标签和单位由 `tools/meter_fonts.py` 生成，沿用上面的字体目录与依赖。在相同临时目录执行 `python /path/to/ShoreUI/tools/meter_fonts.py` 即可重新生成 `src/fonts/shore_u*.c`。负号由控件绘制。

## 0.5.0 验证记录

- [局部刷新与实测方法](REFRESH.md) 给出了整块场景与局部刷新的逐帧对照和倍速测试表。在项目根目录运行 `node tests/refresh.cjs` 测试默认模拟器缓冲，`node tests/refresh.cjs --panel` 测试按屏宽计算的 24 行缓冲。
- 逐帧对照每次检查 5,518 帧，包括 33 种预设、非标准宽高比、长周期动画、跨日、手势、暂停和减少动画。另以 0.4.0 的离线模拟器为参考，在原缓冲容量下对比画面。测试还会把刷新框换算成字节数，与刷新回调累计值核对。
- 使用 `node tests/refresh.cjs --panel --matrix > measured.csv` 复现 [四档速度测试表](refresh.csv)。共 1,584 组，12,672 帧逐像素一致。时间按 LVGL 模拟时钟计算。
- `node tests/widgets.cjs build` 增加了 1,890 帧独立场景对照，覆盖父容器偏移、裁切、奇数尺寸、相位跳跃和 32 位计数回绕。
- 无窗口 Chromium 离线打开单文件页面，检查逐帧切换、取消高亮、倍速对比、关闭后状态、触摸校准互斥、窄屏和桌面布局。验证包括 320 像素宽的浏览器窗口、圆屏、窄竖屏及 1024 × 600 预设。
- ESP-IDF 5.5 使用 ESP32-S3 工具链分别编译开机校准、手动轴向、竖屏、关闭触摸、复用校准结果及整块场景刷新六个 `main.c` 分支。完整固件采用横屏、FT6x36、开机校准及默认局部刷新。未烧录或测量实物屏。

## 0.4.0 验证记录

- 33 组预设分别点按 5 个可见目标，经模拟 12 位传感器转换后，检查原有状态恢复和校准后的曲线拖动。另按每种尺寸 8 种输入方向、每组 36 个坐标计算，共验证 264 组配置及 9,504 个映射。圆屏外的测试点预期会被拒绝。
- 检查了重复点、共线、交叉、点错顺序、错误验证点、长按、触摸取消、失败重试以及中途切换分辨率。单独导出 128 像素圆屏等画面检查可读性。
- 页面事件通过无窗口脚本模拟，覆盖缩放后的指针坐标、退出和重试。记录的 [校准动图](calibration.webp) 取自同一页的渲染帧。本轮未接管桌面鼠标键盘，未做真机触控测试。
- 使用 ESP-IDF 5.5 和 ESP32-S3 工具链分别编译了启用向导、手动轴向、竖屏、关闭触摸及复用面板配置五种 `main.c` 编译分支。只有开机校准的横屏配置参与了本轮完整固件构建。

## 0.3.0 验证记录

- ESP-IDF 5.5 默认横屏配置启用 FT6x36，目标 ESP32-S3，应用镜像 771,088 字节。此版未在硬件上烧录，也未重编下方的竖屏变体。
- 33 个预设、4 个时段、3 种配色、2 个视图及独立控件回归通过。另检查了全景播放静置 3 秒、点击唤醒、再次点击调速、隐藏时长按返回和重复配置写入。
- 在 480×320 的模拟器中，设置 60 倍播放并开启减少动画。以 100 毫秒间隔重新提交 9 次相同配置，未产生额外的 LVGL 像素传输，再推进 125 毫秒，时钟如期进入下一分钟。
- 桌面浏览器在本地 HTTP 预览中验证了定位到 23:59 后暂停、按 Shift 加右方向键跨到 00:00、长按进入全景以及自动隐藏的操作提示。
- 首页动图取自发布版 WASM 的 RGB565 帧，手势由脚本发送给 LVGL 指针设备。视频中的设备边框和提示文字由后期制作，实际帧率取决于开发板与屏幕总线。

## 0.2.0 验证记录

交叉编译使用 ESP-IDF 5.5、LVGL 9.6.0~1 和 esp_lvgl_port 2.9.2，目标为 ESP32-S3。应用分区大小为 1 MiB。表中镜像大小只计算应用二进制文件。

| 项目 | 结果 |
| --- | --- |
| 320×240 横屏 | 默认配置，启用 FT6x36，应用镜像 770,576 字节 |
| 240×320 竖屏 | 关闭触摸，月牙岛，纯黑配色，全景时钟，减少动画，1 倍速，应用镜像 753,392 字节 |
| 预设与触摸 | 33 组预设分别检查 4 个时段，以及 3 种主题与 2 种视图。覆盖点按、拖动、左右滑动、倍速、切换海湾、暂停和跨日 |
| 边界 | 128 像素圆屏曲线、10 个直径的圆屏控制区、分栏临界点、非法尺寸、斜滑、跨键松手、取消触点和长按 |
| 模型与生命周期 | 3 个海湾共 4,320 个分钟采样。检查正午和午夜天体横向连续性。在已分配最大帧缓冲后连续挂载 80 次，WASM 线性内存容量保持不变 |
| 独立控件 | 采样复制、参数边界、拖动事件与程序定位、像素独立性、双实例状态隔离、12 轮容器重排与删除测试通过 |
| 浏览器 | 用本地 HTTP 预览同一份自包含 HTML，检查桌面和手机宽度、长按、拖动、切换配置、代码生成与截图。466×466 PNG 在预览中成功解码，内置浏览器未报告下载完成，可对预览图使用另存 |
| 验证边界 | 未连接实体模组。引脚、色序、触摸方向、实测帧率和峰值内存仍需上板检查 |

### 刷新量

在模拟器中设为 480×320、白屿湾、12 时 10 分、1 倍速，先绘制首帧，再推进 8 个 125 毫秒周期。测试只统计这 1 秒内 LVGL 局部刷新回调接收的 RGB565 字节数。

| 状态 | 字节数 |
| --- | ---: |
| 正常播放 | 1,320,960 |
| 减少动画，未跨分钟 | 0 |
| 暂停播放 | 0 |

正常播放的海面高度为 172 像素，对应 480 × 172 × 2 × 8 字节。减少动画后，跨分钟或触摸操作仍会产生刷新。实际总线还要发送控制命令，数据不能直接换算为整机功耗或真机帧率。

## 文件组织

| 位置 | 内容 |
| --- | --- |
| `include/shore_ui.h` | 外部接口和句柄生命周期 |
| `include/shore_palette.h`、`src/palette.c` | 独立实例的配色、派生颜色和内置主题还原 |
| `include/shore_timewheel.h`、`src/timewheel.c` | 时分滚轮、选值步长、触摸命中与按键 |
| `include/shore_picker.h`、`src/picker.c` | 触摸取色盘、常用色与定点颜色换算 |
| `include/shore_keypad.h`、`src/keypad.c` | 触屏数字键盘、定点数校验和独立输入事件 |
| `include/shore_ruler.h`、`src/ruler.c` | 刻度尺、滑条和按需打开的数字键盘 |
| `include/shore_meter.h`、`src/meter.c` | 传感器仪表、数据窗口、统计值和触摸回看 |
| `include/shore_testcard.h`、`src/testcard.c` | 独立验屏图、五点命中与触点坐标 |
| `sim/panel.js`、`examples/esp32s3/main/shore_display.h` | 面板参数、配置文件与固件校验 |
| `include/shore_touch.h`、`src/touch.c` | 不依赖 LVGL 的五点校准与坐标映射 |
| `include/shore_calibration.h`、`src/calibration.c` | LVGL 向导、触点采集与验证 |
| `src/model.c` | 演示用水位函数和相邻潮次 |
| `src/coast.c`、`src/scene.c` | 像素场景绘制、纹理尺寸与 LVGL 对象 |
| `src/timeline.c`、`src/paint.c` | 曲线控件、原生 LVGL 绘制和字体选择 |
| `src/shore_ui.c` | 布局、播放状态、手势和场景组合 |
| `examples/esp32s3` | 面板驱动、可选触控和 FreeRTOS 任务接入 |
| `sim`、`tests` | WebAssembly 宿主、单文件模拟器与回归测试 |
