// SPDX-License-Identifier: MIT
#include "ruler_private.h"
#include "shore_keypad.h"
#include <stdlib.h>
#include <string.h>

LV_FONT_DECLARE(shore_k12);
LV_FONT_DECLARE(shore_k16);
LV_FONT_DECLARE(shore_k22);

struct shore_keypad {
    shore_skin_t skin;
    lv_obj_t *obj;
    shore_ruler_config_t cfg;
    shore_entry_t entry;
    uint32_t held;
};

static const uint8_t keys[16] = {'1', '2', '3', LV_KEY_BACKSPACE, '4', '5', '6', LV_KEY_DEL,
                                 '7', '8', '9', LV_KEY_ESC,       '-', '0', '.', LV_KEY_ENTER};
typedef struct {
    int x, y, w, h, gap, cx, head, space;
    bool wide, round;
} grid_t;
static grid_t grid(const shore_keypad_t *k)
{
    int w = lv_obj_get_width(k->obj), h = lv_obj_get_height(k->obj);
    int gap = bound(smin(w, h) / 44, 2, 14), pad = gap * 2;
    if (k->cfg.shape == SHORE_ROUND) {
        int side = smin(w, h), span = side * 70 / 100, top = side * 30 / 100;
        return (grid_t){(w - span) / 2,
                        (h - side) / 2 + top,
                        span,
                        side * 54 / 100,
                        gap,
                        w / 2,
                        top,
                        span,
                        false,
                        true};
    }
    if (w * 10 >= h * 14) {
        int start = w * 40 / 100;
        return (grid_t){start,     pad, w - start - pad, h - 2 * pad, gap,
                        start / 2, h,   start - 2 * gap, true,        false};
    }
    int top = h * (h * 10 >= w * 13 ? 31 : 27) / 100;
    return (grid_t){pad,   top, w - 2 * pad, h - pad - top, gap,
                    w / 2, top, w - 2 * pad, false,         false};
}
static lv_area_t cell(grid_t g, int i)
{
    int row = i / 4, col = i % 4, sw = g.w + g.gap, sh = g.h + g.gap;
    return (lv_area_t){g.x + col * sw / 4, g.y + row * sh / 4, g.x + (col + 1) * sw / 4 - g.gap - 1,
                       g.y + (row + 1) * sh / 4 - g.gap - 1};
}
static bool enabled(const shore_keypad_t *k, uint32_t key)
{
    if (key == '-')
        return k->cfg.minimum < 0;
    if (key == '.')
        return k->cfg.decimals != 0;
    if (key == LV_KEY_ENTER)
        return k->entry.status == SHORE_ENTRY_VALID;
    return true;
}
static bool supported(const shore_keypad_t *k)
{
    return lv_obj_get_width(k->obj) >= 128 && lv_obj_get_height(k->obj) >= 128;
}
bool shore_keypad_area(const shore_keypad_t *k, uint32_t key, lv_area_t *out)
{
    if (!k || !out || !supported(k) || !enabled(k, key))
        return false;
    for (int i = 0; i < 16; i++) {
        if (keys[i] == key) {
            *out = cell(grid(k), i);
            return true;
        }
    }
    return false;
}
static void damage(shore_keypad_t *k, lv_area_t a)
{
    lv_area_t bounds;
    lv_obj_get_coords(k->obj, &bounds);
    lv_area_move(&a, bounds.x1, bounds.y1);
    lv_obj_invalidate_area(k->obj, &a);
}
static void update_draft(shore_keypad_t *k, bool was_valid)
{
    grid_t g = grid(k);
    damage(k, (lv_area_t){0, 0, g.wide ? g.x - 1 : lv_obj_get_width(k->obj) - 1,
                          g.wide ? g.head - 1 : g.y - 1});
    if (was_valid != enabled(k, LV_KEY_ENTER))
        damage(k, cell(g, 15));
}
void shore_keypad_cancel_touch(shore_keypad_t *k)
{
    if (!k || !k->held)
        return;
    lv_area_t a;
    if (shore_keypad_area(k, k->held, &a))
        damage(k, a);
    k->held = 0;
}

