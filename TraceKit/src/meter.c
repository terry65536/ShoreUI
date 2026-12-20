// SPDX-License-Identifier: MIT
#include "internal.h"
#include "shore_targets.h"
#include "shore_meter.h"
#include "shore_feed.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

struct shore_meter {
    shore_skin_t skin;
    lv_obj_t *obj;
    shore_meter_config_t cfg;
    int64_t day;
    int16_t history[SHORE_METER_CAPACITY];
    uint8_t head, count, index;
    int start_x, start_y;
    bool dragging, tapping, stationary, detail;
    uint8_t button;
    shore_meter_window_t frozen;
};

static bool allowed(const shore_meter_t *m, int v)
{
    return v >= (m->cfg.quantity == SHORE_TEMPERATURE ? -9999 : 0) &&
           v <= (m->cfg.quantity == SHORE_HUMIDITY ? 1000 : 9999);
}
static int sample(const shore_meter_t *m, unsigned i)
{
    return m->history[(m->head + i) % SHORE_METER_CAPACITY];
}
int shore_meter_sample(const shore_meter_t *m, unsigned i)
{
    return m && i < m->count ? sample(m, i) : SHORE_METER_MISSING;
}
static unsigned minute(const shore_meter_t *m, unsigned i)
{
    return (m->cfg.first_minute + i * m->cfg.interval) % 1440;
}
void shore_meter_set_day(shore_meter_t *m, uint32_t day)
{
    if (m)
        m->day = day;
}
unsigned shore_meter_times(const shore_meter_t *m, int64_t *first, unsigned *step)
{
    if (!m)
        return 0;
    *first = m->day * 1440 + m->cfg.first_minute;
    *step = m->cfg.interval;
    return m->count;
}
static void advance_start(shore_meter_t *m, uint32_t slots)
{
    int64_t t = m->cfg.first_minute + (int64_t)slots * m->cfg.interval;
    m->day += t / 1440;
    m->cfg.first_minute = (uint16_t)(t % 1440);
}
static bool load_values(shore_meter_t *m, unsigned first, const int16_t *values, unsigned count,
                        bool gaps)
{
    if (!m || !values || !count || count > SHORE_METER_CAPACITY || first >= 1440)
        return false;
    for (unsigned i = 0; i < count; ++i)
        if (!allowed(m, values[i]) && !(gaps && values[i] == SHORE_METER_MISSING))
            return false;
    memcpy(m->history, values, count * sizeof(*values));
    m->head = 0;
    m->cfg.first_minute = first;
    m->day = 0;
    m->count = count;
    m->index = count - 1;
    shore_meter_cancel_touch(m);
    lv_obj_invalidate(m->obj);
    return true;
}
bool shore_meter_load(shore_meter_t *m, unsigned first, const int16_t *values, unsigned count)
{
    return load_values(m, first, values, count, false);
}
bool shore_meter_load_slots(shore_meter_t *m, unsigned first, const int16_t *slots, unsigned count)
{
    return load_values(m, first, slots, count, true);
}
// Each public write invalidates at most once, even if multiple slots are added.
static void append_slot(shore_meter_t *m, int16_t value)
{
    bool follow = !m->count || (m->index == m->count - 1 && !(m->detail && m->dragging));
    if (m->count == SHORE_METER_CAPACITY) {
        advance_start(m, 1);
        m->head = (m->head + 1) % SHORE_METER_CAPACITY;
        if (m->dragging && m->frozen.first)
            --m->frozen.first;
        if (m->index)
            --m->index;
    } else
        ++m->count;
    m->history[(m->head + m->count - 1) % SHORE_METER_CAPACITY] = value;
    if (follow)
        m->index = m->count - 1;
}
// Only the history owner mutates the ring. Never compare wall-clock minutes
// to decide if a late reading belongs to this day or a previous one.
int shore_meter_ingest(shore_meter_t *m, uint32_t last, uint32_t slot, int32_t value)
{
    if (!m || !slot || (value != SHORE_METER_MISSING && !allowed(m, value)))
        return SHORE_FEED_INVALID;
    if (slot <= last) {
        uint32_t age = last - slot;
        if (age >= m->count)
            return SHORE_FEED_EXPIRED;
        unsigned i = (m->head + m->count - 1 - age) % SHORE_METER_CAPACITY;
        if (m->history[i] == value)
            return SHORE_FEED_DUPLICATE;
        if (m->history[i] != SHORE_METER_MISSING)
            return SHORE_FEED_CONFLICT;
        m->history[i] = (int16_t)value;
        lv_obj_invalidate(m->obj);
        return SHORE_FEED_FILLED;
    }
    uint32_t steps = slot - last;
    if (steps >= SHORE_METER_CAPACITY) {
        // The entire previous window has expired. Rebuild in bounded time,
        // even for a discontinuity of billions of slots.
        bool follow = !m->count || (m->index + 1 == m->count && !(m->detail && m->dragging));
        shore_meter_cancel_touch(m);
        advance_start(m, steps - SHORE_METER_CAPACITY + m->count);
        m->count = SHORE_METER_CAPACITY;
        m->head = 0;
        m->index = follow ? m->count - 1 : 0;
        for (unsigned i = 0; i < SHORE_METER_CAPACITY - 1; i++)
            m->history[i] = SHORE_METER_MISSING;
        m->history[SHORE_METER_CAPACITY - 1] = (int16_t)value;
    } else {
        for (unsigned i = 1; i < steps; ++i)
            append_slot(m, SHORE_METER_MISSING);
        append_slot(m, (int16_t)value);
    }
    lv_obj_invalidate(m->obj);
    return SHORE_FEED_APPENDED;
}
bool shore_meter_push(shore_meter_t *m, int value)
{
    if (!m || !allowed(m, value))
        return false;
    append_slot(m, (int16_t)value);
    lv_obj_invalidate(m->obj);
    return true;
}
bool shore_meter_push_gap(shore_meter_t *m)
{
    if (!m)
        return false;
    append_slot(m, SHORE_METER_MISSING);
    lv_obj_invalidate(m->obj);
    return true;
}
bool shore_meter_push_at(shore_meter_t *m, unsigned t, int value)
{
    if (!m || t >= 1440 || !allowed(m, value))
        return false;
    if (!m->count)
        m->cfg.first_minute = t;
    else {
        unsigned delta = (t + 1440 - minute(m, m->count - 1)) % 1440;
        unsigned steps = delta / m->cfg.interval;
        if (!steps || steps >= SHORE_METER_CAPACITY || delta >= 720 || delta % m->cfg.interval)
            return false;
        for (unsigned i = 1; i < steps; ++i)
            append_slot(m, SHORE_METER_MISSING);
    }
    append_slot(m, (int16_t)value);
    lv_obj_invalidate(m->obj);
    return true;
}
bool shore_meter_fill_at(shore_meter_t *m, unsigned t, int value)
{
    if (!m || t >= 1440 || !allowed(m, value))
        return false;
    // At most 95 * 15 minutes separate the oldest and newest slot.
    unsigned delta = (t + 1440 - m->cfg.first_minute) % 1440;
    unsigned i = delta / m->cfg.interval;
    if (i >= m->count || delta % m->cfg.interval || sample(m, i) != SHORE_METER_MISSING)
        return false;
    m->history[(m->head + i) % SHORE_METER_CAPACITY] = (int16_t)value;
    lv_obj_invalidate(m->obj);
    return true;
}
static void read_span(const shore_meter_t *m, shore_reading_t *out, unsigned first, unsigned count)
{
    int lo = SHORE_METER_MISSING, hi = lo, sum = 0, valid = 0;
    for (unsigned i = first; i < first + count; ++i) {
        int v = sample(m, i);
        if (v == SHORE_METER_MISSING)
            continue;
        lo = valid ? smin(lo, v) : v;
        hi = valid ? smax(hi, v) : v;
        sum += v;
        ++valid;
    }
    int half = valid / 2;
    *out = (shore_reading_t){.minute = minute(m, m->index),
                             .value = sample(m, m->index),
                             .minimum = lo,
                             .maximum = hi,
                             .mean = valid ? (sum + (sum < 0 ? -half : half)) / valid
                                           : SHORE_METER_MISSING,
                             .index = m->index - first,
                             .count = count,
                             .latest = m->index == m->count - 1,
                             .valid_count = valid};
}
bool shore_meter_read(const shore_meter_t *m, shore_reading_t *out)
{
    if (!m || !out || !m->count)
        return false;
    read_span(m, out, 0, m->count);
    return true;
}
bool shore_meter_select(shore_meter_t *m, unsigned i)
{
    if (!m || i >= m->count)
        return false;
    if (m->detail && m->dragging && (i < m->frozen.first || i >= m->frozen.first + m->frozen.count))
        shore_meter_cancel_touch(m);
    if (m->index != i) {
        m->index = i;
        lv_obj_invalidate(m->obj);
    }
    return true;
}
void shore_meter_latest(shore_meter_t *m)
{
    if (m && m->count)
        shore_meter_select(m, m->count - 1);
}
void shore_meter_cancel_touch(shore_meter_t *m)
{
    if (!m)
        return;
    if (m->dragging || m->button)
        lv_obj_invalidate(m->obj);
    m->dragging = m->tapping = m->stationary = false;
    m->button = 0;
}
void shore_meter_set_detail(shore_meter_t *m, bool detail)
{
    if (!m || m->detail == detail)
        return;
    shore_meter_cancel_touch(m);
    m->detail = detail;
    lv_obj_invalidate(m->obj);
}

