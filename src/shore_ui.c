// SPDX-License-Identifier: MIT
#include "internal.h"
#include <stdlib.h>
#include <stdio.h>

typedef struct {
    int w, h, sw, sh, px, py, pw, ph, margin, font, top, play, stats;
    bool round, split, compact;
} layout_t;
struct shore_ui {
    lv_obj_t *root;
    shore_scene_t *scene;
    shore_timeline_t *chart;
    lv_timer_t *timer;
    shore_config_t cfg;
    layout_t l;
    unsigned phase, last_tick, fraction;
    int start_x, start_y;
};
static unsigned normalized(unsigned t, unsigned b)
{
    return (unsigned)bound(shore_level_cm(t, b) * 1000 / 312, 0, 1000);
}
static void sync_widgets(shore_ui_t *s, bool series)
{
    shore_config_t c = s->cfg;
    if (series) {
        uint16_t data[97];
        for (int i = 0; i <= 96; i++)
            data[i] = (uint16_t)normalized(i * 15, c.bay);
        shore_timeline_data(s->chart, data, 97);
    }
    shore_scene_set(s->scene, c.minute, normalized(c.minute, c.bay), c.bay, s->phase);
    shore_timeline_seek(s->chart, (c.minute * 1000 + 719) / 1439);
    lv_obj_invalidate(s->root);
}
static void place(shore_ui_t *s)
{
    int w = lv_obj_get_width(s->root), h = lv_obj_get_height(s->root);
    if (w < 1 || h < 1)
        return;
    bool round = s->cfg.shape == SHORE_ROUND;
    bool split = !round && w * 10 >= h * 19;
    int sw = split ? w * 51 / 100 : w, sh = split ? h : h * (round ? 56 : w < h ? 55 : 54) / 100;
    int px = split ? sw : 0, py = split ? 0 : sh, pw = w - px, ph = h - py;
    int f = bound(smin(sw / 22, sh / 8), 12, 26);
    if (round)
        f = bound(w / 19, 12, 26);
    int margin = smax(9, sw / 20), top = round ? h * 12 / 100 : smax(f * 3 / 2, sh / 6);
    bool compact = pw < 218;
    int row = round ? ph * 31 / 100 : compact ? ph * 41 / 100 : ph * 39 / 100;
    int pad = round ? w * 18 / 100 : smax(pw / 70, 3);
    s->l =
        (layout_t){w,   h,     sw,    sh,     px, py, pw, ph, margin, f, top, sw - smax(35, sw / 8),
                   row, round, split, compact};
    lv_obj_set_size(shore_scene_object(s->scene), sw, sh);
    shore_scene_round(s->scene, round);
    lv_obj_t *g = shore_timeline_object(s->chart);
    lv_obj_set_pos(g, px + pad, py + row);
    lv_obj_set_size(g, pw - 2 * pad, ph - row - (round ? h * 13 / 100 : smax(6, ph / 12)));
    shore_timeline_ticks(s->chart, !round);
}
static void update(lv_timer_t *timer)
{
    shore_ui_t *s = lv_timer_get_user_data(timer);
    uint32_t now = lv_tick_get(), dt = now - s->last_tick;
    s->last_tick = now;
    if (!s->cfg.playing)
        return;
    s->phase++;
    uint64_t elapsed = s->fraction + (uint64_t)dt * s->cfg.speed;
    s->fraction = elapsed % 60000;
    unsigned m = (s->cfg.minute + elapsed / 60000) % 1440;
    if (m != s->cfg.minute) {
        s->cfg.minute = m;
        sync_widgets(s, false);
    } else {
        shore_scene_set(s->scene, m, normalized(m, s->cfg.bay), s->cfg.bay, s->phase);
    }
}
static void clock_text(char *text, int m)
{
    unsigned t = (unsigned)m % 1440;
    snprintf(text, 8, "%02u:%02u", t / 60, t % 60);
}
static void arrow(paint_t p, int x, int y, int r, uint32_t color, bool down)
{
    int a = smax(2, r / 2), b = smax(2, r / 4);
    if (down) {
        stroke(p, x - a, y - b, x, y + b, 2, color, 255);
        stroke(p, x, y + b, x + a, y - b, 2, color, 255);
    } else {
        stroke(p, x - b, y - a, x + b, y, 2, color, 255);
        stroke(p, x + b, y, x - b, y + a, 2, color, 255);
    }
}
static void transport(paint_t p, shore_config_t c, int x, int y, int f, bool dark)
{
    char speed[12];
    snprintf(speed, sizeof speed, "%u×", (unsigned)c.speed);
    int tw = twidth(f, speed), a = f / 2, b = smax(2, f / 5);
    int width = tw + f * 2 + f / 2;
    x = bound(x, width / 2 + 4, p.w - width / 2 - 4);
    box(p, x - width / 2, y - f * 4 / 5, width, f * 8 / 5, 2 * f, dark ? 0x101932 : 0x23435b,
        dark ? 165 : 250);
    int ix = x - tw / 2 - f / 4;
    if (c.playing) {
        box(p, ix - b - 1, y - a, b, f, 1, PAPER, 255);
        box(p, ix + 1, y - a, b, f, 1, PAPER, 255);
    } else {
        for (int i = -a; i <= a; i++)
            box(p, ix - a / 2, y + i, (a - abs(i)) * 3 / 2 + 1, 1, 0, SURF, 255);
    }
    label(p, x + f * 2 / 3, y, f, 0, PAPER, speed);
}
static void hero(paint_t p, const shore_ui_t *s)
{
    static const char *names[] = {"白屿湾", "松岬港", "月牙岛"};
    layout_t l = s->l;
    int f = l.font, x = l.round ? l.w / 2 - 2 * f : l.margin + f / 2, y = l.top, r = smax(3, f / 3);
    disc(p, x, y - 2, r, PAPER, 255);
    for (int j = 0; j <= r; j++)
        box(p, x - r + j, y - 1 + j, 2 * (r - j) + 1, 1, 0, PAPER, 255);
    box(p, x, y + r, 1, 2, 0, PAPER, 255);
    disc(p, x, y - 2, smax(1, r / 2), 0x4e5274, 255);
    int nx = x + f;
    label(p, nx, y, f, -1, PAPER, names[s->cfg.bay]);
    arrow(p, nx + twidth(f, names[s->cfg.bay]) + f * 2 / 3, y, f / 2, PAPER, true);
    char clock[8];
    clock_text(clock, s->cfg.minute);
    int size = l.round ? l.w / 7 : smin(l.sw * (l.w < l.h ? 14 : 12) / 100, l.sh * 33 / 100);
    int cy = l.round ? l.h * 24 / 100 : l.top + (l.sh - l.top) * 30 / 100;
    int cx = l.round ? l.w / 2 : l.margin - 2;
    label(p, cx, cy, size, l.round ? 0 : -1, 0xfff9ee, clock);
    if (!l.round)
        transport(p, s->cfg, l.play, l.top, bound(f - 2, 12, 22), true);
    else
        transport(p, s->cfg, l.w / 2, l.h * 90 / 100, bound(f - 2, 12, 22), false);
}
static void readout(paint_t p, const shore_ui_t *s)
{
    layout_t l = s->l;
    int pw = l.pw, x = l.px + smax(10, pw / 20), y = l.py + l.stats * 55 / 100;
    int f = bound(smin(pw / 24, l.stats / 3), 12, 26), size = smin(pw / 11, l.stats * 7 / 10);
    if (l.compact) {
        f = 12;
        size = 24;
        y = l.py + l.stats / 3;
    }
    if (l.round) {
        f = bound(pw / 18, 12, 24);
        size = pw / 10;
        y = l.py + l.stats / 2;
    }
    int t = s->cfg.minute, b = s->cfg.bay, cm = shore_level_cm(t, b);
    int next = shore_extreme(t, b, 1);
    bool peak = (int)shore_extreme((t + 1439) % 1440, b, 1) == t;
    bool rising = shore_level_cm(next, b) > 161;
    char value[16], when[8];
    snprintf(value, sizeof value, "%d.%02d", cm / 100, cm % 100);
    clock_text(when, next);
    int number = twidth(size, value), unit = twidth(f, "m");
    int space = smax(6, f * 3 / 4), chip = f * 4;
    if (l.round)
        x = (pw - number - unit - chip - space) / 2;
    label(p, x, y, size, -1, PAPER, value);
    x += number + f / 4;
    label(p, x, y + size / 5, f, -1, SOFT, "m");
    x += unit + space;
    uint32_t tone = rising ? SURF : 0x90baff;
    box(p, x, y - f * 4 / 5, chip, f * 8 / 5, f, tone, 34);
    int ax = x + f * 3 / 4, d = rising ? 1 : -1, a = f / 3;
    stroke(p, ax - a, y + a * d, ax + a, y - a * d, 2, tone, 255);
    stroke(p, ax - a / 2, y - a * d, ax + a, y - a * d, 2, tone, 255);
    stroke(p, ax + a, y + a * d / 2, ax + a, y - a * d, 2, tone, 255);
    const char *state = peak ? (cm > 161 ? "高潮" : "低潮") : (rising ? "涨潮" : "退潮");
    label(p, x + f * 5 / 2, y, f, 0, tone, state);
    if (l.round)
        return;
    int edge = l.px + pw - smax(9, pw / 20);
    if (l.compact)
        y = l.py + l.stats * 4 / 5;
    int remaining = edge - (x + chip) - f;
    const char *brief = rising ? "高潮" : "低潮";
    const char *full = rising ? "下次高潮" : "下次低潮";
    int sz = bound(f + 2, 12, 26), ww = twidth(sz, when);
    bool long_text = l.compact || remaining >= ww + 6 * f;
    int tx = edge - f - ww;
    if (!l.compact && remaining < ww + 4 * f) {
        label(p, edge - f, y - f * 2 / 3, f, 1, SOFT, brief);
        label(p, edge - f, y + f * 2 / 3, sz, 1, PAPER, when);
    } else {
        label(p, l.compact ? l.px + 10 : tx - f / 2, y, f, l.compact ? -1 : 1, SOFT,
              long_text ? full : brief);
        label(p, tx, y, sz, -1, PAPER, when);
    }
    arrow(p, edge - f / 4, y, f / 2, SOFT, false);
}
static void scrub(lv_event_t *e)
{
    shore_ui_t *s = lv_event_get_user_data(e);
    s->cfg.playing = false;
    s->cfg.minute = (shore_timeline_cursor(s->chart) * 1439 + 500) / 1000;
    s->fraction = 0;
    sync_widgets(s, false);
}
static void root_event(lv_event_t *e)
{
    shore_ui_t *s = lv_event_get_user_data(e);
    lv_event_code_t code = lv_event_get_code(e);
    if (code == LV_EVENT_DELETE) {
        if (s->timer)
            lv_timer_delete(s->timer);
        free(s);
    } else if (code == LV_EVENT_SIZE_CHANGED)
        place(s);
    else if (code == LV_EVENT_DRAW_POST) {
        paint_t p = shore_paint(e);
        hero(p, s);
        readout(p, s);
    } else if (code == LV_EVENT_PRESSED || code == LV_EVENT_RELEASED) {
        lv_indev_t *dev = lv_event_get_indev(e);
        if (!dev || lv_indev_get_type(dev) != LV_INDEV_TYPE_POINTER)
            return;
        lv_point_t point;
        lv_indev_get_point(dev, &point);
        lv_area_t a;
        lv_obj_get_coords(s->root, &a);
        int x = point.x - a.x1, y = point.y - a.y1;
        if (code == LV_EVENT_PRESSED) {
            s->start_x = x;
            s->start_y = y;
            return;
        }
        layout_t l = s->l;
        if (abs(x - s->start_x) > l.w / 6) {
            shore_action(s, x < s->start_x ? SHORE_NEXT : SHORE_PREV);
        } else if (abs(y - s->start_y) > l.h / 6)
            return;
        else if ((l.round && y < l.h * 18 / 100) ||
                 (!l.round && x < l.sw * 55 / 100 && y < l.top + l.font)) {
            shore_action(s, SHORE_BAY);
        } else if ((l.round && y >= l.h * 82 / 100) ||
                   (!l.round && x >= l.sw * 55 / 100 && x < l.sw && y < l.top + l.font)) {
            shore_action(s, x < (l.round ? l.w / 2 : l.play) ? SHORE_TOGGLE : SHORE_FASTER);
        } else if (x >= l.px && y >= l.py && y <= l.py + l.stats) {
            shore_action(s, SHORE_NEXT);
        } else
            shore_action(s, SHORE_TOGGLE);
    }
}
shore_ui_t *shore_create(lv_obj_t *parent, const shore_config_t *cfg)
{
    shore_ui_t *s = calloc(1, sizeof *s);
    if (!s)
        return NULL;
    s->root = shore_base(parent);
    lv_obj_set_style_bg_color(s->root, lv_color_hex(INK), 0);
    lv_obj_set_style_bg_opa(s->root, LV_OPA_COVER, 0);
    s->scene = shore_scene_create(s->root);
    s->chart = shore_timeline_create(s->root);
    if (!s->scene || !s->chart) {
        lv_obj_delete(s->root);
        free(s);
        return NULL;
    }
    lv_obj_add_event_cb(s->root, root_event, LV_EVENT_ALL, s);
    lv_obj_add_event_cb(shore_timeline_object(s->chart), scrub, LV_EVENT_VALUE_CHANGED, s);
    s->timer = lv_timer_create(update, 125, s);
    shore_config_t defaults = SHORE_DEFAULT;
    s->cfg.bay = 255;
    lv_obj_update_layout(s->root);
    place(s);
    shore_set(s, cfg ? *cfg : defaults);
    return s;
}
lv_obj_t *shore_object(shore_ui_t *s)
{
    return s->root;
}
shore_config_t shore_get(const shore_ui_t *s)
{
    return s->cfg;
}
void shore_set(shore_ui_t *s, shore_config_t c)
{
    c.minute %= 1440;
    c.bay %= 3;
    c.speed = bound(c.speed, 1, 1800);
    bool resize = c.shape != s->cfg.shape, series = c.bay != s->cfg.bay;
    if (c.minute != s->cfg.minute)
        s->fraction = 0;
    s->cfg = c;
    s->last_tick = lv_tick_get();
    if (resize)
        place(s);
    sync_widgets(s, series);
}
void shore_action(shore_ui_t *s, shore_action_t a)
{
    shore_config_t c = s->cfg;
    switch (a) {
    case SHORE_TOGGLE:
        c.playing = !c.playing;
        break;
    case SHORE_FASTER:
        c.speed = c.speed < 60 ? 60 : c.speed < 300 ? 300 : c.speed < 900 ? 900 : 1;
        break;
    case SHORE_BAY:
        c.bay = (c.bay + 1) % 3;
        break;
    case SHORE_NEXT:
    case SHORE_PREV:
        c.minute = shore_extreme(c.minute, c.bay, a == SHORE_NEXT ? 1 : -1);
        break;
    case SHORE_FORWARD_15:
        c.minute = (c.minute + 15) % 1440;
        break;
    case SHORE_BACK_15:
        c.minute = (c.minute + 1425) % 1440;
        break;
    }
    shore_set(s, c);
}
