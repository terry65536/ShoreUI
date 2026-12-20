// SPDX-License-Identifier: MIT
#include "desk_private.h"
#include <stdio.h>
#include <stdlib.h>

LV_FONT_DECLARE(shore_u12);
LV_FONT_DECLARE(shore_u16);
LV_FONT_DECLARE(shore_u22);
LV_FONT_DECLARE(shore_u26);
LV_FONT_DECLARE(shore_l12);
LV_FONT_DECLARE(shore_l16);
LV_FONT_DECLARE(shore_l22);
LV_FONT_DECLARE(shore_l26);

typedef struct {
    int x, y, w, h;
} rect_t;
typedef struct {
    int w, h;
    rect_t tile[4], handle;
} layout_t;
static layout_t layout(shore_desk_t *d)
{
    int w = lv_obj_get_width(d->root), h = lv_obj_get_height(d->root), side = smin(w, h);
    int gap = smax(3, side / 32);
    bool wide = !d->round && w * 10 >= h * 17, tall = !d->round && h * 10 >= w * 13;
    int cw = wide ? w * 55 / 100 : w, ch = wide ? h : h * (tall ? 47 : d->round ? 54 : 56) / 100;
    int x = wide ? cw : 0, y = wide ? 0 : ch, dx = w - x, dy = h - y;
    int hw = bound(side / 3, 38, 140), hh = bound(h / 17, 8, 28);
    layout_t l = {.w = w, .h = h, .handle = {(w - hw) / 2, h - hh, hw, hh}};
    l.tile[1] = (rect_t){0, 0, cw, ch};
    for (int i = 0; i < 2; i++) {
        if (d->round)
            l.tile[i + 2] = (rect_t){i * w / 2, y, (i + 1) * w / 2 - i * w / 2, dy};
        else if (wide || tall)
            l.tile[i + 2] =
                (rect_t){x + gap, y + gap + i * ((dy - gap) / 2), dx - 2 * gap, (dy - 3 * gap) / 2};
        else
            l.tile[i + 2] =
                (rect_t){gap + i * ((dx - gap) / 2), y + gap, (dx - 3 * gap) / 2, dy - 2 * gap};
    }
    return l;
}
static void arrange(shore_desk_t *d)
{
    layout_t l = layout(d);
    if (l.w <= 0 || l.h <= 0)
        return;
    bool home = d->page == SHORE_DESK_HOME;
    bool full = home || d->page == SHORE_DESK_SENSORS || d->page == SHORE_DESK_COMPARE;
    rect_t a = l.tile[1], b = l.handle;
    lv_obj_set_size(shore_object(d->coast), home ? a.w : l.w, home ? a.h : l.h);
    lv_obj_set_pos(d->glass, full ? 0 : b.x, full ? 0 : b.y);
    lv_obj_set_size(d->glass, full ? l.w : b.w, full ? l.h : b.h);
}
static const lv_font_t *label(bool lamp, int size)
{
    if (lamp)
        return size < 15   ? &shore_l12
               : size < 20 ? &shore_l16
               : size < 25 ? &shore_l22
                           : &shore_l26;
    return size < 15 ? &shore_u12 : size < 20 ? &shore_u16 : size < 25 ? &shore_u22 : &shore_u26;
}
/* The shortcut sits inside the coast tile. It has its own hit area and
 * never covers the meter or the light, including on 128 px round faces. */
bool shore_desk_countdown_area(shore_desk_t *d, lv_area_t *out)
{
    if (!d || !d->countdown || !out || d->page != SHORE_DESK_HOME)
        return false;
    layout_t l = layout(d);
    int side = smin(l.w, l.h);
    if (side < 128)
        return false;
    rect_t a = l.tile[1];
    int h = bound(smin(a.h * 28 / 100, side * 19 / 100), 21, 62);
    int w = smin(a.w - 12, h * 3 + 6);
    int x = d->round ? (a.w - w) / 2 : smax(7, a.w / 18);
    int y = a.h - h - smax(3, (a.h - h * 2) / 6);
    *out = (lv_area_t){x, y, x + w - 1, y + h - 1};
    return true;
}

/* No polling timer. The owner gets one update per displayed second.
 * Away from home only a change of completion status affects the handle. */
static void refresh_time(void *owner, bool done)
{
    shore_desk_t *d = owner;
    bool changed = d->time_up != done;
    d->time_up = done;
    lv_area_t box;
    if (!shore_desk_countdown_area(d, &box)) {
        if (!changed || d->page == SHORE_DESK_COUNTDOWN)
            return;
        rect_t a = layout(d).handle;
        box = (lv_area_t){a.x, a.y, a.x + a.w - 1, a.y + a.h - 1};
    }
    lv_area_t root;
    lv_obj_get_coords(d->root, &root);
    lv_area_move(&box, root.x1, root.y1);
    lv_obj_invalidate_area(d->glass, &box);
}

