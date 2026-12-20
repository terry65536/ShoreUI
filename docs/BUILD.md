# 重建与测试

## 浏览器模拟器

已有 `sim/ShoreUI.html` 时直接打开即可。源模板 `sim/index.html` 没有嵌入二进制数据，需要构建后才能使用。修改 C 代码后可重新生成。

工具版本为 Zig 0.14.1、Python 3 和 Node.js。将 `zig`、`python` 和 `node` 加入路径。构建脚本只用 Python 标准库，Node 测试不需要 npm 包。先构建一次 ESP-IDF 示例，即可在 `examples/esp32s3/managed_components/lvgl__lvgl` 找到匹配的 LVGL 源码，也可以单独下载 [LVGL 9.6.0~1](https://components.espressif.com/components/lvgl/lvgl/versions/9.6.0~1)。

只想验证随库发布的 HTML 时，在仓库根目录运行 `node tests/smoke.cjs` 即可。该命令不需要编译器或联网。

要从源码重新构建，在仓库根目录运行以下命令。

```sh
python sim/build.py examples/esp32s3/managed_components/lvgl__lvgl build
node tests/smoke.cjs build/ShoreUI.html
node tests/frame.cjs build/shore.wasm 480x320 240x240x1x1320x2x0x2 480x320x0x1062x1x1x0x1
```

- 第一个命令把 LVGL、组件和模拟器宿主编译到 `build/shore.wasm`，再把模块与许可嵌入 `build/ShoreUI.html`。更新随库发布的模拟器时，用生成文件替换 `sim/ShoreUI.html`。
- 第二个命令从 HTML 解出实际的 WASM，检查脚本语法、模块导入、颜色变化、按压和滑动、跨日、三组模型的时间范围以及反复切换尺寸。它不验证浏览器 DOM、显示器硬件或触控电路。
- 第三个命令在当前目录输出 PNG。参数格式为 `宽x高x是否圆屏x当天分钟数x海湾编号x是否播放x仪表主题x是否全景`。从第三项开始均可省略。布尔值取 0 或 1。海湾 0、1、2 依次是白屿湾、松岬港、月牙岛，主题 0、1、2 依次是深海、浅沙、纯黑。示例的第二张图是 22 时月牙岛的纯黑圆盘，第三张图是松岬港的全景时钟。

`sim/host.c` 把 LVGL 的局部刷新结果汇总成模拟屏幕，浏览器只负责显示像素和转发指针输入。宿主的整幅帧缓存不编入 ESP32-S3 固件。多种界面尺寸共用同一个二进制模块。

### 单独验证控件

在运行 `sim/build.py` 后，可执行以下命令。参数是上一步的构建目录。

```sh
node tests/widgets.cjs build
```

脚本复用 `cc.rsp` 和当前编译环境，单独链接 [widgets.c](../tests/widgets.c) 生成 `widgets.wasm`。它通过公开接口在一个 LVGL 页面里创建海岸和曲线，改动原采样数组后比较像素，拖动曲线检查回调，再改动海岸并验证曲线画面没变。最后循环创建两个界面，分别修改状态、调整父容器尺寸、删除实例并推进定时器。附加的测试函数只存在于测试模块。

## 字体

随库附带 `src/fonts`，日常构建无需重新生成。中文采用 [Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc)，数字采用 [Space Grotesk](https://github.com/google/fonts/tree/main/ofl/spacegrotesk)。字形子集使用 4 bpp，12 至 26 像素含中文和单位，更大字号只包含数字及标点。LVGL 自带的 Montserrat 许可也随包附上。

新增中文文案时，把所需字加入 `tools/fonts.py` 中的 `cn`。在一个临时目录里放入上述两个可变字体，分别命名为 `notosanssc.ttf` 和 `spacegrotesk.ttf`，然后运行以下命令，将最后一行的仓库路径改为实际路径。

```sh
python -m pip install fonttools
npm install lv_font_conv@1.5.3
python /path/to/ShoreUI/tools/fonts.py
```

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
| `src/model.c` | 演示用水位函数和相邻潮次 |
| `src/coast.c`、`src/scene.c` | 像素场景绘制、纹理尺寸与 LVGL 对象 |
| `src/timeline.c`、`src/paint.c` | 曲线控件、原生 LVGL 绘制和字体选择 |
| `src/shore_ui.c` | 布局、播放状态、手势和场景组合 |
| `examples/esp32s3` | 面板驱动、可选触控和 FreeRTOS 任务接入 |
| `sim`、`tests` | WebAssembly 宿主、单文件模拟器与回归测试 |
