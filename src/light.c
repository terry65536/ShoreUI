// SPDX-License-Identifier: MIT
#include "internal.h"
#include "shore_targets.h"
#include "shore_light.h"
#include <stdio.h>
#include <stdlib.h>

enum { NONE, POWER, RING, BAR, NIGHT, READ, DAY };
enum { WIDE, TALL, COMPACT };
static const shore_light_state_t scenes[] = {{18, 2700, true}, {68, 4000, true}, {96, 6000, true}};
struct shore_light {
    shore_skin_t skin;
    lv_obj_t *obj;
    shore_light_config_t cfg;
    int contact, start_x, start_y;
    bool large;
};
static bool valid(shore_light_state_t v)
{
    return v.brightness >= 1 && v.brightness <= 100 && v.kelvin >= 2700 && v.kelvin <= 6500 &&
           v.kelvin % 100 == 0;
}
static bool equal(shore_light_state_t a, shore_light_state_t b)
{
    return a.brightness == b.brightness && a.kelvin == b.kelvin && a.on == b.on;
}
bool shore_light_mix(shore_light_state_t v, unsigned scale, shore_light_mix_t *out)
{
    if (!out || !scale || scale > UINT16_MAX || !valid(v))
        return false;
    unsigned total = v.on ? (scale * v.brightness + 50) / 100 : 0;
    unsigned cool = (total * (v.kelvin - 2700u) + 1900) / 3800;
    *out = (shore_light_mix_t){total - cool, cool};
    return true;
}
bool shore_light_read(const shore_light_t *m, shore_light_state_t *out)
{
    if (!m || !out)
        return false;
    *out = m->cfg.state;
    return true;
}
bool shore_light_set(shore_light_t *m, shore_light_state_t v)
{
    if (!m || !valid(v))
        return false;
    if (!equal(m->cfg.state, v)) {
        m->cfg.state = v;
        lv_obj_invalidate(m->obj);
    }
    return true;
}
void shore_light_theme(shore_light_t *m, shore_theme_t theme)
{
    if (!m || (unsigned)theme > SHORE_OLED)
        return;
    m->cfg.theme = theme;
    lv_obj_set_style_bg_color(m->obj, lv_color_hex(shore_skin_colors(&m->skin, theme)->panel), 0);
    lv_obj_invalidate(m->obj);
}
lv_obj_t *shore_light_object(shore_light_t *m)
{
    return m ? m->obj : NULL;
}
bool shore_light_set_large_touch(shore_light_t *m, bool enabled)
{
    if (!m)
        return false;
    if (m->large == enabled)
        return true;
    if (m->contact)
        return false;
    m->large = enabled;
    lv_obj_invalidate(m->obj);
    return true;
}
bool shore_light_large_touch(const shore_light_t *m)
{
    return m && m->large;
}
void shore_light_cancel_touch(shore_light_t *m)
{
    if (!m || !m->contact)
        return;
    m->contact = NONE;
    lv_obj_invalidate(m->obj);
}

