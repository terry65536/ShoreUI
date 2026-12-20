// SPDX-License-Identifier: MIT
#include "shore_calibration.h"
#include "internal.h"
#include <stdlib.h>

struct shore_calibration {
    lv_obj_t *obj;
    shore_touch_profile_t profile;
    shore_touch_map_t map;
    shore_cal_state_t state;
    shore_fit_t error;
    uint32_t sum_x, sum_y;
    unsigned step, samples;
};

static void check_mark(paint_t p, int x, int y, int r, uint32_t color)
{
    int d = smax(1, r / 4);
    shore_stroke(p, x - r / 2, y, x - r / 8, y + r / 3, d, color, 255);
    shore_stroke(p, x - r / 8, y + r / 3, x + r / 2, y - r / 3, d, color, 255);
}
static void target(paint_t p, int x, int y, int r, bool held)
{
    uint32_t color = held ? SURF : SUN;
    shore_disc(p, x, y, r + r / 3, color, 37);
    shore_disc(p, x, y, r, color, 250);
    shore_disc(p, x, y, r - smax(2, r / 7), 0x10263d, 255);
    shore_disc(p, x, y, held ? r * 2 / 3 : r / 3, color, 255);
    for (int k = -1; k <= 1; k += 2) {
        shore_stroke(p, x + k * r * 2 / 3, y, x + k * r * 5 / 4, y, smax(1, r / 8), color, 255);
        shore_stroke(p, x, y + k * r * 2 / 3, x, y + k * r * 5 / 4, smax(1, r / 8), color, 255);
    }
}
static void draw_calibration(shore_calibration_t *c, paint_t p)
{
    int w = p.w, h = p.h, d = smin(w, h), cx = w / 2;
    int f = d < 190 ? 12 : d < 310 ? 16 : 22, r = bound(d / 16, 8, 31);
    shore_box(p, 0, 0, w, h, 0, INK, 255);
    // Sparse navigator's grid. All geometry is based on the logical viewport.
    int grid = smax(12, d / 10);
    for (int y = h / 2 % grid; y < h; y += grid)
        for (int x = cx % grid; x < w; x += grid)
            shore_box(p, x, y, smax(1, d / 220), smax(1, d / 220), 0, 0x396379, 100);
    for (int i = 0; i < 3; i++) {
        int last = 0;
        for (int j = 0; j <= 24; j++) {
            int y = h - (h * (8 - i * 3)) / 100 + lv_trigo_sin(j * 28 + i * 29) * d / (32768 * 48);
            if (j)
                shore_stroke(p, w * (j - 1) / 24, last, w * j / 24, y, smax(1, d / 170), SURF,
                             80 - i * 18);
            last = y;
        }
    }
    if (c->state != SHORE_CAL_POINTS) {
        bool ok = c->state != SHORE_CAL_RETRY;
        int y = h * 31 / 100, rad = bound(d / 11, 11, 52);
        uint32_t col = ok ? SURF : SUN;
        shore_disc(p, cx, y, rad + rad / 3, col, 40);
        shore_disc(p, cx, y, rad, col, 255);
        if (ok)
            check_mark(p, cx, y, rad, INK);
        else {
            int b = rad * 2 / 5;
            shore_stroke(p, cx - b, y - b, cx + b, y + b, rad / 4, INK, 255);
            shore_stroke(p, cx + b, y - b, cx - b, y + b, rad / 4, INK, 255);
        }
        shore_label(p, cx, h * 53 / 100, f, 0, PAPER, ok ? "校准完成" : "偏差过大");
        shore_label(p, cx, h * 70 / 100, f, 0, col, ok ? "轻触继续" : "轻触重新校准");
        return;
    }
    for (unsigned i = 0; i < 4; i++) {
        shore_xy_t pt;
        shore_touch_target(w, h, c->profile.round, i, &pt);
        if (i < c->step) {
            shore_disc(p, pt.x, pt.y, r * 2 / 3, SURF, 240);
            check_mark(p, pt.x, pt.y, r * 2 / 3, INK);
        } else if (i > c->step) {
            shore_disc(p, pt.x, pt.y, smax(3, r / 3), 0x548099, 235);
            shore_disc(p, pt.x, pt.y, smax(1, r / 3 - 2), INK, 255);
        }
    }
    shore_xy_t pos;
    if (!shore_touch_target(w, h, c->profile.round, c->step, &pos))
        return;
    target(p, pos.x, pos.y, r, c->samples != 0);
    int y = c->step == 4 ? h * 64 / 100 : h / 2 - f / 2;
    shore_label(p, cx, y, f, 0, PAPER,
                c->samples     ? "请移开手指"
                : c->step == 4 ? "验证位置"
                               : "依次点按亮圈");
    // On a small round face the final progress row shares the latitude
    // of the two lower check marks. Keep its ends inside the safe chord.
    int gap = smin(f * 3 / 2, d / (c->profile.round && c->step == 4 ? 15 : 10));
    for (int i = 0; i < 5; i++) {
        uint32_t col = i < (int)c->step ? SURF : i == (int)c->step ? SUN : 0x304e69;
        shore_box(p, cx + (i - 2) * gap - gap / 3, y + f, gap * 2 / 3, smax(3, f / 5), f / 4, col,
                  255);
    }
}
static void event_cb(lv_event_t *e)
{
    shore_calibration_t *c = lv_event_get_user_data(e);
    if (lv_event_get_code(e) == LV_EVENT_DELETE)
        free(c);
    else if (lv_event_get_code(e) == LV_EVENT_DRAW_MAIN)
        draw_calibration(c, shore_paint(e));
}
shore_calibration_t *shore_calibration_create(lv_obj_t *parent, unsigned w, unsigned h, bool round)
{
    shore_xy_t tmp;
    if (!parent || !shore_touch_target(w, h, round, 0, &tmp))
        return NULL;
    shore_calibration_t *c = calloc(1, sizeof *c);
    if (!c)
        return NULL;
    c->profile = (shore_touch_profile_t){.width = w, .height = h, .round = round};
    c->obj = shore_base(parent);
    if (!c->obj) {
        free(c);
        return NULL;
    }
    lv_obj_set_size(c->obj, w, h);
    lv_obj_add_event_cb(c->obj, event_cb, LV_EVENT_ALL, c);
    return c;
}
lv_obj_t *shore_calibration_object(shore_calibration_t *c)
{
    return c->obj;
}
unsigned shore_calibration_step(const shore_calibration_t *c)
{
    return c->step;
}
shore_cal_state_t shore_calibration_state(const shore_calibration_t *c)
{
    return c->state;
}
shore_fit_t shore_calibration_error(const shore_calibration_t *c)
{
    return c->error;
}
void shore_calibration_cancel(shore_calibration_t *c)
{
    c->sum_x = c->sum_y = c->samples = 0;
    lv_obj_invalidate(c->obj);
}
shore_cal_state_t shore_calibration_feed(shore_calibration_t *c, bool down, shore_xy_t raw)
{
    if (c->state == SHORE_CAL_DONE)
        return c->state;
    if (down) {
        if (!c->samples)
            lv_obj_invalidate(c->obj);
        if (c->samples < 8) {
            c->sum_x += raw.x;
            c->sum_y += raw.y;
            c->samples++;
        }
        return c->state;
    }
    if (!c->samples)
        return c->state;
    if (c->state == SHORE_CAL_RETRY) {
        c->state = SHORE_CAL_POINTS;
        c->step = 0;
        c->error = SHORE_FIT_OK;
    } else if (c->state == SHORE_CAL_READY)
        c->state = SHORE_CAL_DONE;
    else {
        c->profile.raw[c->step++] = (shore_xy_t){(c->sum_x + c->samples / 2) / c->samples,
                                                 (c->sum_y + c->samples / 2) / c->samples};
        if (c->step == 5) {
            c->error = shore_touch_fit(&c->profile, &c->map);
            c->state = c->error == SHORE_FIT_OK ? SHORE_CAL_READY : SHORE_CAL_RETRY;
        }
    }
    shore_calibration_cancel(c);
    return c->state;
}
bool shore_calibration_result(const shore_calibration_t *c, shore_touch_map_t *map,
                              shore_touch_profile_t *p)
{
    if (c->state != SHORE_CAL_READY && c->state != SHORE_CAL_DONE)
        return false;
    if (map)
        *map = c->map;
    if (p)
        *p = c->profile;
    return true;
}