enum { PICK_TIME = 4 };
static void shortcut(shore_desk_t *d, paint_t p, shore_theme_t theme)
{
    lv_area_t box;
    shore_countdown_state_t s;
    if (!shore_desk_countdown_area(d, &box) || !shore_countdown_read(d->countdown, &s))
        return;
    const shore_colors_t *pal = shore_skin_colors(&d->skin, theme);
    int x = box.x1, y = box.y1, w = lv_area_get_width(&box), h = lv_area_get_height(&box);
    int cy = y + h / 2, cx = x + h / 2, r = h * 29 / 100;
    bool down = d->press == PICK_TIME, done = s.phase == SHORE_CD_DONE;
    uint32_t accent = s.phase == SHORE_CD_PAUSED || done ? pal->marker : pal->line;
    uint32_t bg = down || done ? accent : pal->panel;
    uint32_t fg = down || done ? pal->panel : pal->text;
    uint32_t mark = down || done ? pal->panel : accent;
    shore_box(p, x, y, w, h, h / 2, bg, 255);
    shore_disc(p, cx, cy, r, mark, 255);
    shore_disc(p, cx, cy, r - smax(1, r / 4), bg, 255);
    int t = smax(1, r / 5);
    if (s.phase == SHORE_CD_PAUSED) {
        for (int i = -1; i <= 1; i += 2)
            shore_box(p, cx + i * (r / 3) - t / 2, cy - r / 2, t, r, 0, mark, 255);
    } else {
        shore_box(p, cx - t / 2, cy - r / 2, t, r / 2 + t, 0, mark, 255);
        shore_box(p, cx, cy, r / 2, t, 0, mark, 255);
        shore_box(p, cx - r / 3, cy - r - t - 1, r * 2 / 3, t, 0, mark, 255);
    }
    unsigned sec = (s.remaining_ms + 999) / 1000;
    char value[12];
    snprintf(value, sizeof value, "%02u:%02u", sec / 60, sec % 60);
    int size = h * 55 / 100;
    while (size > 12 && shore_twidth(size, "00:00") > w - h - h / 4)
        --size;
    shore_label(p, x + (w + h) / 2 - h / 8, cy, size, 0, fg, value);
    if (s.phase == SHORE_CD_RUNNING || s.phase == SHORE_CD_PAUSED) {
        int len = (w - h) * sec / s.seconds;
        shore_box(p, x + h / 2, y + h - smax(2, h / 10), smax(1, len), smax(1, h / 16),
                  1, mark, 255);
    }
}