typedef struct {
    int w, h, mode, cx, cy, r, start, span;
    int left, right, bar, text, buttons, button_h, button_w;
    int power_y, power_r;
    bool round, large;
} layout_t;
static layout_t layout(const shore_light_t *m)
{
    layout_t l = {0};
    int w = l.w = lv_obj_get_width(m->obj), h = l.h = lv_obj_get_height(m->obj);
    l.round = m->cfg.shape == SHORE_ROUND;
    l.mode = l.round                        ? COMPACT
             : w >= 216 && w * 10 >= h * 13 ? WIDE
             : h * 10 >= w * 13             ? TALL
                                            : COMPACT;
    if (l.mode == WIDE) {
        l.cx = w * 28 / 100;
        l.cy = h / 2;
        l.r = smin(h * 41 / 100, w * 23 / 100);
        l.left = w * 60 / 100;
        l.right = w * 92 / 100;
        l.text = h * 38 / 100;
        l.bar = h * 57 / 100;
        l.buttons = h * 79 / 100;
        l.button_h = smin(h / 6, w / 8);
    } else if (l.mode == TALL) {
        l.cx = w / 2;
        l.cy = h * 31 / 100;
        l.r = smin(w * 41 / 100, h / 4);
        l.left = w * 14 / 100;
        l.right = w * 86 / 100;
        l.text = h * 62 / 100;
        l.bar = h * 73 / 100;
        l.buttons = h * 87 / 100;
        l.button_h = smin(h * 13 / 100, w / 5);
    } else {
        int side = smin(w, h);
        l.cx = w / 2;
        l.cy = l.round ? h / 2 : h * 46 / 100;
        l.r = side * 40 / 100;
        l.left = w / 2 - side * (l.round ? 26 : 32) / 100;
        l.right = w - l.left;
        l.text = h * 69 / 100;
        l.bar = h * 81 / 100;
    }
    l.button_w = (l.right - l.left) * 39 / 100;
    l.large = m->large;
    if (l.large && l.mode != COMPACT) {
        // Keep the three preset centres apart even on the shortest panels.
        l.button_w = smax(32, l.button_w);
        l.button_h = smax(29, l.button_h);
        l.buttons = smin(h - 17, smax(l.buttons, l.bar + 35));
    }
    l.power_y = l.cy - l.r * 36 / 100;
    l.power_r = smax(10, l.r * 19 / 100);
    l.start = l.mode == COMPACT ? 154 : 136;
    l.span = 2 * (270 - l.start);
    return l;
}
#ifdef SHORE_SIM_SNAPSHOT
int shore_light_sim_dial(const shore_light_t *m, int i)
{
    if (!m || (unsigned)i >= 9)
        return -1;
    layout_t l = layout(m);
    int fields[] = {l.cx, l.cy, l.r, l.start, l.span, l.power_y, l.left, l.right, l.bar};
    return fields[i];
}
#endif
static int button_x(layout_t l, int i)
{
    int pitch = (l.right - l.left) * 44 / 100;
    return (l.left + l.right) / 2 + (i - 1) * (l.large ? smax(35, pitch) : pitch);
}
static int offset(int radius, int angle)
{
    int n = radius * lv_trigo_sin(angle);
    return (n + (n < 0 ? -16384 : 16384)) / 32768;
}
static void arc(paint_t p, int x, int y, int radius, int width, int a, int b, uint32_t color,
                int opa)
{
    if (b <= a)
        return;
    lv_draw_arc_dsc_t d;
    lv_draw_arc_dsc_init(&d);
    d.center = (lv_point_t){p.x + x, p.y + y};
    d.radius = radius + width / 2;
    d.width = width;
    d.start_angle = a;
    d.end_angle = b;
    d.rounded = 1;
    d.color = lv_color_hex(color);
    d.opa = opa;
    lv_draw_arc(p.layer, &d);
}
static uint32_t blend(uint32_t a, uint32_t b, int n, int end)
{
    uint32_t out = 0;
    for (int shift = 0; shift <= 16; shift += 8) {
        int v = (((a >> shift) & 255) * (end - n) + ((b >> shift) & 255) * n + end / 2) / end;
        out |= (uint32_t)v << shift;
    }
    return out;
}
static uint32_t temperature(int tick, bool sand)
{
    uint32_t warm = sand ? 0xd4641d : 0xff9e46;
    uint32_t mid = sand ? 0x9e6a29 : 0xffe2a2;
    uint32_t cold = sand ? 0x3268b9 : 0x75caff;
    return tick < 16 ? blend(warm, mid, tick, 16) : blend(mid, cold, tick - 16, 22);
}
LV_FONT_DECLARE(shore_l12);
LV_FONT_DECLARE(shore_l16);
LV_FONT_DECLARE(shore_l22);
LV_FONT_DECLARE(shore_l26);
static const lv_font_t *labels(int size)
{
    return size < 14 ? &shore_l12 : size < 19 ? &shore_l16 : size < 24 ? &shore_l22 : &shore_l26;
}
static void reading(paint_t p, int x, int y, int maxw, int size, int value, const char *unit,
                    uint32_t ink, uint32_t tint)
{
    char n[8];
    snprintf(n, sizeof n, "%u", (unsigned)value);
    const lv_font_t *small;
    int a, b, gap;
    do {
        small = labels(size * 48 / 100);
        a = shore_twidth(size, n);
        b = shore_font_width(small, unit);
        gap = smax(2, size / 13);
        if (a + b + gap <= maxw || size <= 12)
            break;
        size--;
    } while (1);
    int left = x - (a + b + gap) / 2;
    shore_label(p, left, y, size, -1, ink, n);
    shore_font_label(p, left + a + gap, y + smax(0, (size - small->line_height) / 3), small, -1,
                     tint, unit);
}
static void dial(shore_light_t *m, paint_t p, layout_t l, const shore_colors_t *c, uint32_t tint)
{
    shore_light_state_t v = m->cfg.state;
    int x = l.cx, y = l.cy, r = l.r, w = smax(5, r / 9);
    int end = l.start + ((v.brightness - 1) * l.span + 49) / 99;
    uint32_t active = v.on ? tint : c->secondary;
    arc(p, x, y, r, w, l.start, l.start + l.span, c->secondary, 45);
    if (v.on && m->cfg.theme != SHORE_OLED) {
        arc(p, x, y, r, w + w / 2, l.start, end, tint, 30);
        arc(p, x, y, r, w + w / 4, l.start, end, tint, 47);
    }
    arc(p, x, y, r, w, l.start, end, active, v.on ? 255 : 103);
    int lines = r >= 96 ? 40 : 20;
    for (int i = 0; i <= lines; i++) {
        int a = l.start + (l.span * i + lines / 2) / lines;
        // Dots avoid clipping-dependent antialiasing of short oblique
        // strokes where LVGL splits the frame into DMA strips.
        int mark = r - w - smax(2, r / 34);
        int size = i % 5 == 0 ? smax(3, r / 24) : smax(1, r / 48);
        shore_box(p, x + offset(mark, a + 90) - size / 2, y + offset(mark, a) - size / 2, size,
                  size, LV_RADIUS_CIRCLE, a <= end ? active : c->secondary, i % 5 == 0 ? 215 : 115);
    }
    int hx = x + offset(r, end + 90), hy = y + offset(r, end), hr = smax(6, r / 10);
    shore_disc(p, hx, hy, hr + 2, c->panel, 255);
    shore_disc(p, hx, hy, hr, active, 255);
    shore_disc(p, hx, hy, hr / 2, c->panel, 255);
    int py = l.power_y, pr = l.power_r, d = smax(5, pr / 2), thick = smax(2, pr / 9);
    if (l.large) {
        int half = smax(17, r * 41 / 100);
        shore_box(p, x - half, py - pr, 2 * half + 1, 2 * pr + 1, pr,
                  active, m->contact == POWER ? 154 : v.on ? 58 : 34);
    } else {
        shore_disc(p, x, py, pr, active, m->contact == POWER ? 125 : v.on ? 48 : 25);
    }
    arc(p, x, py + 1, d, thick, 310, 590, active, 255);
    shore_stroke(p, x, py - d - 1, x, py, thick, active, 255);
    if (v.on || l.mode != COMPACT)
        reading(p, x, y + r * (l.mode == COMPACT ? 10 : 16) / 100, r * 132 / 100,
                smin(92, r * 59 / 100), v.brightness, "%", v.on ? c->text : c->secondary, active);
    if (l.mode != COMPACT)
        shore_font_label(p, x, y + r * 60 / 100, labels(r / 6), 0, c->secondary,
                         v.on ? "亮度" : "已关");
    else if (!v.on)
        shore_font_label(p, x, y + r * 10 / 100, labels(r / 4), 0, c->text, "已关");
}

