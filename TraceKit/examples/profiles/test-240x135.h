// SPDX-License-Identifier: MIT
#pragma once
// ShoreUI ST7789. Save as examples/esp32s3/main/shore_display_local.h.
// Enable SHORE_DISPLAY_PROFILE in menuconfig. Wiring is unchanged.
// Logical 240 x 135 px, two RGB565 buffers: 15360 bytes.
// X and Y are post-rotation gaps. Check them against your display module.
#define SHORE_LCD_FORMAT 1
#define SHORE_LCD_W 135
#define SHORE_LCD_H 240
#define SHORE_LCD_ROT 90
#define SHORE_LCD_X 40
#define SHORE_LCD_Y 53
#define SHORE_LCD_ROWS 16
#define SHORE_LCD_ROUND 0
#define SHORE_LCD_BGR 1
#define SHORE_LCD_INVERT 1
#define SHORE_LCD_TOUCH_NATIVE 1
#define SHORE_LCD_TEST 1