typedef struct {
    int w, h, pad, title, left, right, top, bottom, stat, stat_center, stat_width;
    bool split, round, ticks, stats;
} layout_t;
static layout_t layout(const shore_meter_t *m)
{
    int w = lv_obj_get_width(m->obj), h = lv_obj_get_height(m->obj);
    bool round = m->cfg.shape == SHORE_ROUND;
    bool split = !round && w >= 256 && w * 10 >= h * 19;
    int pad = smax(9, w / 16), column = split ? w * 39 / 100 : 0;
    // Even the smallest 128 px dial needs 96 distinct sample positions.
    int edge = round ? smin(w * 14 / 100, smax(0, (w - SHORE_METER_CAPACITY) / 2)) : pad;
    bool stats = !round || w >= 220;
    bool ticks = !round && h >= 190 && w >= 195;
    layout_t l = {.w = w,
                  .h = h,
                  .pad = pad,
                  .round = round,
                  .split = split,
                  .title = bound(smin(w / 19, h / 13), 12, 26),
                  .left = column + edge,
                  .right = w - 1 - edge,
                  .top = split ? h * 15 / 100 : h * 47 / 100,
                  .bottom = round ? h * (stats ? 63 : 70) / 100 : h * (ticks ? 65 : 69) / 100,
                  .stat = bound(smin((w - column) / 23, h / 15), 12, 24),
                  .stat_center = round ? h * 72 / 100 : h * 87 / 100,
                  .stat_width = round ? w * 78 / 100 : w - column,
                  .ticks = ticks,
                  .stats = stats};
    if (m->detail) {
        l.top = h * (split ? 13 : 45) / 100;
        l.bottom = h * (split ? 53 : round ? 60 : 62) / 100;
        l.ticks = l.stats = false;
    }
    return l;
}
shore_meter_window_t shore_meter_window(const shore_meter_t *m)
{
    if (!m)
        return (shore_meter_window_t){0};
    if (!m->detail)
        return (shore_meter_window_t){0, m->count, false};
    if (m->dragging)
        return m->frozen;
    layout_t l = layout(m);
    // Odd counts keep the selection centered except at a history boundary.
    int visible = bound((l.right - l.left) / 64, 1, 6) * 2 + 1;
    visible = smin(m->count, visible);
    int first = bound(m->index - visible / 2, 0, m->count - visible);
    return (shore_meter_window_t){first, visible, true};
}
static void number(const shore_meter_t *m, char *str, int16_t value)
{
    if (value == SHORE_METER_MISSING) {
        strcpy(str, "--");
        return;
    }
    int v = abs((int)value);
    if (m->cfg.quantity == SHORE_VOLTAGE)
        snprintf(str, 12, "%d.%02d", v / 100, v % 100);
    else
        snprintf(str, 12, "%s%d.%d", value < 0 ? "-" : "", v / 10, v % 10);
}
static void clock_text(char *str, unsigned t)
{
    snprintf(str, 8, "%02u:%02u", t / 60 % 24, t % 60);
}
LV_FONT_DECLARE(shore_u12);
LV_FONT_DECLARE(shore_u14);
LV_FONT_DECLARE(shore_u16);
LV_FONT_DECLARE(shore_u18);
LV_FONT_DECLARE(shore_u22);
LV_FONT_DECLARE(shore_u26);
static const lv_font_t *labels(int size)
{
    return size <= 13   ? &shore_u12
           : size <= 15 ? &shore_u14
           : size <= 17 ? &shore_u16
           : size <= 20 ? &shore_u18
           : size <= 24 ? &shore_u22
                        : &shore_u26;
}
static const lv_font_t *detail_labels(int size)
{
    // Keep the original 14 px font metrics for the overview.
    const lv_font_t *f = labels(size);
    return f == &shore_u14 ? &shore_u16 : f;
}
static int num_width(int size, const char *s)
{
    int width = 0;
    while (*s == '-') {
        width += size / 2;
        ++s;
    }
    return width + (*s ? shore_twidth(size, s) : 0);
}
static void num_label(paint_t p, int x, int y, int size, uint32_t color, const char *s)
{
    while (*s == '-') {
        int stroke = smax(1, size / 12);
        shore_box(p, x + 1, y - stroke / 2, size / 2 - 2, stroke, 1, color, 255);
        x += size / 2;
        ++s;
    }
    if (*s)
        shore_label(p, x, y, size, -1, color, s);
}
static int fit(int size, int max_width, const char *str)
{
    size = bound(size, 12, 92);
    while (size > 12 && num_width(size, str) > max_width)
        --size;
    return size;
}
static uint32_t accent(const shore_meter_t *m)
{
    if (m->skin.active)
        return m->skin.colors.line;
    static const uint32_t light[] = {0x007a68, 0x225fbb, 0xa0440b};
    static const uint32_t dark[] = {0x51e6cb, 0x7ebaff, 0xffb966};
    return (m->cfg.theme == SHORE_SAND ? light : dark)[m->cfg.quantity];
}
void shore_meter_icon(paint_t p, int x, int y, int r, uint32_t ink, int kind)
{
    int d = smax(1, r / 6);
    shore_disc(p, x, y, r + 2, ink, 32);
    if (kind == SHORE_TEMPERATURE) {
        shore_stroke(p, x, y - r * 2 / 3, x, y + r / 3, d + 1, ink, 255);
        shore_disc(p, x, y + r / 3, smax(2, r / 3), ink, 255);
        shore_box(p, x + d + 1, y - r / 2, d + 1, d, 0, ink, 220);
        shore_box(p, x + d + 1, y - r / 2 + d * 2, d + 1, d, 0, ink, 220);
    } else if (kind == SHORE_HUMIDITY) {
        int a = smax(2, r * 2 / 5);
        for (int i = 0; i < r; i++) {
            int b = a * i / r;
            shore_box(p, x - b, y - r * 3 / 4 + i, 2 * b + 1, 1, 0, ink, 255);
        }
        shore_disc(p, x, y + r / 5, a, ink, 255);
        shore_disc(p, x + a / 3, y + r / 3, smax(1, a / 4), 0xffffff, 202);
    } else {
        shore_stroke(p, x + d, y - r * 2 / 3, x - r / 3, y, d + 1, ink, 255);
        shore_stroke(p, x - r / 3, y, x + r / 3, y, d + 1, ink, 255);
        shore_stroke(p, x + r / 3, y, x - d, y + r * 2 / 3, d + 1, ink, 255);
    }
}
static uint32_t gap_ink(const shore_meter_t *m)
{
    if (m->skin.active)
        return m->skin.colors.marker;
    return m->cfg.theme == SHORE_SAND ? 0xa44132 : 0xff967e;
}
static void heading(const shore_meter_t *m, paint_t p, layout_t l, const shore_reading_t *v)
{
    static const char *titles[] = {"温度", "湿度", "电压"};
    static const char *units[] = {"°C", "%", "V"};
    const shore_colors_t *c = shore_skin_colors(&m->skin, m->cfg.theme);
    uint32_t color = accent(m), mark = v->latest ? color : c->marker;
    int f = l.title, r = smax(6, f * 2 / 3), col = l.split ? p.w * 39 / 100 : p.w;
    int cy = l.round ? p.h * 14 / 100 : l.split ? p.h * 18 / 100 : smax(f + 2, p.h / 10);
    const char *name = titles[m->cfg.quantity], *unit = units[m->cfg.quantity];
    bool missing = v->value == SHORE_METER_MISSING;
    if (missing) {
        mark = gap_ink(m);
        unit = "缺测";
    }
    int title_w = shore_font_width(labels(f), name) + 2 * r + f / 2 + 3;
    int x = (l.round || l.split) ? (col - title_w) / 2 : l.pad;
    bool compact = m->detail && l.round && v->count;
    if (!compact) {
        shore_meter_icon(p, x + r, cy, r, color, m->cfg.quantity);
        shore_font_label(p, x + 2 * r + f / 2 + 3, cy, labels(f), -1, c->text, name);
    }
    if (v->count) {
        char clock[8];
        clock_text(clock, v->minute);
        int t = bound(f - 1, 12, 24), cw = shore_twidth(t, clock);
        int room = l.round ? p.w * 61 / 100 : l.split ? col - 6 : p.w - l.pad - x - title_w - 4;
        const char *tag = m->detail ? "精读" : v->latest ? "最新" : "回看";
        const lv_font_t *tag_font = m->detail ? detail_labels(t) : labels(t);
        int tagw = shore_font_width(tag_font, tag) + t / 2;
        if (tagw + cw + 2 * t > room)
            tagw = 0;
        int w = tagw + cw + 2 * t, h = t * 17 / 10;
        int left = (l.split || l.round) ? (col - w) / 2 : p.w - l.pad - w;
        int y = compact ? cy : l.round ? p.h * 86 / 100 : l.split ? p.h * 82 / 100 : cy;
        shore_box(p, left, y - h / 2, w, h, h, mark, 31);
        if (compact)
            shore_meter_icon(p, left + t * 2 / 3, y, smax(5, t / 2), color, m->cfg.quantity);
        else
            shore_disc(p, left + t * 2 / 3, y, smax(2, t / 5), mark, 255);
        if (tagw)
            shore_font_label(p, left + t * 6 / 5, y, tag_font, -1, mark, tag);
        shore_label(p, left + t * 6 / 5 + tagw, y, t, -1, mark, clock);
    }
    char value[12] = "--";
    if (v->count)
        number(m, value, v->value);
    int u = bound(smax(f + 2, p.h / 13), 12, 26), uw = shore_font_width(labels(u), unit);
    int size = fit(smin(p.h * (l.split ? 30 : 22) / 100, col / 3),
                   col * (l.round ? 80 : 90) / 100 - uw - u / 3, value);
    int main_y = l.split ? p.h / 2 : l.round ? p.h * 32 / 100 : p.h * 29 / 100;
    int nx = (col - num_width(size, value) - uw - u / 3) / 2;
    num_label(p, nx, main_y, size, missing ? mark : c->text, value);
    shore_font_label(p, col - nx, main_y + (missing ? 0 : smax(0, (size - u) * 3 / 10)), labels(u),
                     1, missing ? mark : color, unit);
}
static void stats(const shore_meter_t *m, paint_t p, layout_t l, const shore_reading_t *v)
{
    if (!l.stats || !v->count)
        return;
    const shore_colors_t *c = shore_skin_colors(&m->skin, m->cfg.theme);
    const int values[] = {v->minimum, v->mean, v->maximum};
    const char *titles[] = {"最低", "平均", "最高"};
    int base = l.round ? (p.w - l.stat_width) / 2 : p.w - l.stat_width;
    int f = l.stat, y = l.stat_center, span = l.stat_width / 3;
    char values_text[3][12];
    int size = smin(f * 3 / 2, p.h / 10);
    for (int i = 0; i < 3; i++) {
        number(m, values_text[i], values[i]);
        size = fit(size, span - 5, values_text[i]);
    }
    for (int i = 0; i < 3; i++) {
        int x = base + span * i + span / 2;
        shore_font_label(p, x, y - size / 2 - 1, labels(f), 0, c->secondary, titles[i]);
        num_label(p, x - num_width(size, values_text[i]) / 2, y + f / 2 + 1, size, c->text,
                  values_text[i]);
        if (i)
            shore_box(p, base + span * i, y - f * 3 / 4, 1, f * 3 / 2, 0, c->secondary, 62);
    }
}
static int ordinate(layout_t l, const shore_reading_t *v, int n)
{
    int range = v->maximum - v->minimum;
    return range ? l.bottom - (l.bottom - l.top) * (n - v->minimum) / range
                 : (l.top + l.bottom) / 2;
}
/* Merge adjacent empty slots into one hatched interval. The edges lie
 * halfway between neighbouring timestamps. Never draw a synthetic point. */
