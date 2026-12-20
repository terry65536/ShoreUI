// SPDX-License-Identifier: MIT
#include "desk_private.h"
#include <stdio.h>

// Work on three short, regular grids in place. No copied sample arrays.
// Keep the day in the calculation even when the display only shows HH:MM.
typedef struct {
    int64_t start;
    unsigned step, count, skip;
    const shore_meter_t *m;
} lane_t;
typedef struct {
    lane_t lanes[3];
    int64_t first, last;
    uint8_t installed;
} axis_t;
static int64_t stamp(const lane_t *l, unsigned i)
{
    return l->start + i * l->step;
}
static bool axis(const shore_desk_t *d, axis_t *a)
{
    if (!d || d->count < 2)
        return false;
    *a = (axis_t){.last = -1};
    for (int k = 0; k < 3; ++k) {
        lane_t *l = &a->lanes[k];
        l->m = d->sensors[k];
        if (!l->m)
            continue;
        a->installed |= 1u << k;
        l->count = shore_meter_times(l->m, &l->start, &l->step);
        if (l->count && stamp(l, l->count - 1) > a->last)
            a->last = stamp(l, l->count - 1);
    }
    if (a->last < 0)
        return false;
    a->first = a->last;
    for (int k = 0; k < 3; ++k) {
        lane_t *l = &a->lanes[k];
        while (l->skip < l->count && a->last - stamp(l, l->skip) >= 1440)
            ++l->skip;
        if (l->skip < l->count && stamp(l, l->skip) < a->first)
            a->first = stamp(l, l->skip);
    }
    return true;
}
// For a seek, look at the two candidates surrounding t on each grid.
// Strict steps visit the union of timestamps, including explicit holes.
static int64_t snap(const axis_t *a, int64_t t, int direction)
{
    if (t < a->first)
        return a->first;
    if (t > a->last)
        return a->last;
    int64_t best = t;
    int distance = 1441;
    for (int k = 0; k < 3; ++k) {
        const lane_t *l = &a->lanes[k];
        if (l->skip == l->count)
            continue;
        int64_t start = stamp(l, l->skip);
        int i = (int)l->skip + (int)(t - start) / (int)l->step;
        i = bound(i, (int)l->skip, (int)l->count - 1);
        for (int j = i - 1; j <= i + 1; ++j) {
            if (j < (int)l->skip || j >= (int)l->count)
                continue;
            int64_t candidate = stamp(l, j);
            int delta = (int)(candidate - t);
            if (direction && delta * direction <= 0)
                continue;
            int diff = delta < 0 ? -delta : delta;
            if (diff < distance || (diff == distance && candidate < best)) {
                best = candidate;
                distance = diff;
            }
        }
    }
    return best;
}
static int64_t selected(const shore_desk_t *d, const axis_t *a)
{
    return d->pinned ? snap(a, d->pin, 0) : a->last;
}
static void read_at(const shore_desk_t *d, const axis_t *a, shore_comparison_t *out)
{
    *out = (shore_comparison_t){.time = selected(d, a),
                                .first = a->first,
                                .last = a->last,
                                .installed = a->installed,
                                .following = !d->pinned};
    for (int k = 0; k < 3; ++k) {
        const lane_t *l = &a->lanes[k];
        out->value[k] = SHORE_METER_MISSING;
        if (l->skip == l->count || out->time < stamp(l, l->skip))
            continue;
        unsigned dt = (unsigned)(out->time - stamp(l, l->skip));
        unsigned i = l->skip + dt / l->step;
        if (i < l->count && dt % l->step == 0) {
            out->scheduled |= 1u << k;
            out->value[k] = (int16_t)shore_meter_sample(l->m, i);
        }
    }
}
bool shore_desk_compare_read(const shore_desk_t *d, shore_comparison_t *out)
{
    axis_t a;
    if (!out || !axis(d, &a))
        return false;
    read_at(d, &a, out);
    return true;
}
static void save(shore_desk_t *d, int64_t t, bool pinned)
{
    if (d->pinned == pinned && (!pinned || t == d->pin))
        return;
    d->pin = t;
    d->pinned = pinned;
    if (d->page == SHORE_DESK_COMPARE)
        lv_obj_invalidate(d->glass);
}
bool shore_desk_compare_seek(shore_desk_t *d, int64_t minute)
{
    axis_t a;
    if (!axis(d, &a))
        return false;
    int64_t t = snap(&a, minute, 0);
    save(d, t, t != a.last);
    return true;
}
bool shore_desk_compare_step(shore_desk_t *d, int direction)
{
    axis_t a;
    if ((direction != -1 && direction != 1) || !axis(d, &a))
        return false;
    int64_t t = selected(d, &a);
    int64_t next = snap(&a, t, direction);
    if (next == t)
        return false;
    save(d, next, next != a.last);
    return true;
}
void shore_desk_compare_latest(shore_desk_t *d)
{
    if (d)
        save(d, 0, false);
}

