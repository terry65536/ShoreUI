# 重建与测试

## 浏览器模拟器

已有 `sim/ShoreUI.html` 时直接打开即可。源模板 `sim/index.html` 没有嵌入二进制数据，需要构建后才能使用。修改 C 代码后可重新生成。

工具版本为 Zig 0.14.1、Python 3 和 Node.js。将 `zig`、`python` 和 `node` 加入路径。构建脚本只用 Python 标准库，Node 测试不需要 npm 包。先构建一次 ESP-IDF 示例，即可在 `examples/esp32s3/managed_components/lvgl__lvgl` 找到匹配的 LVGL 源码，也可以单独下载 [LVGL 9.6.0~1](https://components.espressif.com/components/lvgl/lvgl/versions/9.6.0~1)。

在仓库根目录运行以下命令。

```sh
python sim/build.py examples/esp32s3/managed_components/lvgl__lvgl build
node tests/smoke.cjs build/ShoreUI.html
node tests/frame.cjs build/shore.wasm 480x320 240x240x1x1320
```

- 第一个命令把 LVGL、组件和模拟器宿主编译到 `build/shore.wasm`，再把模块与许可嵌入 `build/ShoreUI.html`。更新随库发布的模拟器时，用生成文件替换 `sim/ShoreUI.html`。
- 第二个命令从 HTML 解出实际的 WASM，检查脚本语法、模块导入、颜色变化、按压和滑动、跨日、三组模型的时间范围以及反复切换尺寸。它不验证浏览器 DOM、显示器硬件或触控电路。
- 第三个命令在当前目录输出 PNG。参数格式为 `宽x高x是否圆屏x当天分钟数x海湾编号x是否播放`，从第三项开始均可省略。示例的第二张图为 22 时的 240 像素圆盘。

`sim/host.c` 把 LVGL 的局部刷新结果汇总成模拟屏幕，浏览器只负责显示像素和转发指针输入。宿主的整幅帧缓存不编入 ESP32-S3 固件。多种界面尺寸共用同一个二进制模块。

## 字体

随库附带 `src/fonts`，日常构建无需重新生成。中文采用 [Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc)，数字采用 [Space Grotesk](https://github.com/google/fonts/tree/main/ofl/spacegrotesk)。字形子集使用 4 bpp，12 至 26 像素含中文和单位，更大字号只包含数字及标点。LVGL 自带的 Montserrat 许可也随包附上。

新增中文文案时，把所需字加入 `tools/fonts.py` 中的 `cn`。在一个临时目录里放入上述两个可变字体，分别命名为 `notosanssc.ttf` 和 `spacegrotesk.ttf`，然后运行以下命令，将最后一行的仓库路径改为实际路径。

```sh
python -m pip install fonttools
npm install lv_font_conv@1.5.3
python /path/to/ShoreUI/tools/fonts.py
```

## 0.1.0 验证记录

| 项目 | 结果 |
| --- | --- |
| ESP32-S3 交叉编译 | ESP-IDF 5.5、LVGL 9.6.0~1、esp_lvgl_port 2.9.2。默认横屏和触摸配置已构建通过，应用镜像 764,736 字节，1 MiB 应用分区剩余约 27%。 |
| 输入与布局回归 | 19 组预设 × 4 个时段，覆盖点击、拖动、滑动、倍速、切换海湾、暂停和跨日。 |
| 模型及生命周期 | 三个海湾共 4,320 个分钟采样，检查水位和下一个潮次范围。连续重新挂载控件 80 次。 |
| 验证边界 | 已检查导出的 LVGL 画面。未连接实体模组，未测实际帧率或整机峰值内存。浏览器外层的布局和截图下载仍需人工检查。 |

## 文件组织

| 位置 | 内容 |
| --- | --- |
| `include/shore_ui.h` | 外部接口和句柄生命周期 |
| `src/model.c` | 演示用水位函数和相邻潮次 |
| `src/coast.c`、`src/scene.c` | 像素场景绘制、纹理尺寸与 LVGL 对象 |
| `src/timeline.c`、`src/paint.c` | 曲线控件、原生 LVGL 绘制和字体选择 |
| `src/shore_ui.c` | 布局、播放状态、手势和场景组合 |
| `examples/esp32s3` | 面板驱动、可选触控和 FreeRTOS 任务接入 |
| `sim`、`tests` | WebAssembly 宿主、单文件模拟器与回归测试 |
