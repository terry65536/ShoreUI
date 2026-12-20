// SPDX-License-Identifier: MIT
#include "internal.h"
#include "shore_testcard.h"
#include <stdio.h>
#include <stdlib.h>

struct shore_testcard {
    lv_obj_t *obj;
    shore_card_state_t state;
    int armed;
    bool round;
};
enum {
    CARD_BG = 0x091c27,
    FRAME = 0xd6ebee,
    GRID = 0x183542,
    MARK = 0x5ef6cb,
    LIGHT = 0x9dbfc9,
    WARM = 0xffbc71
};
static bool fits(int w, int h, bool round)
{
    return w >= 128 && h >= 128 && w <= 4096 && h <= 4096 && (!round || w == h);
}
bool shore_testcard_target(const shore_testcard_t *m, unsigned i, int *x, int *y)
{
    if (!m || i >= 5 || !x || !y)
        return false;
    int w = lv_obj_get_width(m->obj), h = lv_obj_get_height(m->obj);
    if (!fits(w, h, m->round))
        return false;
    int a = w * (m->round ? 21 : 13) / 100, b = h * (m->round ? 24 : 16) / 100;
    if (i == 4) {
        *x = w / 2;
        *y = h / 2;
    } else {
        *x = (i == 1 || i == 2) ? w - 1 - a : a;
        *y = i >= 2 ? h - 1 - b : b;
    }
    return true;
}
static int radius(int w, int h)
{
    return bound(smin(w, h) / 13, 10, 36);
}
static int hit(const shore_testcard_t *m, int x, int y)
{
    int w = lv_obj_get_width(m->obj), h = lv_obj_get_height(m->obj);
    int r = smax(16, radius(w, h) + 6);
    for (int i = 0; i < 5; i++) {
        int a, b;
        if (!shore_testcard_target(m, i, &a, &b))
            break;
        if ((x - a) * (x - a) + (y - b) * (y - b) <= r * r)
            return i;
    }
    return -1;
}
static void draw_target(paint_t p, int x, int y, int r, bool done, bool down)
{
    uint32_t ink = done ? MARK : down ? WARM : FRAME;
    shore_disc(p, x, y, r + 3, ink, down ? 90 : 25);
    shore_disc(p, x, y, r, ink, 255);
    if (!done) {
        shore_disc(p, x, y, r - smax(1, r / 9), CARD_BG, 255);
        shore_disc(p, x, y, r / 2, ink, 45);
        shore_disc(p, x, y, smax(2, r / 5), down ? WARM : MARK, 255);
    } else {
        int d = smax(2, r / 5);
        shore_stroke(p, x - r / 2, y, x - r / 8, y + r / 3, d, CARD_BG, 255);
        shore_stroke(p, x - r / 8, y + r / 3, x + r / 2, y - r / 3, d, CARD_BG, 255);
    }
}
static void axis(paint_t p, int x, int y, int f, bool vertical, bool seen, unsigned value)
{
    int a = smax(3, f / 4), d = smax(1, f / 10);
    uint32_t color = vertical ? WARM : MARK;
    // Align these small arrowheads to the pixel grid even if a DMA strip
    // ends exactly on a one-pixel diagonal.
    if (vertical)
        shore_box(p, x - d / 2, y - a, d, a * 2 + 1, 0, color, 255);
    else
        shore_box(p, x - a, y - d / 2, a * 2 + 1, d, 0, color, 255);
    for (int i = 0; i <= a; i++) {
        for (int sign = -1; sign <= 1; sign += 2) {
            int ox = vertical ? sign * i : a - i, oy = vertical ? a - i : sign * i;
            shore_box(p, x + ox - d / 2, y + oy - d / 2, d, d, 0, color, 255);
        }
    }
    y += f;
    if (seen) {
        char text[8];
        snprintf(text, sizeof text, "%u", value);
        shore_label(p, x, y, f, 0, color, text);
    } else {
        for (int k = -1; k <= 1; k++)
            shore_box(p, x + k * f / 2 - a / 2, y, a, smax(1, d), 0, LIGHT, 190);
    }
}
static void draw(shore_testcard_t *m, paint_t p)
{
    int w = p.w, h = p.h, s = smin(w, h), cx = w / 2, cy = h / 2;
    if (!fits(w, h, m->round))
        return;
    int f = bound(s / 10, 12, 26), r = radius(w, h), border = m->round ? LV_RADIUS_CIRCLE : 0;
    shore_box(p, 0, 0, w, h, border, FRAME, 255);
    shore_box(p, 1, 1, w - 2, h - 2, border, CARD_BG, 255);
    shore_box(p, 4, 4, w - 8, h - 8, border, GRID, 255);
    shore_box(p, 5, 5, w - 10, h - 10, border, CARD_BG, 255);
    if (!m->round) {
        for (int i = 1; i < 8; i++) {
            int len = i == 4 ? 8 : 4;
            shore_box(p, i * w / 8, 1, 1, len, 0, MARK, 255);
            shore_box(p, i * w / 8, h - 1 - len, 1, len, 0, MARK, 255);
            shore_box(p, 1, i * h / 8, len, 1, 0, MARK, 255);
            shore_box(p, w - 1 - len, i * h / 8, len, 1, 0, MARK, 255);
        }
    }
    // The arrow identifies the top even when no labels are readable.
    int a = smax(3, s / 42), y = h * (m->round ? 7 : 8) / 100;
    for (int k = 0; k < a; k++)
        shore_box(p, cx - k, y + k, 1 + 2 * k, 1, 0, MARK, 255);
    char dims[16];
    snprintf(dims, sizeof dims, "%d×%d", w, h);
    while (f > 12 && shore_twidth(f, dims) > w * (m->round ? 50 : 58) / 100)
        --f;
    shore_label(p, cx, h * 17 / 100, f, 0, PAPER, dims);
    static const uint32_t chips[] = {0xff0000, 0x00ff00, 0x0000ff, 0xffffff, 0x808080, 0};
    int bar = smax(6, w * (m->round ? 39 : 58) / 600), height = h * 9 / 100, start = cx - 3 * bar;
    y = h * 26 / 100;
    shore_box(p, start - 1, y - 1, 6 * bar + 2, height + 2, 1, LIGHT, 170);
    for (int i = 0; i < 6; i++)
        shore_box(p, start + i * bar, y, bar, height, 0, chips[i], 255);
    int off = w * (m->round ? 26 : 28) / 100;
    int num = bound(s / 10, 12, 30);
    axis(p, cx - off, cy - num / 2, num, false, m->state.seen, m->state.x);
    axis(p, cx + off, cy - num / 2, num, true, m->state.seen, m->state.y);
    // Alternating native pixels expose dropped columns, blurring and scaling.
    int half = w * (m->round ? 18 : 28) / 100;
    for (int j = -half; j < half; j += 2)
        shore_box(p, cx + j, h * 66 / 100, 1, smax(4, h / 20), 0, FRAME, 255);
    int pitch = bound(s / 15, 8, 28);
    for (int i = 0; i < 5; i++) {
        int x = cx + (i - 2) * pitch;
        bool ok = m->state.hits & (1u << i);
        shore_box(p, x - pitch / 3, h * 82 / 100, pitch * 2 / 3, smax(3, s / 40), 3,
                  ok ? MARK : LIGHT, ok ? 255 : 80);
    }
    for (int i = 0; i < 5; i++) {
        int x, b;
        if (shore_testcard_target(m, i, &x, &b))
            draw_target(p, x, b, r, m->state.hits & (1u << i), m->state.pressed && i == m->armed);
    }
    if (m->state.pressed) {
        int x = m->state.x, b = m->state.y;
        shore_box(p, 0, b, w, 1, 0, WARM, 150);
        shore_box(p, x, 0, 1, h, 0, WARM, 150);
        shore_disc(p, x, b, 4, CARD_BG, 255);
        shore_disc(p, x, b, 2, WARM, 255);
    }
}
void shore_testcard_cancel_touch(shore_testcard_t *m)
{
    if (!m)
        return;
    m->armed = -1;
    if (m->state.pressed) {
        m->state.pressed = false;
        lv_obj_invalidate(m->obj);
    }
}
void shore_testcard_reset(shore_testcard_t *m)
{
    if (!m)
        return;
    m->armed = -1;
    m->state = (shore_card_state_t){0};
    lv_obj_invalidate(m->obj);
}
static void input(shore_testcard_t *m, lv_event_t *e)
{
    lv_indev_t *d = lv_event_get_indev(e);
    if (!d || lv_indev_get_type(d) != LV_INDEV_TYPE_POINTER)
        return;
    lv_event_code_t code = lv_event_get_code(e);
    if (code != LV_EVENT_PRESSED && !m->state.pressed)
        return;
    lv_point_t pt;
    lv_area_t a;
    lv_indev_get_point(d, &pt);
    lv_obj_get_coords(m->obj, &a);
    int w = lv_obj_get_width(m->obj), h = lv_obj_get_height(m->obj);
    int x = pt.x - a.x1, y = pt.y - a.y1, dx = x * 2 - w, dy = y * 2 - h;
    if (!fits(w, h, m->round) || x < 0 || x >= w || y < 0 || y >= h ||
        (m->round && dx * dx + dy * dy > w * w)) {
        shore_testcard_cancel_touch(m);
        return;
    }
    if (code == LV_EVENT_PRESSING && x == m->state.x && y == m->state.y)
        return;
    int i = hit(m, x, y);
    if (code == LV_EVENT_PRESSED)
        m->armed = i;
    else if (i != m->armed)
        m->armed = -1;
    m->state.seen = true;
    m->state.x = x;
    m->state.y = y;
    m->state.pressed = code != LV_EVENT_RELEASED;
    lv_obj_invalidate(m->obj);
    if (code == LV_EVENT_RELEASED && m->armed >= 0) {
        unsigned bit = 1u << m->armed;
        m->armed = -1;
        if (!(m->state.hits & bit)) {
            m->state.hits |= bit;
            lv_obj_send_event(m->obj, LV_EVENT_VALUE_CHANGED, NULL);
        }
    }
}
static void card_event(lv_event_t *e)
{
    shore_testcard_t *m = lv_event_get_user_data(e);
    switch (lv_event_get_code(e)) {
    case LV_EVENT_DRAW_MAIN:
        draw(m, shore_paint(e));
        break;
    case LV_EVENT_PRESSED:
    case LV_EVENT_PRESSING:
    case LV_EVENT_RELEASED:
        input(m, e);
        break;
    case LV_EVENT_PRESS_LOST:
        shore_testcard_cancel_touch(m);
        break;
    case LV_EVENT_SIZE_CHANGED:
        shore_testcard_reset(m);
        break;
    case LV_EVENT_DELETE:
        free(m);
        break;
    default:
        break;
    }
}
shore_testcard_t *shore_testcard_create(lv_obj_t *parent, shore_shape_t shape)
{
    if (!parent || (shape != SHORE_RECT && shape != SHORE_ROUND))
        return NULL;
    shore_testcard_t *m = calloc(1, sizeof *m);
    if (!m)
        return NULL;
    m->obj = shore_base(parent);
    if (!m->obj) {
        free(m);
        return NULL;
    }
    m->round = shape == SHORE_ROUND;
    m->armed = -1;
    lv_obj_set_style_bg_color(m->obj, lv_color_hex(CARD_BG), 0);
    lv_obj_set_style_bg_opa(m->obj, LV_OPA_COVER, 0);
    lv_obj_add_event_cb(m->obj, card_event, LV_EVENT_ALL, m);
    return m;
}
lv_obj_t *shore_testcard_object(shore_testcard_t *m)
{
    return m ? m->obj : NULL;
}
shore_card_state_t shore_testcard_read(const shore_testcard_t *m)
{
    return m ? m->state : (shore_card_state_t){0};
}
