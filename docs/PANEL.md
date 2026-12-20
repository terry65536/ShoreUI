# 把模拟器的尺寸带到 ST7789 面板

打开 [离线模拟器](../sim/ShoreUI.html)，在右侧「屏幕规格」旁点「面板适配」。左边是 LVGL 画出的验屏图，右边配置显示窗口和缓冲。工具在本地运行，不连接开发板。

![离线工具中的 ST7789 验屏图、触摸记录、地址窗口与配置参数](panel.png)

## 先试一份可以复现的配置

1. 点「载入配置」，选 [test-240x135.h](../examples/profiles/test-240x135.h)。这份文件使用 135 × 240 原生尺寸、90° 方向、X 偏移 40、Y 偏移 53。它用于测试非对称偏移，实际模组请按资料核对。
2. 逻辑尺寸应为 240 × 135，地址范围为 X 40–279、Y 53–187。两块 16 行 RGB565 缓冲区合计 15,360 字节。点击四角和中央圆点，确认计数达到 5 / 5。点「重新测试」清空命中记录。
3. 点「应用尺寸」回到海岸或传感器预览。只改变预览尺寸和可视区形状。切换面板会清除模拟触摸校准，保留仪表记录和选择。
4. 如要生成板端配置，点「下载配置 .h」。下次可载入同一文件，手动修正的偏移会被保留。载入只接受本工具格式的数字常量，文件上限 4 KiB。发现缺项、重复或非法内容时保留之前的设置。

**板端接入**　把下载的 `shore_display_local.h` 放到 [示例 main 目录](../examples/esp32s3/main)，与 `main.c` 同级。已有同名文件时先将原配置另存。进入 [examples/esp32s3](../examples/esp32s3)，在已启用 ESP-IDF 的终端中执行以下命令。

```sh
idf.py menuconfig
idf.py build
```

在第一个命令的 **ShoreUI board wiring** 菜单中启用 `SHORE_DISPLAY_PROFILE`。引脚、背光、触控启用与五点校准仍由菜单配置。安装依赖和默认接线见[板端指南](../examples/esp32s3/README.md)。示例只在该开关启用时包含本地头文件。关闭开关可恢复原先的 320 × 240 横屏或 240 × 320 竖屏配置。

**启动画面**　样例文件启用了独立验屏模式。要启动原海岸或传感器仪表，请在工具中取消「导出为独立验屏模式」，重新导出并使用新文件构建。也可将本地头文件的 `SHORE_LCD_TEST` 改为 `0`。该选项不会改变原有启动菜单值。

## 选择尺寸、方向和偏移

本工具针对示例里的 ST7789 SPI 驱动，按 240 × 320 的控制器地址范围校验。屏幕的可见尺寸可能更小，例如 [Waveshare 1.14 英寸模组](https://www.waveshare.com/wiki/1.14inch_LCD_Module) 的可见部分为 135 × 240。其他控制器需要匹配的面板驱动，使用厂商 BSP 时也可以单独接入下方验屏控件。

| 配置项 | 填写方式 |
| --- | --- |
| 原生尺寸 | 面板未旋转时的可见宽高。内置 240×320、240×280、240×240、172×320、170×320、135×240、128×128 七种几何预设。可自定义原生宽 128 至 240、高 128 至 320 |
| 旋转方向 | 0°、90°、180°、270°。90° 和 270° 交换宽高。默认横屏对应 90° |
| X、Y 偏移 | 使用旋转后的地址轴。尺寸或方向改变时按剩余空间的一半向下取整。手动修正放在最后，导出后请按模组规格或实测位置确认 |
| 缓冲行数 | 4 至 48 的偶数。每块缓冲区大小为逻辑宽度 × 行数 × 2 字节。这里的合计只包含两个 RGB565 绘制缓冲区 |
| 颜色顺序、反色 | 分别设置 RGB/BGR 和显示反色。模拟器始终展示预期标准色条，实际颜色需要在板端检查 |
| 圆形可视区 | 仅对方形尺寸启用，调整 UI 布局、触摸范围和校准目标。应使用具有圆形可视区的相应硬件或外层遮罩。此选项不会切换到 GC9A01 等其他控制器 |

偏移由 [esp_lcd_panel_set_gap](https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32s3/api-reference/peripherals/lcd/index.html) 设置。工具和 [shore_display.h](../examples/esp32s3/main/shore_display.h) 均检查显示窗口没有超出控制器地址范围。偏移不加到触摸坐标中。模组可能靠边显示，也可能因为奇数余量或面板装配差异而需要不同的偏移。

## 触控与验屏

![五个目标依次点亮，然后拖动手指观察坐标变化](testcard.webp)

- 最外圈是一像素边框，内圈帮助判断哪一侧被裁掉。顶部小三角指向画面上方，中间数字是逻辑分辨率。色块从左向右为红、绿、蓝、白、灰、黑。下部明暗相间的线条间隔一像素，在浏览器缩放后可能出现条纹干涉。
- 按住并滑动会显示十字线及当前位置，绿色是 X，橙色是 Y。单击目标后出现勾号，每个目标只记一次。触点离开目标、取消或发生总线错误时，该次手势不计入。
- 勾选「触摸原始值按原生像素旋转」适用于触控范围与未旋转的可见像素一致的模组。0° 保持原坐标，90° 交换轴并镜像 X，180° 镜像两轴，270° 交换轴并镜像 Y。关闭后沿用菜单中的手动交换和镜像设置。
- 开启 `SHORE_CALIBRATE` 后，由[五点校准](TOUCH.md)接管触摸映射。更换模组或旋转方向后，即使宽高不变，也应停用旧的 `SHORE_PANEL_PROFILE` 并重新校准。验屏图只检查触点响应，不会写入校准参数。无触摸输入时可检查边框、方向和色条。

<p><img src="card-portrait.png" height="190" alt="竖屏验屏图">　<img src="card-round.png" height="190" alt="圆形可视区">　<img src="card-wide.png" width="300" alt="横屏上的十字线与坐标"></p>

## 在已有 LVGL 工程中使用验屏控件

使用 [shore_testcard.h](../include/shore_testcard.h)。为保持指针坐标与显示区域一致，使用无内边距的父对象。矩形父区域每边至少 128 像素，圆形使用正方形父区域。示例在 LVGL 线程内调用。

```c
#include "shore_testcard.h"

static void check_hit(lv_event_t *ev)
{
    shore_testcard_t *card = lv_event_get_user_data(ev);
    shore_card_state_t state = shore_testcard_read(card);
    if (state.hits == 0x1f) {
        // All five targets have received a tap.
    }
}

shore_testcard_t *open_check(lv_obj_t *parent)
{
    shore_testcard_t *card = shore_testcard_create(parent, SHORE_RECT);
    if (card)
        lv_obj_add_event_cb(shore_testcard_object(card), check_hit,
                            LV_EVENT_VALUE_CHANGED, card);
    return card;
}
```

状态位 0 到 3 从左上角开始按顺时针排列，位 4 是中心。可在布局完成后用 `shore_testcard_target` 查询局部目标坐标。驱动失去触点时调用 `shore_testcard_cancel_touch`，重新开始时调用 `shore_testcard_reset`。调整大小会清空命中记录，删除父对象时控件一并释放。

## 验证

运行 `node tests/panel.cjs` 直接检查随包模拟器。另有 `node tests/panel_config.cjs`，需安装 Zig 0.14.1，它把导出的配置与板端头文件一同编译为测试模块，逐点验证触摸映射和越界拒绝。两条命令均可在最后传入重建后的 HTML 路径。详见[构建与测试](BUILD.md)。