static void draw_gaps(const shore_meter_t *m, paint_t p, layout_t l, unsigned base, int count)
{
    int n = count - 1, w = l.right - l.left, h = l.bottom - l.top;
    uint32_t ink = gap_ink(m);
    for (int i = 0; i <= n; i++) {
        if (sample(m, base + i) != SHORE_METER_MISSING)
            continue;
        int first = i;
        while (i < n && sample(m, base + i + 1) == SHORE_METER_MISSING)
            i++;
        int left = first ? l.left + ((2 * first - 1) * w + n) / (2 * n) : l.left;
        int right = i < n ? l.left + ((2 * i + 1) * w + n) / (2 * n) : l.right;
        bool selected = m->index >= base + first && m->index <= base + i;
        shore_box(p, left, l.top, right - left + 1, h + 1, 0, ink, selected ? 40 : 19);
        int pitch = bound(h / 4, 5, 14);
        for (int x = left - h; x <= right; x += pitch) {
            int a = smax(left, x), b = smin(right, x + h);
            if (a < b)
                shore_stroke(p, a, l.bottom - (a - x), b, l.bottom - (b - x), 1, ink,
                             selected ? 84 : 56);
        }
        shore_box(p, left, l.top, 1, h + 1, 0, ink, 110);
        shore_box(p, right, l.top, 1, h + 1, 0, ink, 110);
    }
}
static void graph(const shore_meter_t *m, paint_t p, layout_t l, const shore_reading_t *v,
                  unsigned base)
{
    const shore_colors_t *c = shore_skin_colors(&m->skin, m->cfg.theme);
    uint32_t color = accent(m), cursor = v->latest ? color : c->marker;
    int w = l.right - l.left, h = l.bottom - l.top;
    if (w < 10 || h < 4)
        return;
    for (int i = 0; i < 3; ++i)
        shore_box(p, l.left, l.top + h * i / 2, w + 1, 1, 0, c->secondary, i == 1 ? 44 : 30);
    for (int i = 0; i < 5; ++i) {
        int x = l.left + i * w / 4;
        shore_box(p, x, l.top, 1, h, 0, c->secondary, 30);
    }
    if (!v->count)
        return;
    int n = v->count - 1, thick = bound(w / 160 + 1, 2, 5);
    int cx = n ? l.left + (w * v->index + n / 2) / n : l.left + w / 2;
    bool missing = v->value == SHORE_METER_MISSING;
    bool holes = v->valid_count != v->count;
    int cy = missing ? (l.top + l.bottom) / 2 : ordinate(l, v, v->value);
    if (holes)
        draw_gaps(m, p, l, base, v->count);
    // The bars follow linear interpolation, but the polyline and the cursor
    // land on actual samples, including local extrema on a narrow display.
    int steps = smin(w / 3, 96);
    if (n)
        for (int i = 0; i < steps; ++i) {
            int k = i * n, j = k / steps, z = k % steps;
            if (holes) {
                // On narrow displays a bar may cover more than one sample.
                int last = ((i + 1) * n + steps - 1) / steps;
                bool absent = false;
                for (int s = j; s <= last; ++s)
                    if (sample(m, base + s) == SHORE_METER_MISSING) {
                        absent = true;
                        break;
                    }
                if (absent)
                    continue;
            }
            int val = (sample(m, base + j) * (steps - z) + sample(m, base + j + 1) * z) / steps;
            int y = ordinate(l, v, val), x = l.left + w * i / steps;
            int width = smax(1, l.left + w * (i + 1) / steps - x - 1);
            shore_box(p, x, y, width, l.bottom - y + 1, 0, color, x <= cx ? 54 : 22);
        }
    for (int i = 1; i <= n; ++i) {
        if (holes && (sample(m, base + i - 1) == SHORE_METER_MISSING ||
                      sample(m, base + i) == SHORE_METER_MISSING))
            continue;
        int a = l.left + (w * (i - 1) + n / 2) / n, b = l.left + (w * i + n / 2) / n;
        shore_stroke(p, a, ordinate(l, v, sample(m, base + i - 1)), b,
                     ordinate(l, v, sample(m, base + i)), thick, color, i <= v->index ? 255 : 120);
    }
    int r = bound(w / 55, 3, 9);
    if ((holes || m->detail) && n) {
        for (int i = 0; i <= n; i++) {
            if (sample(m, base + i) == SHORE_METER_MISSING)
                continue;
            if (m->detail || (i > 0 && sample(m, base + i - 1) == SHORE_METER_MISSING) ||
                (i < n && sample(m, base + i + 1) == SHORE_METER_MISSING))
                shore_disc(p, l.left + (w * i + n / 2) / n, ordinate(l, v, sample(m, base + i)),
                           m->detail ? smax(2, thick) : thick, color, 255);
        }
    }
    if (missing)
        cursor = gap_ink(m);
    shore_box(p, cx, l.top - r, 1, h + 2 * r, 0, cursor, 150);
    if (missing) {
        int a = smax(5, r + 2);
        shore_disc(p, cx, cy, a + 2, c->panel, 255);
        shore_disc(p, cx, cy, a, cursor, 255);
        shore_disc(p, cx, cy, a - 2, c->panel, 255);
        shore_stroke(p, cx - a * 2 / 3, cy + a * 2 / 3, cx + a * 2 / 3, cy - a * 2 / 3, 2, cursor,
                     255);
    } else {
        shore_disc(p, cx, cy, r + (m->dragging ? 7 : 4), cursor, 60);
        shore_disc(p, cx, cy, r + 1, c->panel, 255);
        shore_disc(p, cx, cy, r, cursor, 255);
        shore_disc(p, cx, cy, smax(1, r / 2), PAPER, 255);
    }
    if (l.ticks && n) {
        int f = bound(l.stat - 1, 12, 22);
        char t[8];
        for (int i = 0; i <= 2; i++) {
            if (i == 1 && (w < 160 || n < 3))
                continue;
            clock_text(t, (m->cfg.first_minute + (i * n * m->cfg.interval + 1) / 2) % 1440);
            shore_label(p, l.left + i * w / 2, l.bottom + p.h * 7 / 100, f, i - 1, c->secondary, t);
        }
    }
}
enum { BACK_ONE = 1, OVERVIEW, FORWARD_ONE };
typedef struct {
    int left, width, y, height, rail;
} nav_t;
static nav_t navigation(layout_t l)
{
    int inset = l.round ? l.w * 15 / 100 : l.left;
    int right = l.round ? l.w - inset : l.right + 1;
    return (nav_t){inset, (right - inset) / 3, l.h * (l.round ? 79 : 85) / 100,
                   bound(l.h * (l.round ? 19 : 21) / 100, 22, 76),
                   l.h *
                       (l.split   ? 64
                        : l.round ? 67
                                  : 70) /
                       100};
}
static int button_at(layout_t l, int x, int y)
{
    nav_t n = navigation(l);
    int k = bound((x - n.left) / smax(1, n.width), 0, 2);
    int extra = bound(l.h / 18, 5, 16);
    if (y < smax(n.rail + 1, n.y - n.height / 2 - extra) || y > n.y + n.height / 2 + extra ||
        x < n.left - extra || x >= n.left + 3 * n.width + extra)
        return 0;
    return BACK_ONE + k;
}
static void detail_controls(const shore_meter_t *m, paint_t p, layout_t l,
                            shore_meter_window_t view)
{
    nav_t n = navigation(l);
    const shore_colors_t *c = shore_skin_colors(&m->skin, m->cfg.theme);
    uint32_t color = accent(m);
    int span = l.right - l.left + 1, thickness = bound(l.h / 60, 2, 7);
    // Overview rail has one position per slot, including gaps outside the plot.
    shore_box(p, l.left, n.rail - thickness / 2, span, thickness, thickness, c->secondary, 60);
    if (view.count) {
        for (int i = 0; i < m->count; i++) {
            if (sample(m, i) == SHORE_METER_MISSING) {
                int x = l.left + span * i / m->count;
                shore_box(p, x, n.rail - thickness / 2,
                          smax(1, l.left + span * (i + 1) / m->count - x), thickness, 0, gap_ink(m),
                          235);
            }
        }
        int first = l.left + span * view.first / m->count;
        int end = l.left + span * (view.first + view.count) / m->count;
        shore_box(p, first, n.rail - thickness / 2 - 1, smax(1, end - first), thickness + 2,
                  thickness, color, 255);
        int cursor = l.left + span * (2 * m->index + 1) / (2 * m->count);
        shore_disc(p, cursor, n.rail, thickness + 1, c->panel, 255);
        shore_disc(p, cursor, n.rail, thickness,
                   sample(m, m->index) == SHORE_METER_MISSING ? gap_ink(m) : color, 255);
    }
    int f = bound(smin(n.height * 4 / 10, n.width / 4), 12, 26);
    int pad = bound(n.width / 24, 2, 9);
    for (int k = BACK_ONE; k <= FORWARD_ONE; k++) {
        int cx = n.left + (k - 1) * n.width + n.width / 2;
        int w = n.width - pad * 2;
        bool disabled = k == BACK_ONE      ? !m->index
                        : k == FORWARD_ONE ? m->index + 1 >= m->count
                                           : false;
        bool center = k == OVERVIEW;
        bool pressed = !disabled && m->button == k;
        uint32_t ink = center ? color : c->text;
        shore_box(p, cx - w / 2, n.y - n.height / 2, w, n.height, n.height / 3,
                  center ? color : c->secondary,
                  disabled  ? 12
                  : pressed ? 80
                  : center  ? 42
                            : 27);
        if (center) {
            shore_font_label(p, cx, n.y, detail_labels(f), 0, color, "总览");
        } else {
            int dir = k == BACK_ONE ? -1 : 1;
            int r = bound(smin(n.height / 6, n.width / 7), 4, 11);
            int x = cx;
            if (!disabled) {
                char t[8];
                clock_text(t, minute(m, m->index + dir));
                int tf = f;
                while (tf > 12 && shore_twidth(tf, t) + 4 * r > w)
                    tf -= 2;
                int tw = shore_twidth(tf, t);
                if (tw + 4 * r <= w) {
                    x += dir * (tw + r) / 2;
                    shore_label(p, cx - dir * r, n.y, tf, 0, ink, t);
                }
            }
            int d = smax(2, r / 3), a = disabled ? 55 : 255;
            shore_stroke(p, x - dir * r / 2, n.y - r, x + dir * r / 2, n.y, d, ink, a);
            shore_stroke(p, x + dir * r / 2, n.y, x - dir * r / 2, n.y + r, d, ink, a);
        }
    }
}
static bool inside_plot_widget(layout_t l, int x, int y)
{
    int dx = 2 * x - l.w, dy = 2 * y - l.h;
    return x >= 0 && x < l.w && y >= 0 && y < l.h &&
           (!l.round || dx * dx + dy * dy <= l.w * l.w);
}
enum { DRAG_GRAPH = FORWARD_ONE + 1, TAP_LATEST };
static int press_part(const shore_meter_t *m, layout_t l, int x, int y)
{
    int button = m->detail ? button_at(l, x, y) : 0;
    if (button || !m->count)
        return button;
    int slop = bound(l.h / 16, 6, 22);
    if (y >= l.top - slop && y <= l.bottom + slop && (!l.split || x >= l.left - slop))
        return DRAG_GRAPH;
    return !m->detail || y < l.top || (l.split && x < l.left) ? TAP_LATEST : 0;
}
size_t shore_meter_target_row(const shore_meter_t *m, int y, uint8_t *row, size_t capacity)
{
    if (!m || !row)
        return 0;
    layout_t l = layout(m);
    if (l.right <= l.left || y < 0 || y >= l.h || capacity < (size_t)l.w)
        return 0;
    static const uint8_t ids[] = {SHORE_TARGET_NONE, SHORE_TARGET_PREVIOUS, SHORE_TARGET_OVERVIEW,
                                  SHORE_TARGET_NEXT, SHORE_TARGET_GRAPH, SHORE_TARGET_LATEST};
    for (int x = 0; x < l.w; ++x)
        row[x] = inside_plot_widget(l, x, y) ? ids[press_part(m, l, x, y)] : SHORE_TARGET_NONE;
    return (size_t)l.w;
}
static void input(shore_meter_t *m, lv_event_t *e)
{
    lv_indev_t *d = lv_event_get_indev(e);
    if (!d || lv_indev_get_type(d) != LV_INDEV_TYPE_POINTER || (!m->count && !m->detail))
        return;
    lv_point_t pt;
    lv_indev_get_point(d, &pt);
    lv_area_t a;
    lv_obj_get_coords(m->obj, &a);
    int x = pt.x - a.x1, y = pt.y - a.y1;
    layout_t l = layout(m);
    if (l.right <= l.left)
        return;
    bool inside = inside_plot_widget(l, x, y);
    lv_event_code_t code = lv_event_get_code(e);
    if (code == LV_EVENT_PRESSED) {
        if (!inside)
            return;
        m->start_x = x;
        m->start_y = y;
        int part = press_part(m, l, x, y);
        m->button = part <= FORWARD_ONE ? part : 0;
        m->frozen = shore_meter_window(m);
        m->dragging = part == DRAG_GRAPH;
        m->stationary = m->dragging;
        m->tapping = part == TAP_LATEST;
        if (m->dragging || m->button)
            lv_obj_invalidate(m->obj);
    }
    if (!inside || abs(x - m->start_x) > 8 || abs(y - m->start_y) > 8)
        m->stationary = false;
    if (!inside || abs(x - m->start_x) > 12 || abs(y - m->start_y) > 12) {
        m->tapping = false;
        if (m->button) {
            m->button = 0;
            lv_obj_invalidate(m->obj);
        }
    }
    if (code == LV_EVENT_LONG_PRESSED) {
        // Swallow this contact until release. Do not remap the held finger
        // onto a new graph, or activate a newly exposed navigation button.
        if (m->stationary)
            shore_meter_set_detail(m, !m->detail);
        return;
    }
    unsigned next = m->index;
    if (m->dragging) {
        int span = l.right - l.left;
        shore_meter_window_t view = shore_meter_window(m);
        next = view.first + (bound(x - l.left, 0, span) * (view.count - 1) + span / 2) / span;
    } else if (code == LV_EVENT_RELEASED && m->tapping)
        next = m->count - 1;
    else if (code == LV_EVENT_RELEASED && m->button && m->button == button_at(l, x, y)) {
        if (m->button == BACK_ONE && next)
            next--;
        else if (m->button == FORWARD_ONE && next + 1 < m->count)
            next++;
        else if (m->button == OVERVIEW)
            shore_meter_set_detail(m, false);
    }
    if (code == LV_EVENT_RELEASED)
        shore_meter_cancel_touch(m);
    if (next != m->index) {
        shore_meter_select(m, next);
        lv_obj_send_event(m->obj, LV_EVENT_VALUE_CHANGED, NULL);
    }
}
static void event(lv_event_t *e)
{
    shore_meter_t *m = lv_event_get_user_data(e);
    switch (lv_event_get_code(e)) {
    case LV_EVENT_DELETE:
        free(m);
        break;
    case LV_EVENT_SIZE_CHANGED:
    case LV_EVENT_PRESS_LOST:
        shore_meter_cancel_touch(m);
        break;
    case LV_EVENT_PRESSED:
    case LV_EVENT_PRESSING:
    case LV_EVENT_LONG_PRESSED:
    case LV_EVENT_RELEASED:
        input(m, e);
        break;
    case LV_EVENT_DRAW_MAIN: {
        paint_t p = shore_paint(e);
        if (p.w < 96 || p.h < 96)
            return;
        layout_t l = layout(m);
        shore_reading_t v = {0};
        shore_meter_window_t view = shore_meter_window(m);
        if (view.count)
            read_span(m, &v, view.first, view.count);
        heading(m, p, l, &v);
        graph(m, p, l, &v, view.first);
        if (view.detail)
            detail_controls(m, p, l, view);
        else
            stats(m, p, l, &v);
        break;
    }
    default:
        break;
    }
}
void shore_meter_theme(shore_meter_t *m, shore_theme_t theme)
{
    if (!m || (unsigned)theme > SHORE_OLED)
        return;
    m->cfg.theme = theme;
    lv_obj_set_style_bg_color(m->obj, lv_color_hex(shore_skin_colors(&m->skin, theme)->panel), 0);
    lv_obj_invalidate(m->obj);
}
lv_obj_t *shore_meter_object(shore_meter_t *m)
{
    return m ? m->obj : NULL;
}
shore_meter_t *shore_meter_create(lv_obj_t *parent, const shore_meter_config_t *config)
{
    shore_meter_config_t cfg = SHORE_METER_DEFAULT;
    if (config)
        cfg = *config;
    if (!parent || (unsigned)cfg.quantity > SHORE_VOLTAGE || (unsigned)cfg.shape > SHORE_ROUND ||
        (unsigned)cfg.theme > SHORE_OLED || !cfg.interval || cfg.interval > 15 ||
        cfg.first_minute >= 1440)
        return NULL;
    shore_meter_t *m = calloc(1, sizeof *m);
    if (!m)
        return NULL;
    m->obj = shore_base(parent);
    if (!m->obj) {
        free(m);
        return NULL;
    }
    m->cfg = cfg;
    lv_obj_add_event_cb(m->obj, event, LV_EVENT_ALL, m);
    lv_obj_set_style_bg_opa(m->obj, LV_OPA_COVER, 0);
    shore_meter_theme(m, cfg.theme);
    return m;
}

bool shore_meter_palette(shore_meter_t *m, const shore_palette_t *p)
{
    if (!m || !shore_skin_set(&m->skin, m->obj, m->cfg.theme, p))
        return false;
    return true;
}
