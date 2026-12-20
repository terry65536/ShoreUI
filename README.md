# ShoreUI · 潮间

面向 ESP32-S3 的 LVGL 9.6 触屏组件库，使用 C 编写。拖动一天的潮汐曲线，看看同一座灯塔在日出、正午、日落和星夜里的样子。退潮时，海面会露出一条通向灯塔的沙洲。

![白屿湾的黄昏，480 × 320](docs/shore.png)

**先体验**　打开 `sim/ShoreUI.html`，无需联网、安装工具或连接串口。浏览器运行与固件共用的 C 代码和 LVGL 软件渲染器。选择屏幕和时刻后，点「接入代码」可生成对应的初始化函数。页面里的「保存截图」按屏幕原始分辨率导出 PNG。

**数据说明**　白屿湾、松岬港、月牙岛和潮汐数据均为虚构。一天内有两次高低潮，按 24 小时循环。适用于交互演示，不能用于出海、赶海或通行判断。

## 触摸操作

| 操作 | 效果 |
| --- | --- |
| 轻点海面 | 暂停或继续，动画和模拟时间一起停止 |
| 横向滑动海面 | 左滑跳至下一次高低潮，右滑返回上一次 |
| 点按或拖动曲线 | 定位到一天中的一个时刻，同时暂停播放 |
| 轻点海湾名 | 轮换三个海湾，更新潮差、潮次及地形 |
| 点按潮高信息行 | 跳到下一次高低潮 |
| 点播放标志或右侧倍速数字 | 左半区切换播放，右半区循环 1×、60×、300×、900× |

在浏览器里点一下屏幕获取焦点后，空格可切换播放，方向键左右各移动 15 分钟。圆屏的播放键在下方，横竖屏在右上方。

## 屏幕适配

| 形状 | 模拟器预设，单位为像素 | 布局 |
| --- | --- | --- |
| 横屏 | 320×170、320×240、480×320、536×240、800×480、1024×600 | 宽高比达到 1.9 时切换为左右分栏 |
| 竖屏 | 170×320、240×280、240×320、320×480、320×536、480×800 | 窄屏将下次潮时拆到第二行 |
| 方屏 | 240×240、320×320、480×480 | 保留完整时间轴与刻度 |
| 圆屏 | 240×240、360×360、466×466、480×480 | 时钟居中，曲线缩短，隐藏边缘刻度 |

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
    return shore_create(parent, &cfg);
}
```

初始化好 LVGL 显示器后，在 LVGL 线程内调用 `open_bay(lv_screen_active())`。已有触控输入只需向 LVGL 提供正确方向的 `LV_INDEV_TYPE_POINTER` 坐标。采用 `esp_lvgl_port` 时，从其他 FreeRTOS 任务访问界面要用 `lvgl_port_lock` 和 `lvgl_port_unlock`，不要再启动第二个 LVGL 处理循环。

- `shore_get` 和 `shore_set` 用于读写播放状态。无触屏时可从按键事件调用 `shore_action(ui, SHORE_NEXT)` 等命令。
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

四个参数依次为当天分钟数、归一化水位、海湾编号和动画帧号。独立场景不自建定时器，按需要更新即可。全套界面默认每 125 毫秒推进一次，分钟变化才更新曲线游标。速度按 LVGL 经过的毫秒数计算。

## 构建与验证

- [ESP32-S3 示例和引脚配置](examples/esp32s3/README.md) 使用 ESP-IDF 5.5、FreeRTOS、esp_lvgl_port 2.9.2、ST7789 和可选 FT6x36。
- [重建浏览器模拟器与运行测试](docs/BUILD.md) 说明如何生成单文件 HTML、导出 LVGL 帧以及重新生成字体。
- [开源项目调研与设计选择](docs/REFERENCES.md) 记录项目的选题来源和差异。

### 资源开销

海岸采用 RGB565 纹理，按整数倍放大，像素上限由 `SHORE_ART_PIXELS` 控制。默认 42,000 像素，最多 84,000 字节，约 82 KiB。内存分配失败时会降低纹理分辨率重试。320×240 示例的两个 24 行 DMA 缓冲共用 30 KiB。还需为 LVGL、任务栈、总线和系统保留内存。这里的数值是缓冲区大小，不代表整机峰值或实测帧率。大尺寸屏需结合实际带宽选择刷新周期和缓冲策略。

## 许可

ShoreUI 的原创代码使用 [MIT](LICENSE)。模拟器包含 LVGL 及字形子集，分别遵循原始许可，见 [licenses](licenses)。随附的模拟器和源码均可离线查看。
