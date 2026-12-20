# 触摸热区

[打开独立演示](../examples/demos/atlas.html) · [主模拟器](../sim/ShoreUI.html) · [C 头文件](../include/shore_targets.h)

在屏型总览里点一张卡片，再点「触摸热区」。试试 160 × 128 横屏上的播放键。它的热区里能放下 28 × 28 像素的正方形，换成 480 × 320 后能放下 43 × 43。用左右箭头换屏，检查同一操作在不同布局中的位置。

![小屏海岸的播放键和其他热区](targets-small.png)

## 如何读图

知道面板有效显示区的尺寸时，点「按实物尺寸检查」。可以输入毫米或英寸，查看每个按下方块的毫米边长，并导出带 50 mm 标尺的 SVG。[使用方法与示例](SCALE.md)

想知道具体能扩大多少，可以打开[大触区对照](../examples/demos/reach.html)。也可在屏型总览选择潮汐仪表或全景时钟后点「大触区对照」。[接入说明](LARGE_TOUCH.md)列出了空间分配和适用范围。

- 彩色区域代表手指刚按下时接收输入的控件。直接点图可查逻辑坐标及热区面积，原点在画面左上角。点「显示全部」清除选点。
- 点列表中的名称，虚线框会标出完全落在该区域内、边与屏幕平行的最大正方形。有多个同样大的方块时，优先选中心最接近热区像素重心的一个。亮度环的中间空洞、圆屏透明边角和其他控件占用的位置不参与计算。
- 「偏小」表示方块边长低于所选值，默认 32 px。参考值仅用来筛选。不同屏幕的像素密度、盖板和触控精度会影响手感，建议结合实际面板复核。拖动轨道、滚轮和点按按钮也可以分别评估。
- 这里只检查按下位置。长按、滑动、松开时的判定和实际动作仍由组件处理。例如精读页的上一条在第一条记录处已经不能再向前，查询仍能看到按键区域。海岸全景隐藏控件后会显示唤醒区域。
- 点「导出本页热区 CSV」，按当前筛选和当前页逐屏生成。切换屏幕、关闭热区或点停止可取消。原图和原始帧导出均不包含彩色标记。

[33 屏海岸示例](../examples/data/targets-coast.csv)按 32 px 筛出 18 种规格的 60 个区域。另有[六块圆屏的灯光示例](../examples/data/targets-light.csv)。CSV 只写实际存在的热区，紧凑灯光布局无需列出隐藏的场景按钮。

| 字段 | 含义 |
| --- | --- |
| shape、width_px、height_px | 形状和原生分辨率 |
| target_id、target | C 枚举值和英文操作名 |
| area_px2 | 该操作在可见屏幕中占用的像素数 |
| square_x、square_y、side_px | 最大正方形左上角和边长，最后一列为起点加边长减一 |
| threshold_px、below_threshold | 参考边长及是否低于参考值，1 表示偏小 |

## ESP32-S3 按行查询

在 LVGL 线程或持有移植层锁时使用。先完成布局，再用组件内部的逻辑坐标查询。下例允许宽度不超过 480 像素的海岸组件。调用方可把行缓冲区留在任务栈之外，在多行之间重复使用。

```c
#include "shore_targets.h"

shore_target_t coast_target(shore_ui_t *ui, int x, int y, uint8_t row[480])
{
    if (!ui || x < 0)
        return SHORE_TARGET_NONE;
    lv_obj_update_layout(shore_object(ui));
    size_t n = shore_target_row(ui, y, row, 480);
    return (size_t)x < n ? (shore_target_t)row[x] : SHORE_TARGET_NONE;
}
```

| 组件 | 查询函数 |
| --- | --- |
| 海岸、全景及当前覆盖的调时滚轮 | `shore_target_row` |
| 传感器曲线和精读 | `shore_meter_target_row` |
| 灯光控制 | `shore_light_target_row` |
| 独立调时滚轮 | `shore_timewheel_target_row` |

每个像素写一个字节，成功返回行宽。无效行、空指针或容量不足时返回 0，缓冲区保持原样。四个查询函数不分配堆内存、不发出事件。查询范围限于指定组件，其他窗口遮挡、外部裁剪和原始触控校准由应用处理。圆屏预览额外按 PNG 的像素中心规则排除透明边角。

[离线测试步骤](BUILD.md) · [模拟触摸与方块测试](../tests/targets.cjs) · [浏览器测试](../tests/targets.py)
