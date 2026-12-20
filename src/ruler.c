// SPDX-License-Identifier: MIT
#include "ruler_private.h"
#include "shore_keypad.h"
#include <stdio.h>
#include <stdlib.h>

LV_FONT_DECLARE(shore_r12);
LV_FONT_DECLARE(shore_r16);
LV_FONT_DECLARE(shore_r22);
LV_FONT_DECLARE(shore_r26);

enum { IDLE, MINUS, PLUS, MARKS, TRACK, READOUT };
struct shore_ruler {
    shore_skin_t skin;
    lv_obj_t *obj;
    shore_keypad_t *pad;
    bool editing;
    shore_ruler_config_t cfg;
    int contact, start_x, start_y, origin, offset;
    bool dragged;
};
typedef struct {
    int w, h, cx, heading, number, scale, bar, button, minus, plus, left, right;
    int pad, pitch, tick, font, caption;
    bool round;
} layout_t;

bool shore_ruler_valid(const shore_ruler_config_t *c)
{
    return c && (unsigned)c->shape <= SHORE_ROUND && (unsigned)c->theme <= SHORE_OLED &&
           (unsigned)c->mode <= SHORE_RULER_NUMBER && c->decimals <= 2 && c->minimum >= -99999 &&
           c->maximum <= 99999 && c->minimum < c->maximum && c->step > 0 &&
           (c->maximum - c->minimum) % c->step == 0 && c->value >= c->minimum &&
           c->value <= c->maximum && (c->value - c->minimum) % c->step == 0;
}
static int steps(const shore_ruler_config_t *c)
{
    return (c->maximum - c->minimum) / c->step;
}
static int position(const shore_ruler_config_t *c)
{
    return (c->value - c->minimum) / c->step;
}
static int move_by(const shore_ruler_config_t *c, int32_t delta)
{
    int i = position(c);
    return i + bound(delta, -i, steps(c) - i);
}
static layout_t layout(const shore_ruler_t *m)
{
    int w = lv_obj_get_width(m->obj), h = lv_obj_get_height(m->obj);
    bool round = m->cfg.shape == SHORE_ROUND;
    int side = smin(w, h), b = bound(smin(w / 5, h / 5), 21, 86);
    if (round)
        b = bound(w * 15 / 100, 19, 78);
    int pad = round ? w * 10 / 100 : smax(6, w / 15);
    int minus = round ? w * 29 / 100 : pad + b / 2;
    int gap = smax(5, side / 24);
    int radius = w / 2 - minus - b / 2 - gap;
    int center = w / 2;
    return (layout_t){.w = w,
                      .h = h,
                      .cx = center,
                      .round = round,
                      .pad = pad,
                      .heading = h * (round ? 14 : 11) / 100,
                      .number = h * (round ? 33 : 32) / 100,
                      .scale = h * (round ? 59 : 60) / 100,
                      .bar = h * (round ? 80 : 84) / 100,
                      .button = b,
                      .minus = minus,
                      .plus = w - minus,
                      .left = center - radius,
                      .right = center + radius,
                      .pitch = bound((w - 2 * pad) / 22, 6, 32),
                      .tick = bound(h / 9, 11, 70),
                      .font = bound(smin(h * 24 / 100, w / 4), 18, 92),
                      .caption = bound(smin(w / 11, h / 13), 12, 26)};
}
const lv_font_t *shore_ruler_font(int size)
{
    return size <= 14 ? &shore_r12 : size <= 19 ? &shore_r16 : size <= 23 ? &shore_r22 : &shore_r26;
}
uint32_t shore_ruler_accent(const shore_ruler_config_t *c)
{
    static const uint32_t colors[][5] = {{0x5ce6cd, 0x85baff, 0xffb273, 0xb0b0ff, 0x7de3e9},
                                         {0x007566, 0x225ca6, 0xa9460e, 0x65489e, 0x086887},
                                         {0xb1f964, 0x6cd6ff, 0xff9f77, 0xd4a0ff, 0x78efe2}};
    return colors[c->theme][c->mode];
}
// Decimal digits and the drawn minus share the existing numeric font.
void shore_format_number(char *buf, int v, unsigned digits, bool trim)
{
    unsigned n = (unsigned)abs(v), base = digits == 2 ? 100 : digits ? 10 : 1;
    if (!digits || (trim && n % base == 0))
        snprintf(buf, 16, "%u", n / base);
    else if (digits == 1 || (trim && n % 10 == 0))
        snprintf(buf, 16, "%u.%u", n / base, (n % base) * 10 / base);
    else
        snprintf(buf, 16, "%u.%02u", n / base, n % base);
}
static int length(int size, const char *num, bool neg)
{
    return shore_twidth(size, num) + (neg ? size / 2 : 0);
}
void shore_numeric(paint_t p, int x, int y, int size, const char *num, bool neg, uint32_t ink)
{
    if (neg) {
        int t = smax(1, size / 12);
        shore_box(p, x + 1, y - t / 2, smax(3, size * 35 / 100), t, 1, ink, 255);
        x += size / 2;
    }
    shore_label(p, x, y, size, -1, ink, num);
}
static void heading(paint_t p, layout_t l, const shore_ruler_config_t *c, uint32_t ink)
{
    static const char *titles[] = {"目标温度", "转速", "增益", "百分比", "数值"};
    const char *title = titles[c->mode];
    const lv_font_t *f = shore_ruler_font(l.caption);
    int w = shore_font_width(f, title);
    int y = l.heading, h = smax(16, l.caption * 3 / 2), gap = smax(4, l.caption / 3);
    int x = l.cx - w / 2;
    if (w + h + 2 * gap < l.w * (l.round ? 55 : 85) / 100) {
        int span = w + gap * 3;
        shore_box(p, l.cx - span / 2, y - h / 2, span, h, h / 2, ink, 25);
    }
    shore_font_label(p, x, y, f, -1, ink, title);
}
const char *shore_ruler_unit(shore_ruler_mode_t mode)
{
    static const char *units[] = {"°C", "rpm", "dB", "%", ""};
    return units[mode];
}
static void readout(paint_t p, layout_t l, const shore_ruler_t *m, uint32_t ink)
{
    const shore_ruler_config_t *c = &m->cfg;
    const char *unit = shore_ruler_unit(c->mode);
    const shore_colors_t *pal = shore_skin_colors(&m->skin, c->theme);
    char num[16];
    shore_format_number(num, c->value, c->decimals, false);
    int size = l.font, width = l.w * (l.round ? 76 : 93) / 100;
    int n, u;
    const lv_font_t *small;
    for (;;) {
        small = shore_ruler_font(size * 4 / 10);
        n = length(size, num, c->value < 0);
        u = *unit ? shore_font_width(small, unit) + smax(3, size / 10) : 0;
        if (n + u <= width || size == 12)
            break;
        --size;
    }
    int x = l.cx - (n + u) / 2;
    shore_numeric(p, x, l.number, size, num, c->value < 0, pal->text);
    if (u)
        shore_font_label(p, x + n + u, l.number + smax(0, (size - small->line_height) / 3), small,
                         1, ink, unit);
}

