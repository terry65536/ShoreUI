// SPDX-License-Identifier: MIT
#include "internal.h"
#include "shore_sweep_view.h"
LV_FONT_DECLARE(shore_g12);
LV_FONT_DECLARE(shore_g16);
LV_FONT_DECLARE(shore_g22);
LV_FONT_DECLARE(shore_g30);

static int pitch(const shore_sweep_t *s)
{
    return s->round ? s->w / (2 * s->rings + 1) : smin(s->w / s->cols, s->h / s->rows);
}
static void ring(paint_t p, int x, int y, int radius, int thickness, uint32_t color)
{
    lv_draw_rect_dsc_t d;
    lv_draw_rect_dsc_init(&d);
    d.radius = LV_RADIUS_CIRCLE;
    d.bg_opa = LV_OPA_TRANSP;
    d.border_color = lv_color_hex(color);
    d.border_width = thickness;
    d.border_opa = LV_OPA_COVER;
    lv_area_t a = {p.x + x - radius, p.y + y - radius, p.x + x + radius, p.y + y + radius};
    lv_draw_rect(p.layer, &d, &a);
}
static void intro(paint_t p, const shore_sweep_t *s)
{
    int size = smin(p.w, p.h), x = p.w / 2, y = p.h / 2;
    const lv_font_t *title = size < 170 ? &shore_g16 : size < 235 ? &shore_g22 : &shore_g30;
    const lv_font_t *small = size < 210 ? &shore_g12 : size < 360 ? &shore_g16 : &shore_g22;
    int w = shore_font_width(small, "长按中心停止") + size / 6;
    w = smax(w, shore_font_width(title, "触屏巡检") + size / 6);
    int h = size * 66 / 100;
    shore_box(p, x - w / 2 - 1, y - h / 2 - 1, w + 2, h + 2, size / 9, 0x357283, 255);
    shore_box(p, x - w / 2, y - h / 2, w, h, size / 9, 0x0b2336, 255);
    shore_font_label(p, x, y - h / 3, title, 0, PAPER, "触屏巡检");
    int r = bound(size / 11, 10, 42), cy = y - h / 24;
    shore_disc(p, x, cy, r + 3, 0x153f4b, 255);
    ring(p, x, cy, r, 2, SURF);
    shore_disc(p, x, cy, s->contact ? r * 2 / 3 : r / 3, SURF, 255);
    shore_font_label(p, x, y + h / 5, small, 0, SURF, "轻点开始");
    shore_font_label(p, x, y + h * 37 / 100, small, 0, 0xa7c2d6, "长按中心停止");
}
static void draw(lv_event_t *event)
{
    const shore_sweep_t *s = lv_event_get_user_data(event);
    paint_t p = shore_paint(event);
    int step = pitch(s), u = bound(step / 5, 4, 14);
    bool done = s->phase == SHORE_SWEEP_DONE;
    shore_box(p, 0, 0, p.w, p.h, 0, 0x071929, 255);
    if (s->round) {
        for (int k = 0; k < s->rings; k++)
            ring(p, p.w / 2, p.h / 2, (2 * k + 1) * p.w / (2 * (2 * s->rings + 1)), 1, 0x193b50);
        ring(p, p.w / 2, p.h / 2, p.w / 2 - 2, 2, s->rim_count == s->rim_total ? SURF : 0x28546b);
    } else {
        for (int j = 0; j < s->rows; j++)
            for (int i = 0; i < s->cols; i++) {
                int left = i * p.w / s->cols, top = j * p.h / s->rows;
                int w = (i + 1) * p.w / s->cols - left, h = (j + 1) * p.h / s->rows - top;
                bool rim = !i || !j || i == s->cols - 1 || j == s->rows - 1;
                shore_box(p, left + 1, top + 1, w - 2, h - 2, u, rim ? 0x13364a : 0x102b40, 255);
            }
    }
    for (unsigned i = 0; i < s->total; i++) {
        int x, y;
        if (!shore_sweep_center(s, i, &x, &y))
            continue;
        bool center = i == (s->round ? 0 : (unsigned)s->total / 2);
        int state = shore_sweep_status(s, i);
        if (state) {
            uint32_t c = state == 2 ? 0xffc16d : 0x69efd1;
            shore_disc(p, x, y, u + 3, c, 45);
            shore_disc(p, x, y, u, c, 255);
            shore_disc(p, x, y, smax(1, u / 3), 0x0d4850, 255);
        } else if (done) {
            int d = smax(2, u / 2);
            shore_stroke(p, x - d, y - d, x + d, y + d, 2, SUN, 255);
            shore_stroke(p, x - d, y + d, x + d, y - d, 2, SUN, 255);
        } else {
            uint32_t c = shore_sweep_rim(s, i) ? 0x80a9c4 : 0x557e99;
            ring(p, x, y, u - 1, 1, c);
            shore_disc(p, x, y, smax(1, u / 5), c, 255);
        }
        if (center)
            ring(p, x, y, u + 4, 1, PAPER);
    }
    if (s->phase == SHORE_SWEEP_IDLE)
        intro(p, s);
}
lv_obj_t *shore_sweep_mount(shore_ui_t *ui, shore_sweep_t *s)
{
    if (!ui || !s)
        return NULL;
    lv_obj_t *root = shore_object(ui);
    shore_config_t config = shore_get(ui);
    config.playing = false;
    config.still = true;
    shore_set(ui, config);
    shore_coast_embed(ui, true, true);
    return shore_sweep_create(root, s, config.shape == SHORE_ROUND);
}
lv_obj_t *shore_sweep_create(lv_obj_t *parent, shore_sweep_t *s, bool round)
{
    if (!parent || !s)
        return NULL;
    lv_obj_update_layout(parent);
    if (!shore_sweep_init(s, lv_obj_get_content_width(parent), lv_obj_get_content_height(parent),
                          round))
        return NULL;
    lv_obj_t *view = shore_base(parent);
    if (!view)
        return NULL;
    lv_obj_set_clickable(view, false);
    lv_obj_set_style_bg_opa(view, LV_OPA_COVER, 0);
    lv_obj_set_style_bg_color(view, lv_color_hex(0x071929), 0);
    lv_obj_add_event_cb(view, draw, LV_EVENT_DRAW_MAIN, s);
    return view;
}
void shore_sweep_refresh(lv_obj_t *view, const shore_sweep_t *s)
{
    if (!view || !s)
        return;
    int x, y;
    if (s->last >= 0 && shore_sweep_center(s, s->last, &x, &y)) {
        lv_area_t a;
        lv_obj_get_coords(view, &a);
        int r = bound(pitch(s) / 5, 4, 14) + 6;
        lv_area_t box = {a.x1 + x - r, a.y1 + y - r, a.x1 + x + r, a.y1 + y + r};
        lv_obj_invalidate_area(view, &box);
    } else
        lv_obj_invalidate(view);
}