static void restore(shore_keypad_t *k)
{
    char num[16];
    shore_format_number(num, k->cfg.value, k->cfg.decimals, false);
    k->entry = (shore_entry_t){.value = k->cfg.value, .status = SHORE_ENTRY_VALID, .replace = true};
    bool neg = k->cfg.value < 0;
    if (neg)
        k->entry.text[0] = '-';
    /* A validated value contains at most five digits plus a decimal point. */
    memcpy(k->entry.text + neg, num, strlen(num) + 1);
}
static void parse(shore_keypad_t *k)
{
    const shore_ruler_config_t *c = &k->cfg;
    shore_entry_t *e = &k->entry;
    const char *s = e->text + (*e->text == '-');
    if (!*s || s[strlen(s) - 1] == '.') {
        e->status = SHORE_ENTRY_INCOMPLETE;
        return;
    }
    int32_t v = 0;
    int places = c->decimals;
    bool decimal = false;
    while (*s) {
        if (*s == '.')
            decimal = true;
        else {
            v = v * 10 + (*s - '0');
            if (decimal)
                --places;
        }
        ++s;
    }
    while (places-- > 0)
        v *= 10;
    e->value = (*e->text == '-') ? -v : v;
    if (e->value < c->minimum || e->value > c->maximum)
        e->status = SHORE_ENTRY_RANGE;
    else if ((e->value - c->minimum) % c->step)
        e->status = SHORE_ENTRY_STEP;
    else
        e->status = SHORE_ENTRY_VALID;
}
static void edit(shore_keypad_t *k, uint32_t key)
{
    shore_entry_t *e = &k->entry;
    char *s = e->text;
    bool replace = e->replace;
    e->replace = false;
    /* An extra digit or duplicate separator must never turn into a different
       accepted number when the next key arrives. Require a correction. */
    if (e->status == SHORE_ENTRY_PRECISION && key != LV_KEY_BACKSPACE && key != LV_KEY_DEL)
        return;
    if (key == LV_KEY_DEL)
        s[0] = 0;
    else if (key == LV_KEY_BACKSPACE) {
        if (*s)
            s[strlen(s) - 1] = 0;
    } else if (key == '-' || key == '+') {
        if (replace)
            *s = 0;
        if (*s == '-')
            memmove(s, s + 1, strlen(s));
        else if (key == '-') {
            memmove(s + 1, s, strlen(s) + 1);
            *s = '-';
        }
    } else {
        if (replace)
            *s = 0;
        char *body = s + (*s == '-'), *dot = strchr(body, '.');
        if (key == '.') {
            if (dot) {
                e->status = SHORE_ENTRY_PRECISION;
                return;
            }
            if (!*body)
                *body++ = '0';
            else
                body += strlen(body);
            *body++ = '.';
            *body = 0;
        } else {
            if (strcmp(body, "0") == 0)
                body[0] = 0;
            if (dot ? strlen(dot + 1) >= k->cfg.decimals
                    : strlen(body) >= (size_t)(5 - k->cfg.decimals)) {
                e->status = SHORE_ENTRY_PRECISION;
                return;
            }
            size_t n = strlen(s);
            s[n] = (char)key;
            s[n + 1] = 0;
        }
    }
    parse(k);
}
bool shore_keypad_press(shore_keypad_t *k, uint32_t key)
{
    /* A physical keyboard can still send a key that the touch layout hides.
       Never drop the separator in "2.5" and accidentally accept "25". */
    if (k && (key == '.' || key == '-') && !enabled(k, key)) {
        shore_keypad_cancel_touch(k);
        bool valid = enabled(k, LV_KEY_ENTER);
        if (k->entry.replace)
            k->entry.text[0] = 0;
        k->entry.replace = false;
        k->entry.status = SHORE_ENTRY_PRECISION;
        update_draft(k, valid);
        return true;
    }
    if (!k || !enabled(k, key))
        return false;
    if (!(key >= '0' && key <= '9') && key != '.' && key != '+' && key != '-' &&
        key != LV_KEY_ENTER && key != LV_KEY_ESC && key != LV_KEY_BACKSPACE && key != LV_KEY_DEL)
        return false;
    shore_keypad_cancel_touch(k);
    bool valid = enabled(k, LV_KEY_ENTER);
    if (key == LV_KEY_ENTER || key == LV_KEY_ESC) {
        bool accept = key == LV_KEY_ENTER;
        if (accept)
            k->cfg.value = k->entry.value;
        int32_t value = k->cfg.value;
        restore(k);
        update_draft(k, valid);
        lv_obj_send_event(k->obj, accept ? LV_EVENT_READY : LV_EVENT_CANCEL,
                          accept ? &value : NULL);
    } else {
        edit(k, key);
        update_draft(k, valid);
    }
    return true;
}
bool shore_keypad_read(const shore_keypad_t *k, shore_entry_t *out)
{
    if (!k || !out)
        return false;
    *out = k->entry;
    return true;
}
lv_obj_t *shore_keypad_object(shore_keypad_t *k)
{
    return k ? k->obj : NULL;
}
bool shore_keypad_begin(shore_keypad_t *k, const shore_ruler_config_t *cfg)
{
    if (!k || !shore_ruler_valid(cfg))
        return false;
    k->held = 0;
    k->cfg = *cfg;
    restore(k);
    lv_obj_set_style_bg_color(k->obj, lv_color_hex(shore_skin_colors(&k->skin, cfg->theme)->panel),
                              0);
    lv_obj_invalidate(k->obj);
    return true;
}