static void scale(paint_t p, layout_t l, const shore_ruler_t *m, uint32_t ink)
{
    const shore_ruler_config_t *c = &m->cfg;
    const shore_colors_t *pal = shore_skin_colors(&m->skin, c->theme);
    int i = position(c), last = steps(c), half = l.cx - l.pad;
    int visible = half / l.pitch + 2, base = l.scale, top = base - l.tick;
    int thickness = bound(l.pitch / 6, 1, 4);
    int f = bound(smin(l.w / 19, l.h / 17), 12, 24);
    int label_y = base + smax(9, l.h * 65 / 1000);
    int stride = 5;
    char digits[16];
    shore_format_number(digits, 99999, c->decimals, false);
    int maxw = length(f, digits, true) + 5;
    if (l.pitch * stride < maxw)
        stride = 10;
    if (last < 12)
        stride = 2;
    shore_box(p, l.pad, base, 2 * half + 1, 1, 0, pal->secondary, 57);
    int previous = 0;
    for (int j = smax(0, i - visible); j <= smin(last, i + visible); ++j) {
        int x = l.cx + (j - i) * l.pitch + m->offset;
        if (x < l.pad || x > l.w - l.pad)
            continue;
        bool major = (j % stride == 0 || j == last);
        int h = major ? l.tick : j % 5 == 0 ? l.tick * 3 / 4 : j % 2 == 0 ? l.tick / 2 : l.tick / 3;
        int a = bound((half - abs(x - l.cx)) * 400 / half, 76, 255);
        int thick = major ? thickness + 1 : thickness;
        shore_box(p, x - thick / 2, base - h, thick, h, smax(1, thick / 2),
                  x <= l.cx ? ink : pal->secondary, a * (major ? 100 : 64) / 100);
        if (major) {
            int v = c->minimum + j * c->step;
            shore_format_number(digits, v, c->decimals, true);
            int span = length(f, digits, v < 0), left = x - span / 2;
            if (left >= l.pad && left >= previous && left + span <= l.w - l.pad) {
                shore_numeric(p, left, label_y, f, digits, v < 0, j == i ? ink : pal->secondary);
                previous = left + span + 5;
            }
        }
    }
    int t = bound(l.pitch / 4, 2, 6), r = t + 1;
    shore_box(p, l.cx - t * 2, top - r, 4 * t + 1, l.tick + r + 2, 2 * t, ink, 38);
    shore_box(p, l.cx - t / 2, top - r, t, l.tick + r + 2, t / 2, ink, 255);
    shore_disc(p, l.cx, top - r, r, ink, 255);
}
static void controls(paint_t p, layout_t l, const shore_ruler_t *m, uint32_t ink)
{
    const shore_ruler_config_t *c = &m->cfg;
    const shore_colors_t *pal = shore_skin_colors(&m->skin, c->theme);
    int r = l.button / 2, y = l.bar, pen = bound(r / 7, 2, 6);
    for (int id = MINUS; id <= PLUS; id++) {
        int x = id == MINUS ? l.minus : l.plus;
        bool disabled = id == MINUS ? c->value == c->minimum : c->value == c->maximum;
        bool active = id == PLUS && !disabled;
        uint32_t color = active ? pal->panel : disabled ? pal->secondary : ink;
        shore_disc(p, x, y, r, ink, disabled ? 14 : active ? 255 : 42);
        if (m->contact == id)
            shore_disc(p, x, y, r, active ? pal->panel : ink, 70);
        shore_box(p, x - r / 2, y - pen / 2, r, pen, pen / 2, color, disabled ? 97 : 255);
        if (id == PLUS)
            shore_box(p, x - pen / 2, y - r / 2, pen, r, pen / 2, color, disabled ? 97 : 255);
    }
    int span = l.right - l.left;
    int knob = bound(l.button / 7, 3, 12);
    int x = l.left + (int)(((int64_t)span * position(c) + steps(c) / 2) / steps(c));
    shore_box(p, l.left, y - pen / 2, span, pen, pen / 2, pal->secondary, 70);
    shore_box(p, l.left, y - pen / 2, x - l.left, pen, pen / 2, ink, 255);
    shore_disc(p, x, y, knob * 2, ink, m->contact == TRACK ? 90 : 38);
    shore_disc(p, x, y, knob, ink, 255);
}
static void draw(shore_ruler_t *m, lv_event_t *ev)
{
    layout_t l = layout(m);
    if (l.w < 128 || l.h < 128)
        return;
    paint_t p = shore_paint(ev);
    uint32_t ink = m->skin.active ? m->skin.colors.line : shore_ruler_accent(&m->cfg);
    heading(p, l, &m->cfg, ink);
    readout(p, l, m, ink);
    scale(p, l, m, ink);
    controls(p, l, m, ink);
}
static int hit(layout_t l, int x, int y)
{
    if (l.w < 128 || l.h < 128 || x < 0 || x >= l.w || y < 0 || y >= l.h)
        return IDLE;
    int dx = x - l.cx, dy = y - l.h / 2;
    if (l.round && dx * dx + dy * dy > l.w * l.w / 4)
        return IDLE;
    int reach = l.button / 2 + smax(3, l.button / 12);
    if (abs(y - l.bar) <= reach) {
        if (x < l.minus - reach || x > l.plus + reach)
            return IDLE;
        if (x <= (l.minus + l.left) / 2)
            return MINUS;
        if (x >= (l.plus + l.right) / 2)
            return PLUS;
        return TRACK;
    }
    if (y >= l.h * 20 / 100 && y < l.h * 41 / 100)
        return READOUT;
    return y >= l.h * 41 / 100 && y < l.bar ? MARKS : IDLE;
}
void shore_ruler_cancel_touch(shore_ruler_t *m)
{
    if (m && m->editing)
        shore_keypad_cancel_touch(m->pad);
    if (!m || m->contact == IDLE)
        return;
    m->offset = 0;
    m->contact = IDLE;
    lv_obj_invalidate(m->obj);
}
static void apply(shore_ruler_t *m, int i, bool notify)
{
    int value = m->cfg.minimum + i * m->cfg.step;
    if (value == m->cfg.value)
        return;
    m->cfg.value = value;
    lv_obj_invalidate(m->obj);
    if (notify)
        lv_obj_send_event(m->obj, LV_EVENT_VALUE_CHANGED, NULL);
}
shore_keypad_t *shore_ruler_keypad(shore_ruler_t *m)
{
    return m && m->editing ? m->pad : NULL;
}
void shore_ruler_cancel_edit(shore_ruler_t *m)
{
    if (!m || !m->editing)
        return;
    shore_ruler_cancel_touch(m);
    m->editing = false;
    lv_obj_set_hidden(shore_keypad_object(m->pad), true);
    lv_obj_invalidate(m->obj);
}
static void finish_edit(lv_event_t *ev)
{
    shore_ruler_t *m = lv_event_get_user_data(ev);
    if (!m->editing)
        return;
    shore_ruler_cancel_edit(m);
    if (lv_event_get_code(ev) == LV_EVENT_READY && lv_event_get_param(ev)) {
        shore_ruler_config_t next = m->cfg;
        next.value = *(const int32_t *)lv_event_get_param(ev);
        if (shore_ruler_valid(&next))
            apply(m, position(&next), true);
    }
}
bool shore_ruler_edit(shore_ruler_t *m)
{
    if (!m)
        return false;
    if (m->editing)
        return true;
    shore_ruler_cancel_touch(m);
    if (!m->pad) {
        m->pad = shore_keypad_create(m->obj, &m->cfg);
        if (!m->pad)
            return false;
        if (m->skin.active) {
            shore_palette_t colors = shore_skin_copy(&m->skin);
            shore_keypad_palette(m->pad, &colors);
        }
        lv_obj_t *obj = shore_keypad_object(m->pad);
        lv_obj_add_event_cb(obj, finish_edit, LV_EVENT_READY, m);
        lv_obj_add_event_cb(obj, finish_edit, LV_EVENT_CANCEL, m);
    } else {
        shore_keypad_begin(m->pad, &m->cfg);
        lv_obj_set_hidden(shore_keypad_object(m->pad), false);
    }
    m->editing = true;
    return true;
}
static int nearest(int distance, int pitch)
{
    return (distance + (distance < 0 ? -pitch / 2 : pitch / 2)) / pitch;
}
static void pointer(shore_ruler_t *m, lv_event_t *ev)
{
    if (m->editing)
        return;
    lv_indev_t *dev = lv_event_get_indev(ev);
    if (!dev || lv_indev_get_type(dev) != LV_INDEV_TYPE_POINTER)
        return;
    lv_area_t bounds;
    lv_point_t pt;
    lv_obj_get_coords(m->obj, &bounds);
    lv_indev_get_point(dev, &pt);
    int x = pt.x - bounds.x1, y = pt.y - bounds.y1;
    layout_t l = layout(m);
    lv_event_code_t code = lv_event_get_code(ev);
    bool up = code == LV_EVENT_RELEASED;
    if (code == LV_EVENT_PRESSED) {
        m->contact = hit(l, x, y);
        m->start_x = x;
        m->start_y = y;
        m->origin = position(&m->cfg);
        m->dragged = false;
        if (m->contact != IDLE)
            lv_obj_invalidate(m->obj);
    }
    if (m->contact == IDLE)
        return;
    int n = steps(&m->cfg), i = position(&m->cfg);
    int dx = x - m->start_x, dy = y - m->start_y, slop = bound(l.pitch / 3, 3, 10);
    if (m->contact == MARKS) {
        if (!m->dragged && abs(dy) >= slop && abs(dy) > abs(dx)) {
            shore_ruler_cancel_touch(m);
            return;
        }
        if (abs(dx) >= slop)
            m->dragged = true;
        if (m->dragged) {
            int wanted = m->origin - nearest(dx, l.pitch);
            i = bound(wanted, 0, n);
            int offset = bound(dx + (i - m->origin) * l.pitch, -l.pitch / 2, l.pitch / 2);
            if ((i == 0 && offset > 0) || (i == n && offset < 0))
                offset = 0;
            if (m->offset != offset) {
                m->offset = offset;
                lv_obj_invalidate(m->obj);
            }
        } else if (up)
            i = bound(i + nearest(m->start_x - l.cx, l.pitch), 0, n);
    } else if (m->contact == TRACK) {
        int span = l.right - l.left;
        i = (int)(((int64_t)n * bound(x - l.left, 0, span) + span / 2) / span);
    } else {
        if (abs(dx) > l.button / 3 || abs(dy) > l.button / 3 || hit(l, x, y) != m->contact) {
            shore_ruler_cancel_touch(m);
            return;
        }
        if (up && m->contact == READOUT) {
            shore_ruler_edit(m);
            return;
        }
        if (up)
            i = move_by(&m->cfg, m->contact == PLUS ? 1 : -1);
    }
    if (up)
        shore_ruler_cancel_touch(m);
    apply(m, i, true);
}