// Shared geometry for hit testing and drawing. On a round face all lanes
// use the same chord, so equal times always land on the same pixel.
typedef struct {
    int w, h, pad, top, bottom, gap, left, right, cy, arrow, button;
    bool round;
} chart_t;
static chart_t chart(shore_desk_t *d)
{
    int w = lv_obj_get_width(d->root), h = lv_obj_get_height(d->root), side = smin(w, h);
    bool round = d->round;
    int pad = round ? w * 15 / 100 : side / 36;
    int top = round ? h * 21 / 100 : bound(h * 17 / 100, 25, smin(98, w / 3));
    int bottom = h * (round ? 83 : 93) / 100;
    int gutter = bound((w - 2 * pad) * 30 / 100, 47, 238);
    int gap = bound(side / 48, 2, 16);
    int button = bound(top * (round ? 55 : 76) / 100, 15, smin(64, w / 5));
    return (chart_t){w,
                     h,
                     pad,
                     top,
                     bottom,
                     gap,
                     pad + gutter,
                     w - pad - smax(6, 2 * gap) - 1,
                     round ? h * 13 / 100 : top / 2,
                     round ? w * 22 / 100 : w / 2 - pad - button / 2,
                     button,
                     round};
}
int shore_compare_hit(shore_desk_t *d, int x, int y)
{
    chart_t c = chart(d);
    if (c.w < 128 || c.h < 128 || x < 0 || x >= c.w || y < 0)
        return -1;
    if (y < c.top) {
        int half = c.button / 2 + smax(4, c.gap);
        if (x <= c.w / 2 - c.arrow + half)
            return CMP_PREV;
        if (x >= c.w / 2 + c.arrow - half)
            return CMP_NEXT;
        return CMP_LATEST;
    }
    return y <= c.bottom && x >= c.left - 2 * c.gap ? CMP_DRAG : -1;
}
void shore_compare_drag(shore_desk_t *d, int x)
{
    chart_t c = chart(d);
    axis_t a;
    int w = c.right - c.left;
    if (w <= 0 || !axis(d, &a))
        return;
    int pos = bound(x - c.left, 0, w);
    int64_t t = a.first + ((a.last - a.first) * pos + w / 2) / w;
    int64_t t1 = snap(&a, t, 0);
    save(d, t1, t1 != a.last);
}
static void clock_string(char *s, int64_t t)
{
    unsigned m = (unsigned)((uint64_t)t % 1440u);
    snprintf(s, 8, "%02u:%02u", m / 60 % 24, m % 60);
}
static void controls(shore_desk_t *d, paint_t p, chart_t c, const shore_comparison_t *r,
                     const shore_colors_t *pal, bool data)
{
    int cx = c.w / 2, y = c.cy, b = c.button;
    int f = bound(smin(b * 3 / 4, c.w / 7), 12, 48);
    int available = 2 * c.arrow - b - 2 * c.gap;
    char time[8];
    clock_string(time, r->time);
    while (f > 12 && shore_twidth(f, time) + 2 * c.gap > available)
        --f;
    uint32_t ink = r->following ? pal->line : pal->marker;
    int bw = smin(available, shore_twidth(f, time) + smax(9, b * 4 / 5));
    shore_box(p, cx - bw / 2, y - b / 2, bw, b, b / 2, ink, d->press == CMP_LATEST ? 66 : 24);
    if (data)
        shore_label(p, cx, y, f, 0, ink, time);
    else
        shore_box(p, cx - b / 2, y - 1, b, 2, 1, pal->secondary, 180);
    for (int sign = -1; sign <= 1; sign += 2) {
        int x = cx + sign * c.arrow;
        bool disabled = !data || r->time == (sign < 0 ? r->first : r->last);
        int len = bound(b / 6, 3, 11), pen = bound(b / 13, 2, 5);
        bool pressed = d->press == (sign < 0 ? CMP_PREV : CMP_NEXT);
        shore_box(p, x - b / 2, y - b / 2, b, b, b / 3, pal->secondary,
                  disabled  ? 14
                  : pressed ? 80
                            : 32);
        for (int dy = -1; dy <= 1; dy += 2)
            shore_stroke(p, x - sign * len / 2, y + dy * len, x + sign * len / 2, y, pen, pal->text,
                         disabled ? 75 : 255);
        if (!c.round && data) {
            int font = bound(f / 2, 12, 26);
            int tx = x - sign * (b / 2 + 2 * c.gap);
            clock_string(time, sign < 0 ? r->first : r->last);
            if (c.arrow > bw / 2 + b / 2 + 4 * c.gap + shore_twidth(font, time))
                shore_label(p, tx, y, font, sign, pal->secondary, time);
        }
    }
}
static int x_at(chart_t c, const shore_comparison_t *r, int64_t t)
{
    int span = (int)(r->last - r->first);
    int w = c.right - c.left;
    return c.left + (span ? ((int)(t - r->first) * w + span / 2) / span : w / 2);
}
static void trace(paint_t p, chart_t c, const lane_t *l, const shore_comparison_t *r, int top,
                  int bottom, uint32_t ink, uint32_t warn, const shore_colors_t *pal)
{
    int lo = 10000, hi = -10000;
    for (unsigned i = l->skip; i < l->count; ++i) {
        int v = shore_meter_sample(l->m, i);
        if (v == SHORE_METER_MISSING)
            continue;
        lo = smin(lo, v);
        hi = smax(hi, v);
    }
    int height = bottom - top, w = c.right - c.left;
    int pen = bound(smin((w + 45) / 120, height / 10), height > 23 ? 2 : 1, 5);
    int radius = bound(smin(height / 8, w / 30), 2, 9);
    int cx = x_at(c, r, r->time), cy = -1;
    for (int j = 0; j <= 4; j++) {
        int x = c.left + w * j / 4;
        shore_box(p, x, top, 1, height + 1, 0, pal->secondary, 34);
    }
    shore_box(p, c.left, bottom, w + 1, 1, 0, pal->secondary, 50);
    bool connected = false;
    int px = 0, py = 0;
    for (unsigned i = l->skip; i < l->count; ++i) {
        int64_t t = stamp(l, i);
        int x = x_at(c, r, t), v = shore_meter_sample(l->m, i);
        if (v == SHORE_METER_MISSING) {
            connected = false;
            shore_box(p, x - pen, bottom - pen, pen * 2 + 1, pen + 1, 1, warn, 230);
            if (t == r->time)
                cy = -2;
            continue;
        }
        int y = hi == lo ? top + height / 2 : bottom - (v - lo) * height / (hi - lo);
        if (t == r->time)
            cy = y;
        if (connected) {
            if (x - px > 1 && height > 10) {
                int pitch = smax(3, w / 60);
                for (int u = px; u < x; u += pitch) {
                    int ym = py + (y - py) * (u - px) / (x - px);
                    shore_box(p, u, ym, smin(x - u, pitch - 1), bottom - ym, 0, ink,
                              u < cx ? 45 : 20);
                }
            }
            shore_stroke(p, px, py, x, y, pen, ink, x <= cx ? 255 : 177);
        }
        if (!connected || i + 1 == l->count ||
            shore_meter_sample(l->m, i + 1) == SHORE_METER_MISSING)
            shore_disc(p, x, y, pen, ink, 255);
        connected = true;
        px = x;
        py = y;
    }
    if (r->scheduled) {
        uint32_t guide = cy == -2 ? warn : r->following ? pal->text : pal->marker;
        shore_box(p, cx, top - radius, 1, height + 2 * radius + 1, 0, guide, 192);
        if (cy != -1) {
            int y = cy == -2 ? (top + bottom) / 2 : cy;
            shore_disc(p, cx, y, radius + 1, pal->panel, 255);
            shore_disc(p, cx, y, radius, guide, 255);
            shore_disc(p, cx, y, smax(1, radius - 2), cy == -2 ? pal->panel : ink, 255);
            if (cy == -2)
                shore_stroke(p, cx - radius, y + radius, cx + radius, y - radius, 1, warn, 255);
        }
    }
}

