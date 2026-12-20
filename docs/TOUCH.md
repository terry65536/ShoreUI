# 五点触摸校准

若坐标位置基本正确，按住不动时却轻微漂移，或拖动时出现孤立跳点，可在完成校准后试用[触摸滤波实验室](FILTER.md)。校准过程使用未经滤波的原始坐标。

如果屏幕图像方向正确，触点却落在另一侧，先做一次校准。ShoreUI 用四个角的触摸读数估计两条坐标轴的方向和比例，另用第五个点检查结果。支持交换坐标轴、镜像、平移、两轴不等比例缩放和线性倾斜。

![在 480×320 的真实 LVGL 帧中完成五点校准并拖动潮线](calibration.webp)

## 在电脑上试用

1. 下载并打开 [ShoreUI.html](../sim/ShoreUI.html)，选一种屏幕，点击预览区的「触摸校准」。
2. 依次点亮圈中心并抬手。橙色表示当前目标，按住会变成绿色。每次抬手只收一个点。
3. 第五点故意偏离中心。验证通过后，轻触屏幕回到原来的时刻、视图和播放状态。试着拖动潮汐曲线，再试播放和倍速按钮。
4. 若点错位置或顺序，失败页不会启用这次映射。轻触屏幕从头再试，或点「退出校准」。键盘可用 Esc 退出。校准生效后点「还原触摸」或切换屏幕尺寸即可清除模拟映射。

浏览器将指针换算成一组交换坐标轴、反向、缩放、偏移和轻微倾斜的模拟 12 位读数。通过后，实际点按和拖动继续经过同一个 C 映射函数。这个流程只影响当前页面，无法从电脑获取某一块真实触摸屏的偏差。

## 在 ESP32-S3 示例中启用

参考 [接线与构建](../examples/esp32s3/README.md)。在 `idf.py menuconfig` 的 **ShoreUI board wiring** 菜单里启用 FT6x36 及 `SHORE_CALIBRATE`。默认关闭校准以兼容旧的手动轴向设置。开启时会隐藏手动交换和镜像选项，避免重复旋转。

- 先确定显示方向。示例按单点触摸读取第一触点，遇到 I²C 失败、多指或越界读数会取消当前手势，等待手指全部抬起。没有探测到触摸器件时保留自动播放。
- 在板上依次点五个目标。验证通过后轻触继续，当前映射保存在 RAM，示例不会写 NVS。校准阶段的手势不会落到底层的潮汐界面。
- 希望下次开机直接使用这块屏时，从串口日志中复制以 `#define SHORE_PANEL_PROFILE` 开头的整行，去掉日志前缀后放到 [main/shore_panel.h](../examples/esp32s3/main/shore_panel.h)。保持校准选项开启，重新构建后，示例会校验尺寸、轮廓和五个点。验证通过才跳过向导。
- 更换屏幕、触控芯片、坐标原点或旋转方向后应移除旧宏，重新采样。若旋转 180° 后分辨率相同，软件无法仅靠旧记录识别方向变化。不要使用浏览器生成的读数作为硬件配置。

## 接入自己的 BSP

[shore_touch.h](../include/shore_touch.h) 和 [touch.c](../src/touch.c) 只依赖标准 C 类型。已有原始坐标时，可直接调用 `shore_touch_fit` 和 `shore_touch_map`，无需引入 LVGL。完整向导见 [shore_calibration.h](../include/shore_calibration.h) 和 [ESP32-S3 驱动示例](../examples/esp32s3/main/main.c)。

下面的代码展示一次交互校准和后续触点转换。由 LVGL 线程在一个全屏、无内边距的父对象上调用 `begin_touch`。驱动把尚未交换、镜像、裁剪的原始坐标传给 `read_touch`。不要把校准用的坐标提前限制在显示区域内。

```c
#include "shore_calibration.h"

static shore_calibration_t *guide;
static shore_touch_map_t transform;
static lv_point_t last;
static bool active;

static bool begin_touch(lv_obj_t *screen, unsigned w, unsigned h, bool round)
{
    if (guide) return false;
    guide = shore_calibration_create(screen, w, h, round);
    active = false;
    return guide != NULL;
}

static void read_touch(lv_indev_data_t *out, bool down, uint16_t rx, uint16_t ry)
{
    shore_xy_t raw = {rx, ry}, pt;
    out->point = last;
    out->state = LV_INDEV_STATE_RELEASED;
    if (guide) {
        if (shore_calibration_feed(guide, down, raw) == SHORE_CAL_DONE) {
            active = shore_calibration_result(guide, &transform, NULL);
            lv_obj_delete(shore_calibration_object(guide));
            guide = NULL;
        }
        return;
    }
    if (!active || !down || !shore_touch_map(&transform, raw, &pt)) return;
    last = (lv_point_t){pt.x, pt.y};
    out->point = last;
    out->state = LV_INDEV_STATE_PRESSED;
}
```

上面省略了总线异常处理。采样中断时调用 `shore_calibration_cancel(guide)` 放弃这一触点，等抬手后再接收新触点。已进入普通页面时，用 `shore_cancel_touch(ui)` 取消未完成的按钮动作。关闭向导或改变显示尺寸时需删除校准对象，并停止使用旧句柄。若父对象被删除，子对象及其句柄也随之释放。

## 判定标准

| 项目 | 规则 |
| --- | --- |
| 原始读数 | 两轴各为 0 至 65535，单触点，按下后最多取前 8 个样本的均值 |
| 逻辑尺寸 | 算法每边 128 至 4096 像素，圆屏宽高相等。模拟器自身的像素上限仍适用 |
| 四个拟合点 | 顺时针从左上开始。矩形向内缩进约 16%，圆屏约 25% |
| 验证点 | 宽度约 65%、高度约 43% 的位置。该点不参与拟合 |
| 允许误差 | 短边除以 30 向下取整，限制在 5 至 20 像素之间。分别检查每个点的两轴偏差 |
| 显示的 px 值 | 第五点的横向和纵向绝对误差中较大的一个，不代表全屏精度 |
| 边界 | 靠近边界的轻微越界会夹到最近像素。更远的异常点和圆屏外的点被拒绝 |

`SHORE_FIT_DEGENERATE` 表示重复触点、原始跨度过小或两轴几乎共线。`SHORE_FIT_CORNERS` 表示四角无法在容许误差内拟合。`SHORE_FIT_CHECK` 表示独立验证未通过。失败时 `shore_touch_fit` 不修改调用者已有的映射。

这种线性校准无法修复局部死区、严重非线性畸变、触摸抖动或总线故障。板级验收还应包括边缘点击、对角拖动和快速抬手。
