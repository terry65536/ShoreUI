// SPDX-License-Identifier: MIT
// Include the example's real cancellation and read functions. The bus,
// display callback types and calibration UI are simulated for this test.
#include "shore_touch_filter.h"
#include "shore_filter_local.h"
#include "shore_trace.h"
#include <string.h>

#define ESP_OK 0
#define SHORE_LCD_TEST 0
#define SHORE_LCD_TOUCH_NATIVE 0
#define LV_INDEV_STATE_PRESSED 1
#define LV_INDEV_STATE_RELEASED 0
#define WIDTH 240
#define HEIGHT 240
typedef struct { int x, y; } lv_point_t;
typedef struct { lv_point_t point; int state; } lv_indev_data_t;
typedef int lv_indev_t;
static int ft, io_error, cancels, dev;
static uint8_t packet[5];
static int i2c_master_transmit_receive(int bus, uint8_t *reg, int nr, uint8_t *dst, int nd, int timeout)
{
    if (bus != ft || *reg != 2 || nr != 1 || nd != 5 || timeout <= 0)
        return -1;
    memcpy(dst, packet, sizeof packet);
    return io_error;
}
static void *lv_indev_get_user_data(lv_indev_t *d) { return d; }
static void shore_cancel_touch(void *user) { if (user == &dev) ++cancels; }
#ifdef CONFIG_SHORE_CALIBRATE
static shore_touch_map_t map;
static int wizard, raw_x, wizard_cancels;
static void shore_calibration_cancel(int w) { if (w) ++wizard_cancels; }
static void read_calibration(lv_indev_t *d, bool down, shore_xy_t p)
{
    if (d && down)
        raw_x = p.x;
}
#else
static bool shore_display_contains(int x, int y)
{
    return x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT;
}
#endif

#ifdef CONFIG_SHORE_TRACE_ONCE
static shore_trace_t trace;
#endif
#ifdef CONFIG_SHORE_GUIDE
#include "shore_guide.h"
static shore_guide_t guide;
static int guide_layer = 1, redraws;
static void lv_obj_invalidate(int layer) { redraws += layer; }
#endif
#ifdef CONFIG_SHORE_SWEEP
#include "shore_sweep.h"
static shore_sweep_t sweep;
static int sweep_layer = 1, sweep_draws;
static void shore_sweep_refresh(int layer, const shore_sweep_t *s)
{
    if (s == &sweep) sweep_draws += layer;
}
#endif
#if defined(CONFIG_SHORE_TRACE_ONCE) || defined(CONFIG_SHORE_GUIDE) || defined(CONFIG_SHORE_SWEEP)
static int signals, trace_ready = 1;
static void xSemaphoreGive(int handle) { signals += handle; }
static uint32_t clock_ms;
static uint32_t trace_ms(void) { return clock_ms; }
#endif
#include "reader.inc"

static lv_indev_data_t read_packet(int n, unsigned x, unsigned y)
{
    packet[0] = n;
    packet[1] = x >> 8;
    packet[2] = x;
    packet[3] = y >> 8;
    packet[4] = y;
#if defined(CONFIG_SHORE_TRACE_ONCE) || defined(CONFIG_SHORE_GUIDE) || defined(CONFIG_SHORE_SWEEP)
    clock_ms += 13;
#endif
    lv_indev_data_t out = {0};
    pointer_read(&dev, &out);
    return out;
}

