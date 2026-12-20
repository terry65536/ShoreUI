// SPDX-License-Identifier: MIT
#include "internal.h"
LV_FONT_DECLARE(shore_f12);
LV_FONT_DECLARE(shore_f14);
LV_FONT_DECLARE(shore_f16);
LV_FONT_DECLARE(shore_f18);
LV_FONT_DECLARE(shore_f22);
LV_FONT_DECLARE(shore_f26);
LV_FONT_DECLARE(shore_f30);
LV_FONT_DECLARE(shore_f34);
LV_FONT_DECLARE(shore_f40);
LV_FONT_DECLARE(shore_f48);
LV_FONT_DECLARE(shore_f56);
LV_FONT_DECLARE(shore_f64);
LV_FONT_DECLARE(shore_f76);
LV_FONT_DECLARE(shore_f92);
const lv_font_t *sfont(int size)
{
    static const struct {
        int size;
        const lv_font_t *font;
    } fonts[] = {{12, &shore_f12}, {14, &shore_f14}, {16, &shore_f16}, {18, &shore_f18},
                 {22, &shore_f22}, {26, &shore_f26}, {30, &shore_f30}, {34, &shore_f34},
                 {40, &shore_f40}, {48, &shore_f48}, {56, &shore_f56}, {64, &shore_f64},
                 {76, &shore_f76}, {92, &shore_f92}};
    for (unsigned i = 1; i < sizeof fonts / sizeof *fonts; i++)
        if (size <= (fonts[i - 1].size + fonts[i].size) / 2)
            return fonts[i - 1].font;
    return &shore_f92;
}
lv_obj_t *shore_base(lv_obj_t *parent)
{
    lv_obj_t *o = lv_obj_create(parent);
    lv_obj_remove_style_all(o);
    lv_obj_set_scrollable(o, false);
    lv_obj_set_scroll_chain(o, false);
    lv_obj_set_click_focusable(o, false);
    lv_obj_set_clickable(o, true);
    lv_obj_set_press_lock(o, true);
    lv_obj_set_size(o, lv_pct(100), lv_pct(100));
    return o;
}
paint_t shore_paint(lv_event_t *e)
{
    lv_obj_t *o = lv_event_get_current_target(e);
    lv_area_t a;
    lv_obj_get_coords(o, &a);
    return (paint_t){lv_event_get_layer(e), a.x1, a.y1, lv_obj_get_width(o), lv_obj_get_height(o)};
}
int twidth(int size, const char *s)
{
    lv_point_t sz;
    lv_text_get_size(&sz, s, sfont(size), 0, 0, LV_COORD_MAX, LV_TEXT_FLAG_NONE);
    return sz.x;
}
void label(paint_t p, int x, int y, int size, int align, uint32_t color, const char *s)
{
    const lv_font_t *f = sfont(size);
    int w = twidth(size, s);
    x += p.x - (align > 0 ? w : align == 0 ? w / 2 : 0);
    y += p.y - f->line_height / 2;
    lv_draw_label_dsc_t d;
    lv_draw_label_dsc_init(&d);
    d.font = f;
    d.color = lv_color_hex(color);
    d.text = s;
    d.text_local = 1;
    lv_area_t a = {x, y, x + w + 2, y + f->line_height + 1};
    lv_draw_label(p.layer, &d, &a);
}
void box(paint_t p, int x, int y, int w, int h, int r, uint32_t rgb, int opa)
{
    if (w <= 0 || h <= 0)
        return;
    lv_draw_rect_dsc_t d;
    lv_draw_rect_dsc_init(&d);
    d.bg_color = lv_color_hex(rgb);
    d.bg_opa = opa;
    d.radius = r;
    lv_area_t a = {p.x + x, p.y + y, p.x + x + w - 1, p.y + y + h - 1};
    lv_draw_rect(p.layer, &d, &a);
}
void stroke(paint_t p, int x, int y, int xx, int yy, int width, uint32_t rgb, int opa)
{
    lv_draw_line_dsc_t d;
    lv_draw_line_dsc_init(&d);
    d.color = lv_color_hex(rgb);
    d.width = width;
    d.opa = opa;
    d.p1.x = p.x + x;
    d.p1.y = p.y + y;
    d.p2.x = p.x + xx;
    d.p2.y = p.y + yy;
    d.round_start = 1;
    d.round_end = 1;
    lv_draw_line(p.layer, &d);
}
void disc(paint_t p, int x, int y, int r, uint32_t rgb, int opa)
{
    box(p, x - r, y - r, 2 * r + 1, 2 * r + 1, LV_RADIUS_CIRCLE, rgb, opa);
}
