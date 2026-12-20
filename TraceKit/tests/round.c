// SPDX-License-Identifier: MIT
#include "shore_trace.h"
#include "shore_touch.h"
#include "../examples/esp32s3/main/shore_display.h"

#define TEST(c) do { if (!(c)) return __LINE__; } while (0)
__attribute__((export_name("round_test"))) int round_test(void)
{
    shore_touch_profile_t p = {.width=WIDTH, .height=HEIGHT, .round=true};
    shore_touch_map_t m;
    static shore_trace_t t;
    TEST(WIDTH == 240 && HEIGHT == 240 && SHORE_LCD_ROUND);
    for (int i = 0; i < 5; i++)
        TEST(shore_touch_target(WIDTH, HEIGHT, true, i, &p.raw[i]));
    TEST(shore_touch_fit(&p, &m) == SHORE_FIT_OK);
    for (int y = 0; y < HEIGHT; y++) {
        for (int x = 0; x < WIDTH; x++) {
            bool valid = shore_display_contains(x, y);
            shore_xy_t out;
            TEST(shore_touch_map(&m, (shore_xy_t){x, y}, &out) == valid);
            TEST(shore_display_contains(WIDTH-1-x, HEIGHT-1-y) == valid);
            TEST(shore_trace_init(&t, WIDTH, HEIGHT, true, 0, 0));
            shore_trace_press(&t, 0, x, y);
            TEST(shore_trace_release(&t, 12, false) == valid);
        }
    }
    return 0;
}