static const lv_font_t *caption(int size)
{
    return size >= 22 ? &shore_k22 : size >= 16 ? &shore_k16 : &shore_k12;
}
static void hint(paint_t p, const shore_keypad_t *k, grid_t g, int y, bool step)
{
    const shore_ruler_config_t *c = &k->cfg;
    const shore_colors_t *pal = shore_skin_colors(&k->skin, c->theme);
    char a[16], b[16];
    shore_format_number(a, step ? c->step : c->minimum, c->decimals, true);
    shore_format_number(b, c->maximum, c->decimals, true);
    bool neg = !step && c->minimum < 0;
    int f = bound(smin(g.head / 14, g.space / 13), 12, 22);
    int wa, wb, wt, gap;
    for (;;) {
        wa = shore_twidth(f, a) + (neg ? f / 2 : 0);
        wb = step ? 0 : shore_twidth(f, b) + (c->maximum < 0 ? f / 2 : 0);
        wt = shore_font_width(caption(f), step ? "步长" : "范围");
        gap = step ? 0 : f + 4;
        if (wt + wa + wb + gap + 7 <= g.space || f == 12)
            break;
        --f;
    }
    if (wt + wa + wb + gap + 7 > g.space)
        wt = 0;
    int x = g.cx - (wa + wb + gap + (wt ? wt + 7 : 0)) / 2;
    if (wt) {
        shore_font_label(p, x, y, caption(f), -1, pal->secondary, step ? "步长" : "范围");
        x += wt + 7;
    }
    shore_numeric(p, x, y, f, a, neg, pal->text);
    if (!step) {
        shore_box(p, x + wa + 4, y, gap - 8, 1, 0, pal->secondary, 230);
        shore_numeric(p, x + wa + gap, y, f, b, c->maximum < 0, pal->text);
    }
}
static void header(paint_t p, grid_t g, const shore_keypad_t *k)
{
    const shore_entry_t *e = &k->entry;
    const shore_colors_t *pal = shore_skin_colors(&k->skin, k->cfg.theme);
    const char *msg[] = {"精确输入", "输入", "超限", "步长", "位数"};
    bool error = e->status >= SHORE_ENTRY_RANGE, neg = e->text[0] == '-';
    const char *digits = e->text + neg;
    const char *unit = shore_ruler_unit(k->cfg.mode);
    uint32_t ink =
        error ? (k->cfg.theme == SHORE_SAND ? 0xb22735 : 0xff887f) : shore_ruler_accent(&k->cfg);
    if (k->skin.active)
        ink = error ? pal->marker : pal->line;
    int cx = g.cx, top = g.round ? g.y - g.head : 0;
    bool title = g.head >= 58 || g.wide || error;
    bool details = g.wide && g.space >= 88;
    int y = top + g.head * (details ? 43 : title ? 65 : 52) / 100;
    if (title) {
        int fs = bound(g.head / (g.wide ? 15 : 6), 12, 22),
            ty = top + g.head * (g.round ? 33 : 23) / 100;
        const lv_font_t *ft = caption(fs);
        int width = shore_font_width(ft, msg[e->status]);
        char extra[16] = {0};
        int tw = width;
        bool show_boundary = e->status == SHORE_ENTRY_RANGE && !details;
        int limit = e->value < k->cfg.minimum ? k->cfg.minimum : k->cfg.maximum;
        if (!details && (e->status == SHORE_ENTRY_STEP || show_boundary)) {
            shore_format_number(extra, show_boundary ? limit : k->cfg.step, k->cfg.decimals, true);
            int wide =
                width + 5 + shore_twidth(fs, extra) + (show_boundary && limit < 0 ? fs / 2 : 0);
            if (wide <= g.space * (g.round ? 76 : 94) / 100)
                tw = wide;
        }
        if (g.head < 58 && !g.wide)
            ty = top + (g.round ? 10 : 7);
        if (g.head >= 60)
            shore_box(p, cx - tw / 2 - fs / 2, ty - (fs + 6) / 2, tw + fs, fs + 6, (fs + 6) / 2,
                      ink, 29);
        shore_font_label(p, cx - tw / 2, ty, ft, -1, ink, msg[e->status]);
        if (tw > width)
            shore_numeric(p, cx - tw / 2 + width + 5, ty, fs, extra, show_boundary && limit < 0,
                          ink);
    }
    int f = bound(g.wide ? g.head / 5 : g.head * (title ? 39 : 56) / 100, 12, 92);
    if (error && g.head < 58 && !g.wide)
        f = smin(f, g.head * 36 / 100);
    int w, u;
    const lv_font_t *small;
    for (;;) {
        w = shore_twidth(f, digits) + (neg ? f / 2 : 0);
        small = shore_ruler_font(f * 4 / 10);
        u = *unit ? shore_font_width(small, unit) + smax(6, f / 5) : 0;
        if (w + u + 10 <= g.space || f == 12)
            break;
        --f;
    }
    if (w + u + 10 > g.space)
        u = 0;
    int left = cx - (w + u) / 2, pen = bound(f / 16, 1, 4);
    if (e->replace)
        shore_box(p, left - 3, y - f * 55 / 100, w + 6, f * 11 / 10, 4, ink, 31);
    else
        shore_box(p, left + w + 2, y - f * 4 / 10, pen, f * 8 / 10, 1, ink, 255);
    if (*e->text)
        shore_numeric(p, left, y, f, digits, neg, pal->text);
    if (u)
        shore_font_label(p, left + w + u, y + f / 9, small, 1, ink, unit);
    if (details) {
        shore_box(p, cx - g.space / 3, g.head * 60 / 100, g.space * 2 / 3, 1, 0, pal->secondary,
                  50);
        hint(p, k, g, g.head * 71 / 100, false);
        hint(p, k, g, g.head * 83 / 100, true);
    }
}
/* Keep these tiny glyphs pixel-aligned. A clipped LVGL diagonal can blend
   its end point differently at a partial draw-buffer boundary. */