static void hero(shore_desk_t *d, paint_t p, rect_t a, shore_config_t c)
{
    const char *names[] = {"白屿湾", "松岬港", "月牙岛"};
    char clock[8];
    snprintf(clock, sizeof clock, "%02u:%02u", (unsigned)c.minute / 60, (unsigned)c.minute % 60);
    int w = a.w, h = a.h, margin = smax(7, w / 18);
    int f = bound(smin(w / 14, h / 8), 12, 26);
    int title = d->round ? p.h * 12 / 100 : smax(12, h * 19 / 100);
    int size = smin(92, smin(w / 6, h * 35 / 100));
    int x = d->round ? w / 2 : margin;
    int y = d->round ? p.h * 27 / 100 : smax(title + f / 2 + size * 5 / 8, h * 50 / 100);
    if (d->round)
        size = bound(w / 7, 16, 92);
    if (d->countdown) {
        size = smin(size, h * 28 / 100);
        title = smax(9, h * 15 / 100);
        y = h * 42 / 100;
    }
    int align = d->round ? 0 : -1;
    if (d->press == SHORE_DESK_COAST)
        shore_box(p, 0, 0, w, h, 0, INK, 60);
    // A clock, a location and a small directional affordance. Leave the
    // right half free for the landmark, even on narrow landscape panels.
    int r = smax(2, f / 5);
    int nx = x + (d->round ? 0 : 4 * r);
    if (!d->round) {
        shore_disc(p, x + r, title, r, 0x94f5d1, 255);
        shore_disc(p, x + r, title, r * 2, 0x94f5d1, 50);
    }
    shore_label(p, nx + 1, title + 1, f, align, 0x344160, names[c.bay]);
    shore_label(p, nx, title, f, align, 0xffffff, names[c.bay]);
    shore_label(p, x + 1, y + smax(1, size / 24), size, align, 0x283450, clock);
    shore_label(p, x, y, size, align, 0xffffff, clock);
    if (!d->round) {
        int cx = w - margin - f / 2, cy = title, u = smax(2, f / 5);
        shore_disc(p, cx, cy, 3 * u + 2, 0x142442, 157);
        for (int i = -u; i <= u; i++)
            shore_box(p, cx + u / 2 - abs(i), cy + i, 2, 2, 0, 0xffffff, 255);
    }
}
static void glyph(paint_t p, int cx, int cy, int r, int kind, uint32_t ink)
{
    int k = smax(1, r / 4);
    if (kind == 3) {
        shore_disc(p, cx, cy - r / 4, r * 3 / 4, ink, 255);
        shore_box(p, cx - r / 3, cy + r / 2, 2 * (r / 3) + 1, k, 1, ink, 255);
        shore_box(p, cx - r / 4, cy + r / 2 + k + 1, 2 * (r / 4) + 1, k, 1, ink, 200);
    } else {
        for (int i = -1; i <= 1; i++) {
            int bar = r * (i == 0 ? 17 : i < 0 ? 10 : 13) / 10;
            shore_box(p, cx + i * (k + 2) - k / 2, cy + r * 4 / 5 - bar, k + 1, bar,
                      LV_RADIUS_CIRCLE, ink, 255);
        }
    }
}
void shore_reading_digits(paint_t p, int x, int y, int width, int size, int value, int kind,
                          uint32_t ink, uint32_t accent)
{
    bool lamp = kind == 3;
    if (value == SHORE_METER_MISSING) {
        int f = smin(size, width / 2);
        shore_font_label(p, x, y, label(lamp, f), 0, ink, lamp ? "已关" : "缺测");
        return;
    }
    const char *units[] = {"°C", "%", "V", "%"};
    char n[16];
    int raw = abs(value);
    if (lamp)
        snprintf(n, sizeof n, "%d", raw);
    else if (kind == 2)
        snprintf(n, sizeof n, "%d.%02d", raw / 100, raw % 100);
    else
        snprintf(n, sizeof n, "%d.%d", raw / 10, raw % 10);
    int neg = value < 0, sign, full, unit;
    const lv_font_t *small;
    size = bound(size, 12, 92);
    for (;;) {
        small = label(lamp, size / 2);
        sign = neg ? smax(5, size * 2 / 5) : 0;
        full = sign + shore_twidth(size, n);
        unit = shore_font_width(small, units[kind]) + smax(2, size / 12);
        if (full + unit <= width)
            break;
        if (size == 12) {
            unit = 0;
            break;
        }
        size--;
    }
    int left = x - (full + unit) / 2;
    if (neg)
        shore_box(p, left, y, sign - 2, smax(2, size / 12), 1, ink, 255);
    shore_label(p, left + sign, y, size, -1, ink, n);
    if (unit)
        shore_font_label(p, left + full + unit, y + smax(0, (size - small->line_height) / 3), small,
                         1, accent, units[kind]);
}
static void spark(shore_desk_t *d, paint_t p, rect_t a, shore_reading_t data, uint32_t tint)
{
    int count = smin(smin(a.w / 4, 16), data.count);
    if (!count)
        return;
    int first = bound((int)data.index - count / 2, 0, data.count - count);
    int span = smax(1, data.maximum - data.minimum);
    for (int i = 0; i < count; i++) {
        int v = shore_meter_sample(d->meter, first + i);
        int height =
            v == SHORE_METER_MISSING ? 2 : a.h / 5 + (v - data.minimum) * (a.h - a.h / 5) / span;
        int x = a.x + a.w * i / count, bar = smax(2, a.w / count - 2);
        shore_box(p, x, a.y + a.h - height, bar, height, LV_RADIUS_CIRCLE, tint,
                  v == SHORE_METER_MISSING  ? 80
                  : i + first == data.index ? 255
                                            : 144);
    }
}
static void beams(paint_t p, rect_t a, int level, uint32_t ink)
{
    int x = a.x + a.w / 2, y = a.y + a.h / 2, r = smin(a.w, a.h) / 2;
    shore_disc(p, x, y, r, ink, level ? 36 : 15);
    shore_disc(p, x, y, r * 3 / 4, ink, level ? 55 : 18);
    shore_disc(p, x, y, r / 2, ink, level ? 110 + level * 145 / 100 : 38);
    if (!level)
        return;
    for (int i = 0; i < 12; i++) {
        int dx = (r * lv_trigo_sin(i * 30)) / 32768, dy = (r * lv_trigo_sin(90 + i * 30)) / 32768;
        shore_disc(p, x + dx, y + dy, smax(1, r / 18), ink, 210);
    }
}
static void card(shore_desk_t *d, paint_t p, rect_t a, int page, shore_theme_t theme)
{
    const char *names[] = {"温度", "湿度", "电压", "亮度"};
    bool lamp = page == SHORE_DESK_LIGHT, pressed = d->press == page, round = d->round;
    int kind = lamp ? 3 : (int)d->kind;
    shore_reading_t data = {0};
    shore_light_state_t bulb = {0};
    int value = SHORE_METER_MISSING;
    if (lamp) {
        if (shore_light_read(d->light, &bulb) && bulb.on)
            value = bulb.brightness;
    } else if (shore_meter_read(d->meter, &data))
        value = data.value;
    bool sand = theme == SHORE_SAND, black = theme == SHORE_OLED;
    uint32_t tint = lamp ? (sand ? 0x96400c : 0xffbf76) : (sand ? 0x09695e : 0x69ead0);
    if (lamp && bulb.on && bulb.kelvin >= 5100)
        tint = sand ? 0x245884 : 0x90cbff;
    uint32_t bg = sand    ? (lamp ? 0xffdfb6 : 0xbcece0)
                  : black ? 0x090f13
                          : (lamp ? 0x302c30 : 0x10383f);
    uint32_t text = sand ? 0x102c35 : 0xf7fcff;
    if (d->skin.active) {
        const shore_colors_t *c = &d->skin.colors;
        text = c->text;
        bg = c->control;
        tint = lamp ? c->marker : c->line;
    }
    int w = a.w, h = a.h, radius = smin(w, h) / 6;
    if (!round)
        shore_box(p, a.x, a.y, w, h, radius, bg, 255);
    if (pressed)
        shore_box(p, a.x, a.y, w, h, round ? 0 : radius, tint, 48);
    int deco = (!round && w >= 130 && w * 10 >= h * 17) ? smin(h * 61 / 100, w * 34 / 100) : 0;
    int cx = a.x + (w - deco) / 2;
    int title = a.y + h * 28 / 100, y = a.y + h * 66 / 100;
    int avail = w - deco - smax(4, w / 14);
    if (round) {
        cx = p.w / 2 + (lamp ? 1 : -1) * (p.w * 18 / 100);
        title = p.h * 63 / 100;
        y = p.h * 75 / 100;
        avail = p.w * 30 / 100;
    }
    int size = round ? p.w / 10 : smin(h * 40 / 100, avail * 31 / 100);
    int f = round ? bound(p.w / 18, 12, 26) : bound(smin(h / 5, avail / 5), 12, 26);
    int icon = smax(4, f * 47 / 100);
    const lv_font_t *font = label(lamp, f);
    static const char *history[] = {"温度回看", "湿度回看", "电压回看"};
    const char *title_text = names[kind];
    if (!lamp && data.count && !data.latest && avail >= 4 * f)
        title_text = history[kind];
    int tw = shore_font_width(font, title_text);
    bool show = tw + icon * 4 <= avail;
    if (show)
        glyph(p, cx - tw / 2 - icon / 2, title, icon, kind, tint);
    shore_font_label(p, cx + (show ? icon * 3 / 2 : 0), title, font, 0, tint, title_text);
    shore_reading_digits(p, cx, y, avail, size, value, kind, text, tint);
    if (deco) {
        rect_t area = {a.x + w - deco - w / 13, a.y + (h - deco) / 2, deco, deco};
        if (lamp)
            beams(p, area, bulb.on ? bulb.brightness : 0, tint);
        else
            spark(d, p, area, data, tint);
    }
}