#define TEST(condition) do { if (!(condition)) return __LINE__; } while (0)
__attribute__((export_name("board_test"))) int board_test(void)
{
    shore_filter_config_t cfg = SHORE_FILTER_PROJECT;
#ifdef CONFIG_SHORE_SWEEP
    TEST(shore_sweep_init(&sweep, WIDTH, HEIGHT, false));
#endif
#ifdef CONFIG_SHORE_GUIDE
#ifdef CONFIG_SHORE_TOUCH_FILTER
    unsigned dead = cfg.dead_px, threshold = cfg.jump_px;
#else
    unsigned dead = 0, threshold = 0;
#endif
    TEST(shore_guide_init(&guide, WIDTH, HEIGHT, false, dead, threshold, 120, 90, 25));
#endif
#ifdef CONFIG_SHORE_TRACE_ONCE
    TEST(shore_trace_init(&trace, WIDTH, HEIGHT, false, cfg.dead_px, cfg.jump_px));
#endif
    shore_touch_filter_t independent;
    TEST(!shore_touch_filter_init(NULL, NULL));
    TEST(shore_touch_filter_init(&independent, NULL));
    TEST(shore_touch_filter_push(&independent, (shore_xy_t){1, 2}, NULL) == SHORE_FILTER_INVALID);
    TEST(!independent.active && independent.config.dead_px == 2 && independent.config.jump_px == 24);
    TEST(!shore_touch_filter_finish(NULL));
    shore_touch_filter_reset(NULL);
#ifdef CONFIG_SHORE_TOUCH_FILTER
    TEST(shore_touch_filter_init(&touch_filter, &cfg));
#endif
#ifdef CONFIG_SHORE_CALIBRATE
    // Raw units have a 2:1 scale. Filter radii are logical pixels.
    shore_touch_profile_t profile = {.width = WIDTH, .height = HEIGHT};
    for (int i = 0; i < 5; ++i) {
        shore_xy_t point;
        TEST(shore_touch_target(WIDTH, HEIGHT, false, i, &point));
        profile.raw[i] = (shore_xy_t){point.x * 2, point.y * 2};
    }
    TEST(shore_touch_fit(&profile, &map) == SHORE_FIT_OK);
    wizard = 1;
    TEST(!read_packet(1, 2048, 3124).state && raw_x == 2048);
    TEST(!read_packet(1, 2050, 3124).state && raw_x == 2050);
    TEST(!read_packet(2, 0, 0).state && wizard_cancels == 1);
    read_packet(0, 0, 0);
    wizard = cancels = 0;
    const unsigned scale = 2;
#else
    const unsigned scale = 1;
#endif
#ifdef CONFIG_SHORE_SWEEP
    TEST(!signals && sweep.phase == SHORE_SWEEP_IDLE);
    TEST(!read_packet(1, 80 * scale, 80 * scale).state);
    read_packet(0, 0, 0);
    TEST(sweep.phase == SHORE_SWEEP_ACTIVE && !sweep.count && sweep_draws >= 2);
    for (int error = 0; error < 3; ++error) {
        TEST(!read_packet(1, 80 * scale, 80 * scale).state);
        io_error = error == 0;
        read_packet(error == 1 ? 2 : 1, error == 2 ? 3800 : 80 * scale, 80 * scale);
        io_error = 0;
        read_packet(1, 220 * scale, 220 * scale);
        read_packet(0, 0, 0);
        TEST(!signals && !sweep.count && !sweep.contact);
    }
    read_packet(1, 10 * scale, 10 * scale);
    read_packet(1, 225 * scale, 225 * scale);
    TEST(!sweep.count && shore_sweep_status(&sweep, 0) == 2);
    read_packet(0, 0, 0);
    TEST(sweep.count == 2 && sweep.rim_count == 2 && !signals);
    read_packet(1, 120 * scale, 120 * scale);
    clock_ms += 1200;
    read_packet(0, 0, 0);
    TEST(sweep.phase == SHORE_SWEEP_DONE && sweep.count == 2 && signals == 1);
    read_packet(1, 180 * scale, 20 * scale);
    read_packet(0, 0, 0);
    TEST(sweep.count == 2 && signals == 1);
    return 0;
#endif
#ifdef CONFIG_SHORE_GUIDE
    TEST(!signals && guide.phase == SHORE_GUIDE_IDLE);
    TEST(!read_packet(1, 120 * scale, 90 * scale).state);
    read_packet(0, 0, 0);
    TEST(!signals && guide.phase == SHORE_GUIDE_READY && redraws >= 2);
    for (int error = 0; error < 3; ++error) {
        TEST(!read_packet(1, 120 * scale, 90 * scale).state);
        io_error = error == 0;
        TEST(!read_packet(error == 1 ? 2 : 1, error == 2 ? 3800 : 120 * scale, 90 * scale).state);
        io_error = 0;
        read_packet(1, 120 * scale, 90 * scale);
        read_packet(0, 0, 0);
        TEST(!signals && !guide.trace.count && guide.retry);
    }
    TEST(!read_packet(1, 120 * scale, 90 * scale).state);
    TEST(!read_packet(1, 170 * scale, 90 * scale).state);
    read_packet(0, 0, 0);
    TEST(signals == 1 && guide.phase == SHORE_GUIDE_WRITING && !guide.completed);
    TEST(guide.trace.count == 2 && guide.trace.duration == 26);
    TEST(guide.trace.points[0].x == 120 && guide.trace.points[1].x == 170);
    TEST(guide.trace.cancelled == (threshold != 0));
    read_packet(1, 120 * scale, 90 * scale);
    TEST(guide.trace.count == 2);
    shore_guide_ack(&guide, true);
    read_packet(1, 120 * scale, 90 * scale);
    read_packet(0, 0, 0);
    TEST(signals == 1 && guide.completed == 1 && !guide.trace.count);
    read_packet(1, guide.stop_x * scale, guide.stop_y * scale);
    read_packet(0, 0, 0);
    TEST(guide.phase == SHORE_GUIDE_STOPPED && signals == 2);
    TEST(!read_packet(1, 120 * scale, 90 * scale).state);
    read_packet(0, 0, 0);
    TEST(signals == 2);
    return 0;
#endif
    for (unsigned fault = 0; fault < 3; ++fault) {
#ifdef CONFIG_SHORE_TRACE_ONCE
        TEST(!signals && !trace.count && !trace.sealed);
#endif
        int before = cancels;
        lv_indev_data_t a = read_packet(1, 50 * scale, 70 * scale);
        TEST(a.state && a.point.x == 50 && a.point.y == 70);
        io_error = fault == 0;
        TEST(!read_packet(fault == 1 ? 2 : 1, fault == 2 ? 3800 : 50, 70).state);
        io_error = 0;
        TEST(cancels == before + 1);
        TEST(!read_packet(1, 20 * scale, 70 * scale).state);
        TEST(!read_packet(0, 0, 0).state);
#ifdef CONFIG_SHORE_TRACE_ONCE
        TEST(!signals && !trace.count && !trace.sealed);
#endif
    }
    int before = cancels;
    TEST(read_packet(1, 20 * scale, 70 * scale).state);
    lv_indev_data_t still = read_packet(1, (20 + cfg.dead_px) * scale, 70 * scale);
    TEST(still.state);
    lv_indev_data_t jump = read_packet(1, 170 * scale, 70 * scale);
    TEST(jump.state);
    TEST(!read_packet(0, 0, 0).state);
#ifdef CONFIG_SHORE_TRACE_ONCE
    TEST(signals == 1 && trace.count == 3 && trace.sealed && trace.duration == 39);
    TEST(trace.points[0].x == 20 && trace.points[0].y == 70);
    TEST(trace.points[1].x == 20 + cfg.dead_px && trace.points[1].ms == 13);
    TEST(trace.points[2].x == 170 && trace.points[2].ms == 26);
#ifdef CONFIG_SHORE_TOUCH_FILTER
    TEST(trace.cancelled);
#else
    TEST(!trace.cancelled);
#endif
#endif
#ifdef CONFIG_SHORE_TOUCH_FILTER
    TEST(still.point.x == 20 && jump.point.x == 20);
    TEST(cancels == before + 1);
#else
    TEST(still.point.x == 20 + cfg.dead_px && jump.point.x == 170);
    TEST(cancels == before);
#endif
    before = cancels;
    TEST(read_packet(1, 30 * scale, 70 * scale).point.x == 30);
    TEST(read_packet(1, 160 * scale, 70 * scale).state);
    TEST(read_packet(1, 172 * scale, 70 * scale).point.x == 172);
    TEST(!read_packet(0, 0, 0).state && cancels == before);
#ifdef CONFIG_SHORE_TRACE_ONCE
    TEST(signals == 1 && trace.points[0].x == 20 && trace.points[2].x == 170);
#endif
    return 0;
}