static void event(lv_event_t *ev)
{
    shore_ruler_t *m = lv_event_get_user_data(ev);
    switch (lv_event_get_code(ev)) {
    case LV_EVENT_DRAW_MAIN:
        draw(m, ev);
        break;
    case LV_EVENT_SIZE_CHANGED:
    case LV_EVENT_PRESS_LOST:
        shore_ruler_cancel_touch(m);
        break;
    case LV_EVENT_PRESSED:
    case LV_EVENT_PRESSING:
    case LV_EVENT_RELEASED:
        pointer(m, ev);
        break;
    case LV_EVENT_KEY: {
        uint32_t key = lv_event_get_key(ev);
        if (m->editing) {
            shore_keypad_press(m->pad, key);
            break;
        }
        if (key == LV_KEY_ENTER || (key >= '0' && key <= '9') || key == '-' || key == '+' ||
            key == '.') {
            if (shore_ruler_edit(m) && key != LV_KEY_ENTER)
                shore_keypad_press(m->pad, key);
            break;
        }
        int i;
        if (key == LV_KEY_LEFT || key == LV_KEY_DOWN)
            i = move_by(&m->cfg, -1);
        else if (key == LV_KEY_RIGHT || key == LV_KEY_UP)
            i = move_by(&m->cfg, 1);
        else if (key == LV_KEY_HOME)
            i = 0;
        else if (key == LV_KEY_END)
            i = steps(&m->cfg);
        else
            break;
        shore_ruler_cancel_touch(m);
        apply(m, i, true);
        break;
    }
    case LV_EVENT_DELETE:
        free(m);
        break;
    default:
        break;
    }
}
lv_obj_t *shore_ruler_object(shore_ruler_t *m)
{
    return m ? m->obj : NULL;
}
bool shore_ruler_read(const shore_ruler_t *m, shore_ruler_config_t *out)
{
    if (!m || !out)
        return false;
    *out = m->cfg;
    return true;
}
bool shore_ruler_configure(shore_ruler_t *m, const shore_ruler_config_t *cfg)
{
    if (!m || !shore_ruler_valid(cfg))
        return false;
    shore_ruler_cancel_edit(m);
    shore_ruler_cancel_touch(m);
    m->cfg = *cfg;
    lv_obj_set_style_bg_color(m->obj, lv_color_hex(shore_skin_colors(&m->skin, cfg->theme)->panel),
                              0);
    lv_obj_invalidate(m->obj);
    return true;
}
bool shore_ruler_set(shore_ruler_t *m, int32_t value)
{
    if (!m)
        return false;
    shore_ruler_config_t c = m->cfg;
    c.value = value;
    if (!shore_ruler_valid(&c))
        return false;
    shore_ruler_cancel_edit(m);
    shore_ruler_cancel_touch(m);
    apply(m, position(&c), false);
    return true;
}
bool shore_ruler_nudge(shore_ruler_t *m, int32_t delta)
{
    if (!m)
        return false;
    int i = move_by(&m->cfg, delta);
    if (i == position(&m->cfg))
        return false;
    shore_ruler_cancel_edit(m);
    shore_ruler_cancel_touch(m);
    apply(m, i, false);
    return true;
}
shore_ruler_t *shore_ruler_create(lv_obj_t *parent, const shore_ruler_config_t *config)
{
    shore_ruler_config_t cfg = SHORE_RULER_DEFAULT;
    if (config)
        cfg = *config;
    if (!parent || !shore_ruler_valid(&cfg))
        return NULL;
    shore_ruler_t *m = calloc(1, sizeof *m);
    if (!m)
        return NULL;
    m->obj = shore_base(parent);
    if (!m->obj) {
        free(m);
        return NULL;
    }
    lv_obj_add_event_cb(m->obj, event, LV_EVENT_ALL, m);
    lv_obj_set_style_bg_opa(m->obj, LV_OPA_COVER, 0);
    shore_ruler_configure(m, &cfg);
    return m;
}

bool shore_ruler_palette(shore_ruler_t *m, const shore_palette_t *p)
{
    if (!m || !shore_skin_set(&m->skin, m->obj, m->cfg.theme, p))
        return false;
    if (m->pad)
        shore_keypad_palette(m->pad, p);
    return true;
}