LV_FONT_DECLARE(shore_u12);
LV_FONT_DECLARE(shore_u16);
LV_FONT_DECLARE(shore_u22);
LV_FONT_DECLARE(shore_u26);
void shore_compare_draw(shore_desk_t *d, paint_t p)
{
    static const char *name[] = {"温度", "湿度", "电压"};
    static const uint32_t dark[] = {0x57e6ca, 0x89c2ff, 0xffbf79};
    static const uint32_t pale[] = {0x006458, 0x2356a8, 0x923900};
    shore_theme_t theme = shore_get(d->coast).theme;
    const shore_colors_t *pal = shore_skin_colors(&d->skin, theme);
    chart_t c = chart(d);
    axis_t a;
    shore_comparison_t r = {.following = true};
    bool data = axis(d, &a);
    if (data)
        read_at(d, &a, &r);
    controls(d, p, c, &r, pal, data);
    uint32_t warn = theme == SHORE_SAND ? 0xa52f38 : 0xff9c92;
    if (d->skin.active)
        warn = pal->marker;
    int dy = (c.bottom - c.top + c.gap) / (int)d->count;
    int h = dy - c.gap, left = c.left - c.pad, cx = c.pad + left / 2;
    int row = 0;
    for (int k = 0; k < 3; k++) {
        if (!d->sensors[k])
            continue;
        uint32_t ink = theme == SHORE_SAND ? pale[k] : dark[k];
        if (d->skin.active)
            ink = k == 0 ? pal->line : k == 1 ? pal->secondary : pal->marker;
        int y = c.top + dy * row++;
        int inset = bound(h / 5, 5, 36);
        shore_box(p, c.pad, y, c.w - c.pad * 2, h, smin(h / 4, c.w / 16), ink,
                  theme == SHORE_OLED ? 19 : 25);
        bool title = h >= 39 && (left >= 51 || h >= 55);
        if (title) {
            int f = bound(smin(h / 5, left / 6), 12, 26);
            const lv_font_t *font = f <= 14   ? &shore_u12
                                    : f <= 18 ? &shore_u16
                                    : f <= 23 ? &shore_u22
                                              : &shore_u26;
            int r0 = f * 2 / 3, ty = y + h * 28 / 100;
            int text = shore_font_width(font, name[k]);
            if (text + 2 * r0 + 10 < left) {
                shore_meter_icon(p, cx - text / 2 - r0 / 2, ty, r0, ink, k);
                shore_font_label(p, cx + r0 + 2, ty, font, 0, ink, name[k]);
            } else
                shore_font_label(p, cx, ty, font, 0, ink, name[k]);
        }
        int size = smin(left * 31 / 100, h * (title ? 36 : 52) / 100);
        int cy = y + (title ? h * 68 / 100 : h / 2);
        if (r.scheduled & (1u << k)) {
            bool missing = r.value[k] == SHORE_METER_MISSING;
            shore_reading_digits(p, cx, cy, left - 5, size, r.value[k], k,
                                 missing ? warn
                                 : title ? pal->text
                                         : ink,
                                 ink);
        } else {
            int len = bound(left / 5, 8, 22);
            shore_box(p, cx - len / 2, cy - 1, len, smax(2, size / 10), 2, ink, 200);
        }
        trace(p, c, &a.lanes[k], &r, y + inset, y + h - 1 - inset, ink, warn, pal);
    }
}