enum { PICK_SENSOR = 5 };
static bool columns(layout_t l)
{
    return l.w >= 222 && l.w * 10 >= l.h * 13;
}
static rect_t sensor_area(shore_desk_t *d, layout_t l, int k)
{
    int index = 0, n = (int)d->count, w = l.w, h = l.h;
    for (int i = 0; i < k; i++)
        if (d->sensors[i])
            index++;
    int gap = smax(3, smin(w, h) / 32);
    if (d->round) {
        int dy = h * (n == 3 ? 25 : 29) / 100;
        int center = h / 2 + (2 * index + 1 - n) * dy / 2;
        int margin = w * (n == 3 && index != 1 ? 16 : 11) / 100;
        int height = dy - gap;
        return (rect_t){margin, center - height / 2, w - 2 * margin, height};
    }
    if (columns(l)) {
        int dx = (w - gap) / n;
        return (rect_t){gap + index * dx, gap, dx - gap, h - l.handle.h - 2 * gap};
    }
    int dy = (h - l.handle.h - gap) / n;
    return (rect_t){gap, gap + index * dy, w - 2 * gap, dy - gap};
}
void shore_desk_refresh_sensor(shore_desk_t *d, shore_quantity_t k)
{
    if (!shore_desk_sensor(d, k))
        return;
    if (d->page == SHORE_DESK_COMPARE) {
        // All lanes share one time scale. One write can move all three.
        lv_obj_invalidate(d->glass);
        return;
    }
    layout_t l = layout(d);
    rect_t a;
    if (d->page == SHORE_DESK_SENSORS)
        a = sensor_area(d, l, k);
    else if (d->page == SHORE_DESK_HOME && d->kind == k)
        a = l.tile[2];
    else
        return;
    lv_area_t box;
    lv_obj_get_coords(d->glass, &box);
    box.x1 += a.x;
    box.y1 += a.y;
    box.x2 = box.x1 + a.w - 1;
    box.y2 = box.y1 + a.h - 1;
    lv_obj_invalidate_area(d->glass, &box);
}
// Viewing a pinned point keeps it in the middle when possible. A hole
// gets a short muted marker instead of a fabricated height.
static void bars(paint_t p, rect_t a, shore_meter_t *m, shore_reading_t v, uint32_t tint,
                 uint32_t hole)
{
    if (a.w < 8 || a.h < 6 || !v.count)
        return;
    int n = smin(v.count, bound(a.w / 5, 5, 24));
    int first = bound((int)v.index - n / 2, 0, v.count - n);
    int span = smax(1, v.maximum - v.minimum);
    int step = a.w / n, bw = bound(step * 2 / 3, 2, 14);
    for (int i = 0; i < n; i++) {
        int j = first + i;
        int x = a.x + ((i * 2 + 1) * a.w) / (n * 2) - bw / 2;
        int value = shore_meter_sample(m, j);
        if (value == SHORE_METER_MISSING) {
            shore_box(p, x, a.y + a.h - 3, bw, 3, 2, hole, j == v.index ? 255 : 125);
            continue;
        }
        int height = a.h / 5 + (a.h * 4 / 5) * (value - v.minimum) / span;
        if (v.maximum == v.minimum)
            height = a.h / 2;
        height = smax(3, height);
        int y = a.y + a.h - height;
        shore_box(p, x, y, bw, height, LV_RADIUS_CIRCLE, tint, j == v.index ? 255 : 118);
    }
}
static void empty_reading(paint_t p, int x, int y, int size, uint32_t ink)
{
    int w = bound(size / 3, 4, 15);
    shore_box(p, x - w - 2, y, w, smax(2, w / 4), 2, ink, 160);
    shore_box(p, x + 2, y, w, smax(2, w / 4), 2, ink, 160);
}
static void overview_card(shore_desk_t *d, paint_t p, layout_t l, int k, shore_theme_t theme)
{
    static const char *names[] = {"温度", "湿度", "电压"};
    static const uint32_t dark[] = {0x57e6ca, 0x89c2ff, 0xffbf79};
    static const uint32_t pale[] = {0x04685c, 0x2459a7, 0x9c430c};
    static const uint32_t bg[] = {0x10373e, 0x152f4e, 0x382e31};
    static const uint32_t sand[] = {0xc9efe3, 0xd8e9ff, 0xffe1bb};
    static const uint32_t oled[] = {0x061b16, 0x0a1424, 0x201309};
    shore_meter_t *m = d->sensors[k];
    shore_reading_t v = {0};
    bool filled = shore_meter_read(m, &v);
    bool missing = filled && v.value == SHORE_METER_MISSING;
    const shore_colors_t *c = shore_skin_colors(&d->skin, theme);
    uint32_t accent = theme == SHORE_SAND ? pale[k] : dark[k];
    uint32_t base = theme == SHORE_SAND ? sand[k] : theme == SHORE_OLED ? oled[k] : bg[k];
    uint32_t warn = theme == SHORE_SAND ? 0x9c3035 : 0xff9c92;
    if (d->skin.active) {
        base = c->control;
        accent = k == 0 ? c->line : k == 1 ? c->secondary : c->marker;
        warn = c->marker;
    }
    uint32_t status = missing ? warn : accent;
    rect_t a = sensor_area(d, l, k);
    int x = a.x, y = a.y, w = a.w, h = a.h, cx = x + w / 2, cy = y + h / 2;
    bool col = columns(l);
    int radius = d->round ? h / 3 : smin(w, h) / 6;
    shore_box(p, x, y, w, h, radius, base, 255);
    if (d->press == PICK_SENSOR + k)
        shore_box(p, x, y, w, h, radius, accent, 54);
    char time[8];
    snprintf(time, sizeof time, "%02u:%02u", v.minute / 60u, v.minute % 60u);
    const char *tag = missing ? "缺测" : v.latest ? "最新" : "回看";
    int dx, dy, width, size;
    if (col) {
        int f = bound(smin(w / 7, h / 10), 12, 26);
        int title = y + h * 16 / 100, r = smax(6, f * 3 / 4);
        const lv_font_t *font = label(false, f);
        int tw = shore_font_width(font, names[k]);
        int space = w - tw - 2 * r;
        if (space > 10) {
            shore_meter_icon(p, cx - tw / 2 - r / 3, title, r, accent, k);
            shore_font_label(p, cx + r + 3, title, font, 0, accent, names[k]);
        } else
            shore_font_label(p, cx, title, font, 0, accent, names[k]);
        dx = cx;
        dy = y + h * 39 / 100;
        width = w * 90 / 100;
        size = smin(h * 21 / 100, w * 36 / 100);
        bars(p, (rect_t){x + w / 8, y + h * 57 / 100, w * 3 / 4, h * 19 / 100}, m, v, accent, warn);
        if (filled) {
            int small = bound(smin(w / 8, h / 13), 12, 22);
            int ty = y + h * 88 / 100;
            const lv_font_t *tagfont = label(false, small);
            int one = shore_font_width(tagfont, tag), two = shore_twidth(small, time);
            if (one + two + small * 2 <= w) {
                int start = cx - (one + two + small) / 2;
                shore_box(p, start - small / 4, ty - small * 3 / 4, one + small / 2, small * 3 / 2,
                          small / 2, status, 32);
                shore_font_label(p, start, ty, tagfont, -1, status, tag);
                shore_label(p, start + one + small, ty, small, -1, c->secondary, time);
            } else
                shore_label(p, cx, ty, small, 0, c->secondary, time);
        }
    } else {
        bool trend = w >= 175;
        int f = bound(smin(w / 13, h / 4), 12, 26);
        int r = smax(6, f * 3 / 4);
        int lead = trend ? w * 36 / 100 : w * 41 / 100;
        int middle = trend ? w * 25 / 100 : 0;
        int left = x + lead / 2;
        bool clock = filled && h >= 44 && lead >= 45;
        int title = clock ? y + h * 33 / 100 : cy;
        const lv_font_t *font = label(false, f);
        int tw = shore_font_width(font, names[k]);
        if (tw + 2 * r + 12 <= lead) {
            shore_meter_icon(p, left - tw / 2 - r / 3, title, r, accent, k);
            shore_font_label(p, left + r + 3, title, font, 0, accent, names[k]);
        } else
            shore_font_label(p, left, title, font, 0, accent, names[k]);
        if (clock) {
            int small = bound(f * 3 / 4, 12, 22);
            int ty = y + h * 70 / 100;
            int one = shore_font_width(label(false, small), tag), two = shore_twidth(small, time);
            if (lead >= one + two + small + 6) {
                int start = left - (one + two + small / 2) / 2;
                shore_font_label(p, start, ty, label(false, small), -1, status, tag);
                shore_label(p, start + one + small / 2, ty, small, -1, c->secondary, time);
            } else
                shore_label(p, left, ty, small, 0, c->secondary, time);
        }
        if (trend)
            bars(p, (rect_t){x + lead, y + h / 4, middle, h / 2}, m, v, accent, warn);
        width = w - lead - middle;
        dx = x + w - width / 2 - w / 50;
        dy = cy;
        width -= w / 16;
        size = smin(h * 45 / 100, width * 35 / 100);
    }
    if (filled)
        shore_reading_digits(p, dx, dy, width, size, v.value, k, missing ? warn : c->text, accent);
    else
        empty_reading(p, dx, dy, size, c->secondary);
}
static void handle(shore_desk_t *d, paint_t p, rect_t a)
{
    int w = a.w * 2 / 3, bar = bound(a.h / 4, 2, 5), y = a.y + a.h - bar * 2;
    int x = a.x + (a.w - w) / 2;
    const shore_colors_t *pal = &d->skin.colors;
    uint32_t fg =
        d->skin.active ? (d->press == 0 ? pal->line : pal->text) : (d->press == 0 ? SURF : PAPER);
    shore_box(p, x - 2, y - 1, w + 4, bar + 2, LV_RADIUS_CIRCLE,
              d->skin.active ? pal->panel : 0x081223, 205);
    if (d->time_up && d->page != SHORE_DESK_COUNTDOWN && d->press != 0)
        fg = d->skin.active ? pal->marker : SUN;
    shore_box(p, x, y, w, bar, LV_RADIUS_CIRCLE, fg, 235);
    if (d->time_up && d->page != SHORE_DESK_COUNTDOWN)
        shore_disc(p, x + w + a.w / 12, y, smax(2, bar), fg, 255);
}