static void controls(shore_light_t *m, paint_t p, layout_t l, const shore_colors_t *c,
                     uint32_t tint)
{
    int mid = (l.left + l.right) / 2, len = l.right - l.left;
    int tick = (m->cfg.state.kelvin - 2700) / 100;
    int rad = smax(3, smin(l.h / 34, len / 23));
    if (l.mode == COMPACT)
        rad = smax(3, l.h / 45);
    if (l.mode == WIDE)
        shore_font_label(p, mid, l.h * 19 / 100, labels(l.h / 14), 0, c->secondary, "色温");
    int area = l.mode == COMPACT ? l.w * 53 / 100 : len;
    int size = l.mode == WIDE ? l.h / 6 : l.mode == COMPACT ? l.h * 8 / 100 : l.h * 9 / 100;
    reading(p, mid, l.text, area, bound(size, 12, 76), m->cfg.state.kelvin, "K", c->text, tint);
    // Short adjacent rectangles keep the gradient independent of display depth.
    for (int i = 0; i < 39; i++) {
        int x = l.left + len * i / 39, xx = l.left + len * (i + 1) / 39;
        shore_box(p, x, l.bar - rad, xx - x, rad * 2 + 1, 0, temperature(i, false), 255);
    }
    shore_disc(p, l.left, l.bar, rad, temperature(0, false), 255);
    shore_disc(p, l.right, l.bar, rad, temperature(38, false), 255);
    int knob = l.left + (len * tick + 19) / 38;
    shore_disc(p, knob, l.bar, rad * 2 + 2, c->panel, 255);
    shore_disc(p, knob, l.bar, rad * 2, tint, 255);
    shore_disc(p, knob, l.bar, rad, c->panel, 255);
    if (l.mode == COMPACT)
        return;
    static const char *names[] = {"夜灯", "阅读", "日光"};
    for (int i = 0; i < 3; i++) {
        int x = button_x(l, i), y = l.buttons, bw = l.button_w, bh = l.button_h;
        bool match = equal(m->cfg.state, scenes[i]), pressed = m->contact == i + NIGHT;
        uint32_t color = match ? tint : c->text;
        shore_box(p, x - bw / 2, y - bh / 2, bw, bh, bh / 3, match ? tint : c->secondary,
                  pressed ? 108
                  : match ? 58
                          : 26);
        const lv_font_t *f = labels(smin(bh * 44 / 100, bw * 36 / 100));
        shore_font_label(p, x, y, f, 0, color, names[i]);
    }
}
static void draw(shore_light_t *m, lv_event_t *e)
{
    layout_t l = layout(m);
    if (l.w < 128 || l.h < 128)
        return;
    const shore_colors_t *c = shore_skin_colors(&m->skin, m->cfg.theme);
    uint32_t tint = temperature((m->cfg.state.kelvin - 2700) / 100, m->cfg.theme == SHORE_SAND);
    paint_t p = shore_paint(e);
    if (m->skin.active)
        tint = c->line;
    dial(m, p, l, c, tint);
    controls(m, p, l, c, tint);
}
static int bearing(layout_t l, int dx, int dy)
{
    // LVGL's atan2 takes the vertical component first for screen angles.
    if (!dx && !dy)
        return -1;
    int a = lv_atan2(dy, dx);
    if (a < 90)
        a += 360;
    return a - l.start;
}
static int hit(layout_t l, int x, int y)
{
    int dx = x - l.cx, dy = y - l.cy, dist = dx * dx + dy * dy;
    if (x < 0 || x >= l.w || y < 0 || y >= l.h || (l.round && dist > l.w * l.w / 4))
        return NONE;
    int slop = bound(l.r / 5, 10, 34);
    if (l.large) {
        // Reserve a continuous strip for dragging, including the end stops.
        // The centre-to-centre gap keeps it clear of the preset buttons.
        slop = smax(16, l.r * 22 / 100);
        if (l.mode != COMPACT)
            slop = bound(slop, 16, smax(16, l.buttons - l.button_h / 2 - 3 - l.bar));
    }
    if (abs(y - l.bar) <= slop && x >= l.left - slop && x <= l.right + slop)
        return BAR;
    if (l.mode != COMPACT && abs(y - l.buttons) <= l.button_h / 2 + 2) {
        for (int i = 0; i < 3; i++)
            if (abs(x - button_x(l, i)) <= l.button_w / 2)
                return i + NIGHT;
    }
    int py = y - l.power_y, pr = l.power_r + smax(3, l.r / 14);
    if (l.large && abs(dx) <= smax(16, l.r * 41 / 100) &&
        abs(py) <= smax(16, l.r * 22 / 100))
        return POWER;
    if (dx * dx + py * py <= pr * pr)
        return POWER;
    int tol = smax(11, l.r / 4), a = bearing(l, dx, dy);
    if (l.large)
        tol = smin(l.r / 2, smax(24, tol));
    if (dist >= (l.r - tol) * (l.r - tol) && dist <= (l.r + tol) * (l.r + tol) && a >= -12 &&
        a <= l.span + 12)
        return RING;
    return NONE;
}
size_t shore_light_target_row(const shore_light_t *m, int y, uint8_t *row, size_t capacity)
{
    if (!m || !row)
        return 0;
    layout_t l = layout(m);
    if (l.w < 128 || l.h < 128 || y < 0 || y >= l.h || capacity < (size_t)l.w)
        return 0;
    static const uint8_t ids[] = {SHORE_TARGET_NONE, SHORE_TARGET_POWER, SHORE_TARGET_BRIGHTNESS,
                                  SHORE_TARGET_KELVIN, SHORE_TARGET_NIGHT, SHORE_TARGET_READ,
                                  SHORE_TARGET_DAY};
    for (int x = 0; x < l.w; ++x)
        row[x] = ids[hit(l, x, y)];
    return (size_t)l.w;
}
static void input(shore_light_t *m, lv_event_t *e)
{
    lv_indev_t *d = lv_event_get_indev(e);
    if (!d || lv_indev_get_type(d) != LV_INDEV_TYPE_POINTER)
        return;
    layout_t l = layout(m);
    if (l.w < 128 || l.h < 128)
        return;
    lv_point_t pt;
    lv_area_t a;
    lv_indev_get_point(d, &pt);
    lv_obj_get_coords(m->obj, &a);
    int x = pt.x - a.x1, y = pt.y - a.y1;
    lv_event_code_t code = lv_event_get_code(e);
    if (code == LV_EVENT_PRESSED) {
        m->contact = hit(l, x, y);
        m->start_x = x;
        m->start_y = y;
        if (m->contact)
            lv_obj_invalidate(m->obj);
    }
    if (!m->contact)
        return;
    shore_light_state_t v = m->cfg.state;
    if (m->contact == RING) {
        int dx = x - l.cx, dy = y - l.cy;
        if (dx * dx + dy * dy >= l.r * l.r / 4) {
            int n = bearing(l, dx, dy);
            // The lower gap is a hard stop. Do not wrap a continuous
            // drag from maximum to minimum, even across sparse samples.
            int next = 1 + (bound(n, 0, l.span) * 99 + l.span / 2) / l.span;
            if (code == LV_EVENT_PRESSED || abs(next - (int)v.brightness) <= 50)
                v.brightness = next;
        }
    } else if (m->contact == BAR) {
        int span = l.right - l.left;
        v.kelvin = 2700 + 100 * ((bound(x - l.left, 0, span) * 38 + span / 2) / span);
    } else {
        int slop = bound(l.r / 7, 7, 22);
        if (abs(x - m->start_x) > slop || abs(y - m->start_y) > slop ||
            hit(l, x, y) != m->contact) {
            shore_light_cancel_touch(m);
            return;
        }
        if (code == LV_EVENT_RELEASED) {
            if (m->contact == POWER)
                v.on = !v.on;
            else
                v = scenes[m->contact - NIGHT];
        }
    }
    if (code == LV_EVENT_RELEASED)
        shore_light_cancel_touch(m);
    if (!equal(v, m->cfg.state)) {
        shore_light_set(m, v);
        lv_obj_send_event(m->obj, LV_EVENT_VALUE_CHANGED, NULL);
    }
}
static void light_event(lv_event_t *e)
{
    shore_light_t *m = lv_event_get_user_data(e);
    switch (lv_event_get_code(e)) {
    case LV_EVENT_DELETE:
        free(m);
        break;
    case LV_EVENT_PRESS_LOST:
    case LV_EVENT_SIZE_CHANGED:
        shore_light_cancel_touch(m);
        break;
    case LV_EVENT_PRESSED:
    case LV_EVENT_PRESSING:
    case LV_EVENT_RELEASED:
        input(m, e);
        break;
    case LV_EVENT_DRAW_MAIN:
        draw(m, e);
        break;
    default:
        break;
    }
}
shore_light_t *shore_light_create(lv_obj_t *parent, const shore_light_config_t *config)
{
    shore_light_config_t cfg = SHORE_LIGHT_DEFAULT;
    if (config)
        cfg = *config;
    if (!parent || (unsigned)cfg.shape > SHORE_ROUND || (unsigned)cfg.theme > SHORE_OLED ||
        !valid(cfg.state))
        return NULL;
    shore_light_t *m = calloc(1, sizeof *m);
    if (!m)
        return NULL;
    m->obj = shore_base(parent);
    if (!m->obj) {
        free(m);
        return NULL;
    }
    m->cfg = cfg;
    lv_obj_add_event_cb(m->obj, light_event, LV_EVENT_ALL, m);
    lv_obj_set_style_bg_opa(m->obj, LV_OPA_COVER, 0);
    shore_light_theme(m, cfg.theme);
    return m;
}

bool shore_light_palette(shore_light_t *m, const shore_palette_t *p)
{
    if (!m || !shore_skin_set(&m->skin, m->obj, m->cfg.theme, p))
        return false;
    return true;
}
