// SPDX-License-Identifier: MIT
#include "internal.h"
#include "shore_guide_view.h"
#include "shore_targets.h"
#include <stdio.h>

LV_FONT_DECLARE(shore_g12);
LV_FONT_DECLARE(shore_g16);
LV_FONT_DECLARE(shore_g22);
LV_FONT_DECLARE(shore_g30);

static const lv_font_t *guide_font(int n)
{
    return n < 15 ? &shore_g12 : n < 21 ? &shore_g16 : n < 29 ? &shore_g22 : &shore_g30;
}
static void badge(paint_t p, int x, int y, int f, const char *text, uint32_t tint)
{
    const lv_font_t *font = guide_font(f);
    int w = shore_font_width(font, text) + smax(14, f), h = font->line_height + 4;
    shore_box(p, x - w / 2, y - h / 2, w, h, h / 2, 0x082033, 239);
    shore_font_label(p, x, y, font, 0, tint, text);
}
static void guide_draw(lv_event_t *e)
{
    const shore_guide_t *g = lv_event_get_user_data(e);
    paint_t p = shore_paint(e);
    int s = smin(p.w, p.h), cx = p.w / 2;
    int f = bound(s / 11, 12, 30), y = p.h * 63 / 100;
    bool idle = g->phase == SHORE_GUIDE_IDLE, end = g->phase >= SHORE_GUIDE_DONE;
    bool saving = g->phase == SHORE_GUIDE_WRITING;
    bool hold = shore_guide_long(g->completed);
    uint32_t tint = (idle || end || !hold) ? 0x71f9db : 0xffbe76;
    if (g->phase == SHORE_GUIDE_FAILED)
        tint = 0xff9585;
    shore_box(p, 0, 0, p.w, p.h, g->trace.round ? LV_RADIUS_CIRCLE : 0, 0x041929, 86);
    int unit = bound(s / 23, 5, 17), top = p.h * 12 / 100;
    int thick = s < 200 ? 3 : 5;
    for (int i = 0; i < SHORE_GUIDE_COUNT; i++) {
        int x = cx - 6 * unit + i * unit;
        bool active = !end && !idle && i == (int)g->completed;
        uint32_t col = i < (int)g->completed ? 0x75f2d3 : active ? PAPER : 0x68849c;
        shore_box(p, x - 1, top - thick / 2 - 1, unit, thick + 2, 3, 0x092235, 210);
        shore_box(p, x, top - thick / 2, unit - 2, thick, 2, col, 255);
    }
    int x = end ? cx : g->cx, cy = end ? p.h * 38 / 100 : g->cy, r = g->radius;
    bool pressed = shore_guide_pressed(g);
    shore_disc(p, x, cy, r + 4, tint, 70);
    shore_disc(p, x, cy, r + 1, tint, 255);
    shore_disc(p, x, cy, r - smax(1, r / 12), pressed ? 0x12695e : 0x0a2336, 245);
    if (idle) {
        for (int j = -r / 3; j <= r / 3; j++) {
            int span = (r / 3 - (j < 0 ? -j : j)) * 2 + 1;
            shore_box(p, x - r / 4, cy + j, span, 1, 0, tint, 255);
        }
    } else if (end) {
        int d = smax(2, r / 7);
        if (g->phase == SHORE_GUIDE_DONE) {
            shore_stroke(p, x - r / 2, cy, x - r / 7, cy + r / 3, d, tint, 255);
            shore_stroke(p, x - r / 7, cy + r / 3, x + r / 2, cy - r / 3, d, tint, 255);
        } else
            shore_box(p, x - r / 3, cy - r / 3, 2 * (r / 3), 2 * (r / 3), 2, tint, 255);
    } else {
        shore_disc(p, x, cy, smax(3, r * 2 / 3), tint, 60);
        shore_disc(p, x, cy, pressed ? r / 2 : smax(2, r / 4), tint, 255);
    }
    const char *caption = idle                             ? "点击开始"
                          : saving                         ? "写入中"
                          : g->phase == SHORE_GUIDE_DONE   ? "已完成"
                          : g->phase == SHORE_GUIDE_FAILED ? "写入失败"
                          : end                            ? "已停止"
                          : hold                           ? "长按"
                                                           : "轻点";
    char line[40];
    if (!idle && !end && !saving) {
        snprintf(line, sizeof line, "%02u/12  %s", g->completed + 1, caption);
        caption = line;
    }
    badge(p, cx, y, f, caption, tint);
    if (end) {
        char total[28];
        snprintf(total, sizeof total, "%02u/12", g->completed);
        badge(p, cx, g->stop_y, s < 200 ? 12 : 16, total, PAPER);
    } else if (!saving) {
        int w = g->stop_w, h = g->stop_h;
        shore_box(p, g->stop_x - w / 2, g->stop_y - h / 2, w, h, h / 2, 0x071925, 236);
        shore_font_label(p, g->stop_x, g->stop_y, guide_font(h < 27 ? 12 : 16), 0, PAPER, "停止");
        if (g->retry)
            badge(p, x, cy, 12, "重试", SUN);
    }
}
lv_obj_t *shore_guide_mount(shore_ui_t *ui, shore_guide_t *g, unsigned dead, unsigned jump)
{
    if (!ui || !g)
        return NULL;
    lv_obj_t *root = shore_object(ui);
    shore_config_t c = shore_get(ui);
    c.playing = false;
    c.still = true;
    c.panorama = false;
    c.minute = 1062;
    c.bay = 0;
    shore_set(ui, c);
    shore_set_large_touch(ui, false);
    lv_obj_update_layout(root);
    int w = lv_obj_get_width(root), h = lv_obj_get_height(root);
    if (w < 128 || h < 128 || w > 1024 || h > 1024)
        return NULL;
    /* Use the real hit-test rows. Every pixel in the accepted disc must
     * replay as a coast scene press in the standard layout. */
    uint8_t row[1024];
    int cy = h * 38 / 100, cx = 0, best = 0, start = -1;
    if (!shore_target_row(ui, cy, row, sizeof row))
        return NULL;
    for (int x = 0; x <= w; x++) {
        if (x < w && row[x] == SHORE_TARGET_SCENE) {
            if (start < 0)
                start = x;
        } else if (start >= 0) {
            if (x - start > best) {
                best = x - start;
                cx = (start + x - 1) / 2;
            }
            start = -1;
        }
    }
    int r = bound(smin(w, h) / 9, 12, 60);
    for (int y = cy - r; y <= cy + r; y++) {
        if (!shore_target_row(ui, y, row, sizeof row))
            return NULL;
        for (int x = smax(0, cx - r); x <= smin(w - 1, cx + r); x++) {
            int d = (cx - x) * (cx - x) + (cy - y) * (cy - y);
            if (row[x] != SHORE_TARGET_SCENE)
                while (r > 0 && d <= r * r)
                    r--;
        }
    }
    if (!best || r < 6 || !shore_guide_init(g, w, h, c.shape == SHORE_ROUND, dead, jump, cx, cy, r))
        return NULL;
    shore_coast_embed(ui, true, true);
    lv_obj_t *overlay = shore_base(root);
    if (overlay) {
        lv_obj_set_clickable(overlay, false);
        lv_obj_add_event_cb(overlay, guide_draw, LV_EVENT_DRAW_MAIN, g);
    }
    return overlay;
}