static void draw(shore_desk_t *d, paint_t p)
{
    if (d->page == SHORE_DESK_COMPARE) {
        if (p.w >= 128 && p.h >= 128) {
            shore_compare_draw(d, p);
            handle(d, p, layout(d).handle);
        }
        return;
    }
    if (d->page == SHORE_DESK_SENSORS) {
        if (p.w < 128 || p.h < 128)
            return;
        layout_t l = layout(d);
        shore_theme_t theme = shore_get(d->coast).theme;
        for (int k = 0; k < 3; k++)
            if (d->sensors[k])
                overview_card(d, p, l, k, theme);
        handle(d, p, l.handle);
        return;
    }
    if (d->page != SHORE_DESK_HOME) {
        handle(d, p, (rect_t){0, 0, p.w, p.h});
        return;
    }
    if (p.w < 128 || p.h < 128)
        return;
    shore_config_t c = shore_get(d->coast);
    layout_t l = layout(d);
    hero(d, p, l.tile[1], c);
    if (d->countdown)
        shortcut(d, p, c.theme);
    if (d->round) {
        int y = l.tile[2].y;
        const shore_colors_t *pal = shore_skin_colors(&d->skin, c.theme);
        shore_box(p, 0, y, p.w, p.h - y, 0, pal->panel, 255);
        shore_box(p, p.w / 2, y + p.h / 16, 1, p.h / 5, 0, pal->secondary, 90);
    }
    card(d, p, l.tile[2], 2, c.theme);
    card(d, p, l.tile[3], 3, c.theme);
}
static int hit(shore_desk_t *d, int x, int y)
{
    layout_t l = layout(d);
    if (d->round) {
        int dx = 2 * x - l.w, dy = 2 * y - l.h;
        if (dx * dx + dy * dy > l.w * l.w)
            return -1;
    }
    lv_area_t box;
    if (shore_desk_countdown_area(d, &box) && x >= box.x1 && x <= box.x2 && y >= box.y1 &&
        y <= box.y2)
        return PICK_TIME;
    if (d->page == SHORE_DESK_COMPARE) {
        if (y >= l.handle.y)
            return x >= l.handle.x && x < l.handle.x + l.handle.w ? 0 : -1;
        return shore_compare_hit(d, x, y);
    }
    if (d->page == SHORE_DESK_SENSORS) {
        for (int k = 0; k < 3; k++) {
            if (!d->sensors[k])
                continue;
            rect_t a = sensor_area(d, l, k);
            if (x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h)
                return PICK_SENSOR + k;
        }
    }
    for (int i = 0; i <= 3; i++) {
        if (d->page == SHORE_DESK_HOME ? i == 0 : i != 0)
            continue;
        rect_t a = i ? l.tile[i] : l.handle;
        if (x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h)
            return i;
    }
    return -1;
}
void shore_desk_cancel_touch(shore_desk_t *d)
{
    if (!d)
        return;
    if (d->press >= 0) {
        d->press = -1;
        lv_obj_invalidate(d->glass);
    }
    shore_cancel_touch(d->coast);
    shore_meter_cancel_touch(d->meter);
    shore_light_cancel_touch(d->light);
    shore_countdown_cancel_touch(d->countdown);
}
static void select_page(shore_desk_t *d, shore_page_t page)
{
    shore_desk_cancel_touch(d);
    d->page = page;
    bool away = page != SHORE_DESK_HOME && page != SHORE_DESK_COAST;
    lv_obj_set_hidden(shore_object(d->coast), away);
    for (int i = 0; i < 3; i++)
        if (d->sensors[i])
            lv_obj_set_hidden(shore_meter_object(d->sensors[i]),
                              page != SHORE_DESK_METER || d->sensors[i] != d->meter);
    lv_obj_set_hidden(shore_light_object(d->light), page != SHORE_DESK_LIGHT);
    if (d->countdown)
        lv_obj_set_hidden(shore_countdown_object(d->countdown), page != SHORE_DESK_COUNTDOWN);
    shore_coast_embed(d->coast, page == SHORE_DESK_HOME, away);
    arrange(d);
    /* The overlay changes from a full home surface to a narrow handle.
     * A second touch can arrive before LVGL draws the first new frame. */
    if (d->countdown)
        lv_obj_update_layout(d->root);
    if (page == SHORE_DESK_HOME || page == SHORE_DESK_COMPARE)
        shore_desk_refresh(d);
    lv_obj_invalidate(d->root);
}
bool shore_desk_show(shore_desk_t *d, shore_page_t page)
{
    if (!d || (unsigned)page > SHORE_DESK_COUNTDOWN ||
        (page == SHORE_DESK_COUNTDOWN && !d->countdown) ||
        ((page == SHORE_DESK_SENSORS || page == SHORE_DESK_COMPARE) && d->count < 2))
        return false;
    if (d->page != page)
        select_page(d, page);
    return true;
}
void shore_desk_refresh(shore_desk_t *d)
{
    if (d && (d->page == SHORE_DESK_HOME || d->page == SHORE_DESK_SENSORS ||
              d->page == SHORE_DESK_COMPARE)) {
        shore_config_t c = shore_get(d->coast);
        lv_obj_set_style_bg_color(d->root,
                                  lv_color_hex(shore_skin_colors(&d->skin, c.theme)->panel), 0);
        lv_obj_invalidate(d->glass);
    }
}
static void input(shore_desk_t *d, lv_event_t *ev)
{
    lv_indev_t *dev = lv_event_get_indev(ev);
    if (!dev || lv_indev_get_type(dev) != LV_INDEV_TYPE_POINTER)
        return;
    lv_point_t pt;
    lv_area_t bounds;
    lv_indev_get_point(dev, &pt);
    lv_obj_get_coords(d->root, &bounds);
    int x = pt.x - bounds.x1, y = pt.y - bounds.y1;
    lv_event_code_t code = lv_event_get_code(ev);
    if (code == LV_EVENT_PRESSED) {
        d->press = hit(d, x, y);
        d->x = x;
        d->y = y;
        if (d->press == CMP_DRAG)
            shore_compare_drag(d, x);
        if (d->press >= 0)
            lv_obj_invalidate(d->glass);
        return;
    }
    if (d->press < 0)
        return;
    if (d->press == CMP_DRAG) {
        shore_compare_drag(d, x);
        if (code == LV_EVENT_RELEASED) {
            d->press = -1;
            lv_obj_invalidate(d->glass);
        }
        return;
    }
    int slop = bound(smin(lv_obj_get_width(d->root), lv_obj_get_height(d->root)) / 15, 8, 30);
    bool up = d->press == 0 && d->y - y >= slop && abs(d->x - x) <= slop * 2;
    if (!up && (abs(d->x - x) > slop || abs(d->y - y) > slop ||
                (hit(d, x, y) != d->press && !(d->press == 0 && y < d->y)))) {
        shore_desk_cancel_touch(d);
        return;
    }
    if (code == LV_EVENT_LONG_PRESSED && d->page == SHORE_DESK_SENSORS && d->press >= PICK_SENSOR) {
        select_page(d, SHORE_DESK_COMPARE);
        lv_obj_send_event(d->root, LV_EVENT_VALUE_CHANGED, NULL);
        return;
    }
    if (code == LV_EVENT_RELEASED) {
        int target = d->press;
        if (target >= CMP_PREV) {
            if (target == CMP_LATEST)
                shore_desk_compare_latest(d);
            else
                shore_desk_compare_step(d, target == CMP_PREV ? -1 : 1);
            d->press = -1;
            lv_obj_invalidate(d->glass);
            return;
        }
        if (target == PICK_TIME)
            select_page(d, SHORE_DESK_COUNTDOWN);
        else if (target >= PICK_SENSOR)
            shore_desk_open_sensor(d, (shore_quantity_t)(target - PICK_SENSOR));
        else if (d->count > 1 && (target == SHORE_DESK_METER ||
                                  (target == SHORE_DESK_HOME &&
                                   (d->page == SHORE_DESK_METER || d->page == SHORE_DESK_COMPARE))))
            select_page(d, SHORE_DESK_SENSORS);
        else
            select_page(d, (shore_page_t)target);
        lv_obj_send_event(d->root, LV_EVENT_VALUE_CHANGED, NULL);
    }
}
static void overlay(lv_event_t *ev)
{
    shore_desk_t *d = lv_event_get_user_data(ev);
    switch (lv_event_get_code(ev)) {
    case LV_EVENT_DRAW_MAIN:
        draw(d, shore_paint(ev));
        break;
    case LV_EVENT_PRESS_LOST:
        shore_desk_cancel_touch(d);
        break;
    case LV_EVENT_PRESSED:
    case LV_EVENT_PRESSING:
    case LV_EVENT_LONG_PRESSED:
    case LV_EVENT_RELEASED:
        input(d, ev);
        break;
    default:
        break;
    }
}
static void container(lv_event_t *ev)
{
    shore_desk_t *d = lv_event_get_user_data(ev);
    if (lv_event_get_code(ev) == LV_EVENT_DELETE)
        free(d);
    else if (lv_event_get_code(ev) == LV_EVENT_SIZE_CHANGED && d->glass) {
        shore_desk_cancel_touch(d);
        arrange(d);
    }
}
shore_desk_t *shore_desk_create(lv_obj_t *parent, const shore_desk_config_t *config)
{
    shore_desk_config_t cfg = SHORE_DESK_DEFAULT;
    if (config)
        cfg = *config;
    if (!parent || (unsigned)cfg.coast.shape > SHORE_ROUND ||
        (unsigned)cfg.coast.theme > SHORE_OLED || cfg.coast.bay > 2 || cfg.coast.minute >= 1440 ||
        !cfg.coast.speed || cfg.coast.speed > 1800)
        return NULL;
    shore_desk_t *d = calloc(1, sizeof *d);
    if (!d)
        return NULL;
    d->press = -1;
    d->root = shore_base(parent);
    if (!d->root) {
        free(d);
        return NULL;
    }
    lv_obj_add_event_cb(d->root, container, LV_EVENT_ALL, d);
    lv_obj_set_style_bg_opa(d->root, LV_OPA_COVER, 0);
    d->kind = cfg.meter.quantity;
    d->round = cfg.coast.shape == SHORE_ROUND;
    cfg.light.shape = cfg.meter.shape = cfg.coast.shape;
    d->coast = shore_create(d->root, &cfg.coast);
    d->meter = shore_meter_create(d->root, &cfg.meter);
    d->light = shore_light_create(d->root, &cfg.light);
    if (!d->coast || !d->meter || !d->light || !(d->glass = shore_base(d->root))) {
        lv_obj_delete(d->root);
        return NULL;
    }
    lv_obj_add_event_cb(d->glass, overlay, LV_EVENT_ALL, d);
    d->sensors[d->kind] = d->meter;
    d->count = 1;
    select_page(d, SHORE_DESK_HOME);
    return d;
}
lv_obj_t *shore_desk_object(shore_desk_t *d)
{
    return d ? d->root : NULL;
}
shore_page_t shore_desk_page(const shore_desk_t *d)
{
    return d ? d->page : SHORE_DESK_HOME;
}
shore_ui_t *shore_desk_coast(shore_desk_t *d)
{
    return d ? d->coast : NULL;
}
shore_meter_t *shore_desk_meter(shore_desk_t *d)
{
    return d ? d->meter : NULL;
}
shore_light_t *shore_desk_light(shore_desk_t *d)
{
    return d ? d->light : NULL;
}
shore_meter_t *shore_desk_sensor(shore_desk_t *d, shore_quantity_t k)
{
    return d && (unsigned)k < 3 ? d->sensors[k] : NULL;
}
shore_quantity_t shore_desk_quantity(const shore_desk_t *d)
{
    return d ? d->kind : SHORE_TEMPERATURE;
}
shore_meter_t *shore_desk_add_sensor(shore_desk_t *d, const shore_meter_config_t *cfg)
{
    if (!d || !cfg || (unsigned)cfg->quantity > SHORE_VOLTAGE || d->sensors[cfg->quantity])
        return NULL;
    shore_meter_config_t c = *cfg;
    c.shape = d->round ? SHORE_ROUND : SHORE_RECT;
    shore_meter_t *m = shore_meter_create(d->root, &c);
    if (!m)
        return NULL;
    shore_desk_cancel_touch(d);
    lv_obj_t *o = shore_meter_object(m);
    lv_obj_set_hidden(o, true);
    lv_obj_move_to_index(o, lv_obj_get_index(d->glass));
    d->sensors[c.quantity] = m;
    if (d->skin.active) {
        shore_palette_t colors = shore_skin_copy(&d->skin);
        shore_meter_palette(m, &colors);
    }
    d->count++;
    shore_desk_refresh(d);
    return m;
}
bool shore_desk_open_sensor(shore_desk_t *d, shore_quantity_t k)
{
    shore_meter_t *m = shore_desk_sensor(d, k);
    if (!m)
        return false;
    shore_desk_cancel_touch(d);
    d->kind = k;
    d->meter = m;
    select_page(d, SHORE_DESK_METER);
    return true;
}
shore_countdown_t *shore_desk_countdown(shore_desk_t *d)
{
    return d ? d->countdown : NULL;
}
shore_countdown_t *shore_desk_add_countdown(shore_desk_t *d, unsigned seconds)
{
    if (!d || d->countdown || !seconds || seconds > 3600)
        return NULL;
    shore_config_t coast = shore_get(d->coast);
    shore_countdown_config_t c = {coast.shape, coast.theme, seconds};
    shore_countdown_t *m = shore_countdown_create(d->root, &c);
    if (!m)
        return NULL;
    shore_desk_cancel_touch(d);
    lv_obj_t *obj = shore_countdown_object(m);
    lv_obj_set_hidden(obj, true);
    lv_obj_move_to_index(obj, lv_obj_get_index(d->glass));
    if (d->skin.active) {
        shore_palette_t colors = shore_skin_copy(&d->skin);
        shore_countdown_palette(m, &colors);
    }
    d->countdown = m;
    shore_countdown_bind(m, d, refresh_time);
    shore_desk_refresh(d);
    return m;
}
bool shore_desk_palette(shore_desk_t *d, const shore_palette_t *p)
{
    if (!d || !shore_skin_set(&d->skin, d->root, shore_get(d->coast).theme, p))
        return false;
    shore_ui_palette(d->coast, p);
    shore_light_palette(d->light, p);
    if (d->countdown)
        shore_countdown_palette(d->countdown, p);
    for (unsigned i = 0; i < 3; i++)
        if (d->sensors[i])
            shore_meter_palette(d->sensors[i], p);
    lv_obj_invalidate(d->glass);
    return true;
}
