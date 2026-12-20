// SPDX-License-Identifier: MIT
#pragma once
#include "sdkconfig.h"

// An exported header is opt-in. Pin assignments, I2C and calibration are
// always taken from menuconfig. Never guess a display driver from its size.
#ifdef CONFIG_SHORE_DISPLAY_PROFILE
#include "shore_display_local.h"
#if !defined(SHORE_LCD_FORMAT) || SHORE_LCD_FORMAT != 1
#error "Generate a version 1 ST7789 profile with the ShoreUI simulator"
#endif
#else
#define SHORE_LCD_W 240
#define SHORE_LCD_H 320
#ifdef CONFIG_SHORE_PORTRAIT
#define SHORE_LCD_ROT 0
#else
#define SHORE_LCD_ROT 90
#endif
#define SHORE_LCD_X 0
#define SHORE_LCD_Y 0
#define SHORE_LCD_ROWS 24
#define SHORE_LCD_ROUND 0
#define SHORE_LCD_BGR 0
#ifdef CONFIG_SHORE_INVERT
#define SHORE_LCD_INVERT 1
#else
#define SHORE_LCD_INVERT 0
#endif
#define SHORE_LCD_TOUCH_NATIVE 0
#define SHORE_LCD_TEST 0
#endif

#if !defined(SHORE_LCD_W) || !defined(SHORE_LCD_H) || !defined(SHORE_LCD_ROT) ||                   \
    !defined(SHORE_LCD_X) || !defined(SHORE_LCD_Y) || !defined(SHORE_LCD_ROWS) ||                  \
    !defined(SHORE_LCD_ROUND) || !defined(SHORE_LCD_BGR) || !defined(SHORE_LCD_INVERT) ||          \
    !defined(SHORE_LCD_TOUCH_NATIVE) || !defined(SHORE_LCD_TEST)
#error "Incomplete ST7789 profile"
#endif
enum {
    LCD_SWAP = SHORE_LCD_ROT == 90 || SHORE_LCD_ROT == 270,
    LCD_MX = SHORE_LCD_ROT == 90 || SHORE_LCD_ROT == 180,
    LCD_MY = SHORE_LCD_ROT == 180 || SHORE_LCD_ROT == 270,
    WIDTH = LCD_SWAP ? SHORE_LCD_H : SHORE_LCD_W,
    HEIGHT = LCD_SWAP ? SHORE_LCD_W : SHORE_LCD_H,
    ROWS = SHORE_LCD_ROWS
};
_Static_assert(SHORE_LCD_W >= 128 && SHORE_LCD_W <= 240 && SHORE_LCD_H >= 128 && SHORE_LCD_H <= 320,
               "Invalid native ST7789 dimensions");
_Static_assert(SHORE_LCD_ROT == 0 || SHORE_LCD_ROT == 90 || SHORE_LCD_ROT == 180 ||
                   SHORE_LCD_ROT == 270,
               "Invalid display rotation");
_Static_assert(SHORE_LCD_X >= 0 && SHORE_LCD_X <= (LCD_SWAP ? 320 : 240) - WIDTH &&
                   SHORE_LCD_Y >= 0 && SHORE_LCD_Y <= (LCD_SWAP ? 240 : 320) - HEIGHT,
               "ST7789 address window out of bounds after rotation");
_Static_assert(ROWS >= 4 && ROWS <= 48 && ROWS % 2 == 0, "Use 4..48 even DMA rows");
_Static_assert(!SHORE_LCD_ROUND || WIDTH == HEIGHT, "Round face requires a square display");
#define SHORE_BIT(v) ((v) == 0 || (v) == 1)
_Static_assert(SHORE_BIT(SHORE_LCD_ROUND) && SHORE_BIT(SHORE_LCD_BGR) &&
                   SHORE_BIT(SHORE_LCD_INVERT) && SHORE_BIT(SHORE_LCD_TOUCH_NATIVE) &&
                   SHORE_BIT(SHORE_LCD_TEST),
               "Display flags must be 0 or 1");
#undef SHORE_BIT

// Raw touch coordinates cover the visible native glass, not controller RAM.
static inline void shore_display_native_touch(int *x, int *y)
{
    int a = LCD_SWAP ? *y : *x;
    int b = LCD_SWAP ? *x : *y;
    *x = LCD_MX ? WIDTH - 1 - a : a;
    *y = LCD_MY ? HEIGHT - 1 - b : b;
}

static inline int shore_display_contains(int x, int y)
{
    if ((unsigned)x >= WIDTH || (unsigned)y >= HEIGHT)
        return 0;
    // Same pixel centres as shore_touch_map and the offline lab.
    int dx = 2 * x + 1 - WIDTH, dy = 2 * y + 1 - HEIGHT;
    return !SHORE_LCD_ROUND || dx * dx + dy * dy <= WIDTH * WIDTH;
}