static void glyph_line(paint_t p, int x, int y, int xx, int yy, int t, uint32_t ink)
{
    int dx = xx - x, dy = yy - y, n = smax(abs(dx), abs(dy));
    if (!dx || !dy) {
        shore_box(p, smin(x, xx) - t / 2, smin(y, yy) - t / 2, abs(dx) + t, abs(dy) + t, t / 2, ink,
                  255);
        return;
    }
    for (int i = 0; i <= n; i++) {
        int px = x + (i * dx + (dx > 0 ? n / 2 : -n / 2)) / n,
            py = y + (i * dy + (dy > 0 ? n / 2 : -n / 2)) / n;
        shore_box(p, px - t / 2, py - t / 2, t, t, t / 2, ink, 255);
    }
}
static void symbol(paint_t p, int x, int y, int side, int key, uint32_t color)
{
    int r = bound(side / 5, 3, 18), t = bound(side / 20, 1, 4);
    if (key == LV_KEY_BACKSPACE) {
        int a = r * 3 / 2, b = r * 4 / 5;
        glyph_line(p, x - a, y, x - a + b, y - b, t, color);
        glyph_line(p, x - a, y, x - a + b, y + b, t, color);
        glyph_line(p, x - a + b, y - b, x + a, y - b, t, color);
        glyph_line(p, x - a + b, y + b, x + a, y + b, t, color);
        glyph_line(p, x + a, y - b, x + a, y + b, t, color);
        x += b / 2;
        r = smax(1, b / 2);
    } else if (key == LV_KEY_DEL) {
        glyph_line(p, x - r, y - r, x + r, y - r, t, color);
        glyph_line(p, x - r, y - r, x - r, y + r, t, color);
        glyph_line(p, x - r, y + r, x + r, y + r, t, color);
        return;
    } else if (key == LV_KEY_ENTER) {
        glyph_line(p, x - r, y, x - r / 4, y + r * 2 / 3, t + 1, color);
        glyph_line(p, x - r / 4, y + r * 2 / 3, x + r, y - r * 2 / 3, t + 1, color);
        return;
    } else if (key == '-') {
        shore_box(p, x - r, y - r / 3 - t / 2, 2 * r + 1, t, 1, color, 255);
        shore_box(p, x - t / 2, y - r - r / 3, t, 2 * r + 1, 1, color, 255);
        shore_box(p, x - r, y + r, 2 * r + 1, t, 1, color, 255);
        return;
    } else if (key == '.') {
        shore_disc(p, x, y + r / 2, smax(1, r / 3), color, 255);
        return;
    }
    glyph_line(p, x - r, y - r, x + r, y + r, t, color);
    glyph_line(p, x - r, y + r, x + r, y - r, t, color);
}
static void draw(shore_keypad_t *k, lv_event_t *ev)
{
    if (!supported(k))
        return;
    grid_t g = grid(k);
    paint_t p = shore_paint(ev);
    const shore_colors_t *pal = shore_skin_colors(&k->skin, k->cfg.theme);
    uint32_t ink = k->skin.active ? k->skin.colors.line : shore_ruler_accent(&k->cfg);
    header(p, g, k);
    for (int i = 0; i < 16; i++) {
        lv_area_t a = cell(g, i);
        int w = a.x2 - a.x1 + 1, h = a.y2 - a.y1 + 1, x = a.x1 + w / 2, y = a.y1 + h / 2;
        int side = smin(w, h), key = keys[i];
        bool on = enabled(k, key), special = i % 4 == 3, ok = key == LV_KEY_ENTER && on;
        bool held = k->held == (uint32_t)key;
        uint32_t color = ok ? pal->panel : !on ? pal->secondary : special ? ink : pal->text;
        int radius = bound(side / 4, 3, 25);
        shore_box(p, a.x1, a.y1, w, h, radius, special ? ink : pal->secondary,
                  !on       ? 10
                  : ok      ? 255
                  : special ? 39
                            : 25);
        if (held)
            shore_box(p, a.x1, a.y1, w, h, radius, ok ? pal->panel : ink, 92);
        if (key >= '0' && key <= '9') {
            char digit[2] = {(char)key, 0};
            shore_label(p, x, y, bound(side * 55 / 100, 12, 64), 0, color, digit);
        } else if (special && key != LV_KEY_BACKSPACE && w >= 36 && h >= 21) {
            const char *label = key == LV_KEY_DEL ? "清空" : key == LV_KEY_ESC ? "取消" : "确定";
            shore_font_label(p, x, y, caption(smin(w / 3, h / 2)), 0, color, label);
        } else
            symbol(p, x, y, side, key, color);
        if (!on)
            shore_box(p, a.x1, a.y1, w, h, radius, pal->panel, 135);
    }
}
static void pointer(shore_keypad_t *k, lv_event_t *ev)
{
    lv_indev_t *dev = lv_event_get_indev(ev);
    if (!dev || lv_indev_get_type(dev) != LV_INDEV_TYPE_POINTER || !supported(k))
        return;
    lv_area_t bounds;
    lv_point_t pt;
    lv_obj_get_coords(k->obj, &bounds);
    lv_indev_get_point(dev, &pt);
    int x = pt.x - bounds.x1, y = pt.y - bounds.y1;
    grid_t g = grid(k);
    uint32_t hit = 0;
    lv_area_t a = {0};
    for (int i = 0; i < 16; i++) {
        a = cell(g, i);
        if (x >= a.x1 && x <= a.x2 && y >= a.y1 && y <= a.y2 && enabled(k, keys[i])) {
            hit = keys[i];
            break;
        }
    }
    lv_event_code_t code = lv_event_get_code(ev);
    if (code == LV_EVENT_PRESSED) {
        k->held = hit;
        if (hit)
            damage(k, a);
    } else if (k->held != hit)
        shore_keypad_cancel_touch(k);
    else if (hit && code == LV_EVENT_RELEASED)
        shore_keypad_press(k, hit);
}
static void event(lv_event_t *ev)
{
    shore_keypad_t *k = lv_event_get_user_data(ev);
    switch (lv_event_get_code(ev)) {
    case LV_EVENT_DRAW_MAIN:
        draw(k, ev);
        break;
    case LV_EVENT_SIZE_CHANGED:
    case LV_EVENT_PRESS_LOST:
        shore_keypad_cancel_touch(k);
        break;
    case LV_EVENT_PRESSED:
    case LV_EVENT_PRESSING:
    case LV_EVENT_RELEASED:
        pointer(k, ev);
        break;
    case LV_EVENT_KEY:
        shore_keypad_press(k, lv_event_get_key(ev));
        break;
    case LV_EVENT_DELETE:
        free(k);
        break;
    default:
        break;
    }
}
shore_keypad_t *shore_keypad_create(lv_obj_t *parent, const shore_ruler_config_t *config)
{
    shore_ruler_config_t c = SHORE_RULER_DEFAULT;
    if (config)
        c = *config;
    if (!parent || !shore_ruler_valid(&c))
        return NULL;
    shore_keypad_t *k = calloc(1, sizeof *k);
    if (!k)
        return NULL;
    k->obj = shore_base(parent);
    if (!k->obj) {
        free(k);
        return NULL;
    }
    lv_obj_add_event_cb(k->obj, event, LV_EVENT_ALL, k);
    lv_obj_set_style_bg_opa(k->obj, LV_OPA_COVER, 0);
    shore_keypad_begin(k, &c);
    return k;
}

bool shore_keypad_palette(shore_keypad_t *k, const shore_palette_t *p)
{
    if (!k || !shore_skin_set(&k->skin, k->obj, k->cfg.theme, p))
        return false;
    return true;
}
