# ST1 记录格式与验证

[采样台](../TraceKit.html) · [板端示例](../examples/esp32s3/README.md) · [C 写入模块](../src/trace.c) · [网页解析模块](../sim/protocol.js)

## 一段记录

下面是一段可直接粘贴到页面的 54 ms 单点按压。

```text
ST1,B,320,240,0,0,0,1,54,0
ST1,P,0,0,160,120
ST1,E,607B1A89
```

| 类型 | 从第三列开始的字段 |
| --- | --- |
| B | 宽、高、圆屏标志、静止容差、突跳阈值、点数、抬手时刻、取消标志 |
| P | 从零开始的连续序号、从首次按下开始的毫秒数、X、Y |
| E | 标准 CRC32，八位大写十六进制 |

- 坐标为左上角起算的逻辑像素。圆屏宽高相同，按像素中心判断是否在圆内。宽高为 128 至 1024，长短边比不超过 2.8，总像素不超过 655360。
- 标志用 0 或 1。静止容差 0 至 12 px，突跳阈值为 0 或大于静止容差且不超过 4095 px。两者均为 0 表示直通。取消标志需能由原滤波算法复现。
- 每段含 1 至 512 点，首点为 0 ms，其后时间不减，可以同毫秒采样。抬手时刻不早于末点，不超过 600000 ms。除校验值外使用无前导零的非负十进制整数。
- CRC32 输入为从 ST1 开始的 B 行与所有 P 行，每行包含一个 LF。与 Python `zlib.crc32` 一致。校验用于发现传输损坏，不提供来源认证。
- UTF-8 日志最大 512 KiB，允许 1 至 32 段。支持普通日志、行首时间标记、ANSI 颜色和 CRLF。任一段缺行、重复、坐标越界或校验不符都会拒绝整批。缺失的数据需要重新采集。
- 时序 CSV 的序号从 1 开始，与页面一致。最后一个事件为 `up` 或 `cancel`，无坐标。只有原始坐标 CSV 与滤波对照表可作为普通坐标重新导入。需要保留时间与形状时保存原始 ST1 日志。

## SG1 引导标记

[引导采样](GUIDE.md)在每条 ST1 记录结束后追加一行。[合成日志](../examples/data/guided.log)的第一条结尾如下。

```text
ST1,E,F68FB9D3
SG1,1,short,fit,F68FB9D3,9A86146E
```

标记字段依次为从 1 开始的连续步骤、预期动作（`short` 或 `long`）、分组（`fit` 或 `check`）、前一段 ST1 的 CRC32 和本行 CRC32。最后一项按 ASCII 文本 `SG1,1,short,fit,F68FB9D3` 加一个 LF 计算。每个文件单独从 1 计数。引导模式最多写 12 步，通用解析器允许 32 段。

只要出现一条 SG1，文件内所有 ST1 都要有匹配标记。步骤跳号、重复、标记错位或校验失败会拒绝整份导入。仅含 ST1 的文件仍可读取，初始不带标注。旧版解析器会忽略独立的 SG1 行。修改标注后保存的 JSON 使用纯 ST1 文本和单独的 labels 数组，以保留当前编辑结果。

## SC1 全屏巡检

巡检模式结束时输出单行区域位图，支持从「触屏巡检」中的「打开报告」复查。[SC1 格式和 C 接口](SWEEP.md)。

## 本地构建与测试

离线版只需双击 [TraceKit.html](../TraceKit.html)。在项目根目录执行以下命令可从随包的 WebAssembly 重建网页，也可将最后一个参数换成新的输出文件名。

```sh
python sim/build.py sim/shore.wasm rebuilt.html
```

重新编译 WebAssembly 需要 Zig 0.14.1 及 LVGL 9.6 源码目录。以下命令将编译产物写入 build 目录。

```sh
python sim/wasm.py /path/to/lvgl build
python sim/build.py build/shore.wasm build/TraceKit.html
```

C 测试使用 Node.js 与 Zig。浏览器测试需要 Python Playwright 以及已安装的 Chromium。两者都无需连接设备。

```sh
node tests/test.cjs
python tests/browser.py
node tests/press.cjs
python tests/press.py
node tests/tune.cjs
python tests/tune.py
node tests/guide.cjs
python tests/guide.py
node tests/sweep.cjs
python tests/sweep.py
```

- C 测试从[示例源文件](../examples/esp32s3/main/main.c)抽取读取回调，用模拟总线运行 8 种配置。另检查计数器回绕、越界、超长手势、输出失败、取消、冻结和样例日志的逐字节重建。
- [圆屏测试](../tests/round.c)逐点比较 240 × 240 屏幕上的面板边界、恒等校准和采集器。相对 0.31.0 的未校准判定修复了 337 个边缘位置，原版本文件保留。
- [无界面浏览器测试](../tests/browser.py)检查 33 种预设、自定义 236 × 206 屏幕、6 种窗口宽度、24 组错误输入、单点按压、时序定位、触摸取消、参数与 CSV 下载。
- [长按对照](PRESS.md)用 [LVGL 测试](../tests/press.cjs)覆盖 198 组手势、边界时刻、反向定位和像素复现。另有[网页测试](../tests/press.py)检查 7 种窗口宽度、日志导入、两个工具之间的切换、单次播放、停止和导出。
- [批量标定](TUNING.md)的[计分测试](../tests/tune.cjs)逐项对照 660 次 LVGL 回放，并验证留出样本隔离、并列处理、异常标注和日志清理。[浏览器测试](../tests/tune.py)覆盖 9 种视口、标注往返、多文件导入、操作中断、双屏复核、32 条记录和下载。

- [引导测试](../tests/guide.cjs)逐个检查 33 种预设下的 396 条带标注手势、写入失败、停止、超长输入及 8 种损坏日志。[浏览器测试](../tests/guide.py)覆盖 8 种宽度、模拟采样、日志往返、提前停止与批次隔离。驱动回调另测 4 种引导配置，包含多指、总线故障和写入期间再次按下。

- [巡检测试](../tests/sweep.cjs)逐像素核对 33 种预设的覆盖范围，检查圆屏扇区、区域中心、停止、取消与 SC1 往返。[巡检网页测试](../tests/sweep.py)覆盖 9 种窗口宽度、指针与触屏、缺口定位、SC1 和 ST1 导入、CSV 下载与错误保护。板端读触回调另测 4 种巡检配置。

本次另用本地 ESP-IDF 5.5 缓存和 Xtensa 工具链编译了 66 个组件源文件和 44 种板端配置。海岸、灯光、带滤波的桌面、引导采样与全屏巡检示例完成 ELF 链接。未烧录硬件，未测量真实设备的抖动、读触延迟或渲染帧率。
