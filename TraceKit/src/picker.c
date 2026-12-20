// SPDX-License-Identifier: MIT
#include "internal.h"
#include "shore_picker.h"
#include "picker_disk.inc"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>

LV_FONT_DECLARE(shore_hex12);
LV_FONT_DECLARE(shore_hex16);
LV_FONT_DECLARE(shore_hex22);
LV_FONT_DECLARE(shore_hex30);
LV_FONT_DECLARE(shore_hex40);

static const lv_image_dsc_t disk = {.header = {.magic = LV_IMAGE_HEADER_MAGIC,
                                               .cf = LV_COLOR_FORMAT_RGB565A8,
                                               .w = 128,
                                               .h = 128,
                                               .stride = 256},
                                    .data_size = sizeof wheel_pixels,
                                    .data = wheel_pixels};
enum { IDLE, DISK, TRACK, SLOT };
struct shore_picker {
    shore_skin_t skin;
    lv_obj_t *obj;
    shore_picker_config_t cfg;
    int contact;
    uint32_t since;
};
typedef struct {
    shore_picker_geometry_t g;
    int cx, cy, cw, ch, knob, thumb;
    bool wide;
} layout_t;

static bool valid(shore_hsv_t h)
{
    return h.hue < 3600 && h.saturation <= 1000 && h.value <= 1000;
}
static bool config_valid(const shore_picker_config_t *c)
{
    if (!c || (unsigned)c->shape > SHORE_ROUND || (unsigned)c->theme > SHORE_OLED || !valid(c->hsv))
        return false;
    for (unsigned i = 0; i < SHORE_PICKER_SLOTS; i++)
        if (c->slots[i] > 0xffffff)
            return false;
    return true;
}
bool shore_hsv_from_rgb(uint32_t rgb, unsigned fallback_hue, shore_hsv_t *out)
{
    if (rgb > 0xffffff || fallback_hue >= 3600 || !out)
        return false;
    int r = rgb >> 16, g = (rgb >> 8) & 255, b = rgb & 255;
    int hi = smax(r, smax(g, b)), lo = smin(r, smin(g, b)), span = hi - lo;
    int hue = (int)fallback_hue;
    if (span) {
        int sector = hi == r ? 0 : hi == g ? 1200 : 2400;
        int diff = hi == r ? g - b : hi == g ? b - r : r - g;
        hue = (sector + (600 * diff + (diff < 0 ? -span / 2 : span / 2)) / span + 3600) % 3600;
    }
    *out = (shore_hsv_t){hue, hi ? (span * 1000 + hi / 2) / hi : 0, (hi * 1000 + 127) / 255};
    return true;
}
static uint32_t channel(shore_hsv_t h, unsigned mix)
{
    /* Keep the full fraction through hue interpolation. The scale is
       1000 (value) x 1000 (saturation) x 600 (one 60-degree sector). */
    uint64_t n = (uint64_t)255 * h.value * (600000u - h.saturation * (600u - mix));
    return (uint32_t)((n + 300000000u) / 600000000u);
}
bool shore_hsv_color(shore_hsv_t h, shore_swatch_t *out)
{
    if (!valid(h) || !out)
        return false;
    unsigned sector = h.hue / 600, t = h.hue % 600;
    uint32_t hi = channel(h, 600), low = channel(h, 0), mid = channel(h, sector % 2 ? 600 - t : t);
    uint32_t r, g, b;
    switch (sector) {
    case 0:
        r = hi;
        g = mid;
        b = low;
        break;
    case 1:
        r = mid;
        g = hi;
        b = low;
        break;
    case 2:
        r = low;
        g = hi;
        b = mid;
        break;
    case 3:
        r = low;
        g = mid;
        b = hi;
        break;
    case 4:
        r = mid;
        g = low;
        b = hi;
        break;
    default:
        r = hi;
        g = low;
        b = mid;
        break;
    }
    *out =
        (shore_swatch_t){(r << 16) | (g << 8) | b, ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)};
    return true;
}
static uint32_t rgb(shore_hsv_t h)
{
    shore_swatch_t sw = {0};
    shore_hsv_color(h, &sw);
    return sw.rgb;
}
static layout_t layout(const shore_picker_t *m)
{
    int w = lv_obj_get_width(m->obj), h = lv_obj_get_height(m->obj), side = smin(w, h);
    bool round = m->cfg.shape == SHORE_ROUND, wide = !round && w * 10 >= h * 13;
    layout_t l = {.wide = wide};
    shore_picker_geometry_t *g = &l.g;
    int left, right, row;
    if (round) {
        int top = (h - side) / 2;
        l.cx = w / 2;
        l.cy = top + side * 12 / 100;
        l.cw = side * 52 / 100;
        l.ch = side * 12 / 100;
        g->center = (lv_point_t){w / 2, top + side * 43 / 100};
        g->radius = side * 23 / 100;
        left = l.cx - side * 27 / 100;
        right = l.cx + side * 27 / 100;
        g->track_start.y = top + side * 73 / 100;
        row = top + side * 855 / 1000;
        g->slot_radius = side * 47 / 1000;
    } else if (wide) {
        int radius = smin(h * 41 / 100, w * 23 / 100);
        int split = 2 * radius + smin(w / 9, h / 6);
        g->center = (lv_point_t){split / 2, h / 2};
        g->radius = radius;
        l.cx = (split + w) / 2;
        l.cy = h * 27 / 100;
        l.cw = (w - split) * 82 / 100;
        l.ch = h * 25 / 100;
        left = l.cx - l.cw * 44 / 100;
        right = l.cx + l.cw * 44 / 100;
        g->track_start.y = h * 54 / 100;
        row = h * 78 / 100;
        g->slot_radius = smin(l.cw / 11, h * 8 / 100);
    } else {
        l.cx = w / 2;
        l.cy = h * 95 / 1000;
        l.cw = w * 71 / 100;
        l.ch = h * 13 / 100;
        g->center = (lv_point_t){w / 2, h * 462 / 1000};
        g->radius = smin(w * 43 / 100, h * 26 / 100);
        left = w * 13 / 100;
        right = w - left;
        g->track_start.y = h * 79 / 100;
        row = h * 92 / 100;
        g->slot_radius = smin(h * 56 / 1000, w * 78 / 1000);
    }
    g->track_start.x = left;
    g->track_end = (lv_point_t){right, g->track_start.y};
    int spread = (right - left) * (round ? 80 : 90) / 100;
    for (int i = 0; i < 4; i++)
        g->slots[i] = (lv_point_t){l.cx + (i * 2 - 3) * spread / 6, row};
    l.knob = bound(g->radius / 11, 4, 19);
    l.thumb = bound(side * (round ? 36 : wide ? 55 : 42) / 1000, 4, 28);
    return l;
}
bool shore_picker_geometry(const shore_picker_t *m, shore_picker_geometry_t *out)
{
    if (!m || !out || lv_obj_get_width(m->obj) < 128 || lv_obj_get_height(m->obj) < 128)
        return false;
    *out = layout(m).g;
    return true;
}
static lv_point_t marker(layout_t l, shore_hsv_t h)
{
    float a = h.hue * 0.001745329252f;
    float r = l.g.radius * h.saturation / 1000.0f;
    return (lv_point_t){l.g.center.x + (int)roundf(cosf(a) * r),
                        l.g.center.y + (int)roundf(sinf(a) * r)};
}
static int thumb_x(layout_t l, shore_hsv_t h)
{
    return l.g.track_start.x + ((l.g.track_end.x - l.g.track_start.x) * h.value + 500) / 1000;
}
static void damage(shore_picker_t *m, int x, int y, int rx, int ry)
{
    lv_area_t obj;
    lv_obj_get_coords(m->obj, &obj);
    x += obj.x1;
    y += obj.y1;
    lv_area_t a = {x - rx - 2, y - ry - 2, x + rx + 2, y + ry + 2};
    lv_obj_invalidate_area(m->obj, &a);
}
static void slot_damage(shore_picker_t *m, int index)
{
    layout_t l = layout(m);
    int r = l.g.slot_radius + bound(l.g.slot_radius / 4, 2, 6);
    damage(m, l.g.slots[index].x, l.g.slots[index].y, r, r);
}
void shore_picker_cancel_touch(shore_picker_t *m)
{
    if (!m)
        return;
    int part = m->contact;
    m->contact = IDLE;
    if (part >= SLOT)
        slot_damage(m, part - SLOT);
}
static bool change(shore_picker_t *m, shore_hsv_t h, bool notify)
{
    shore_hsv_t old = m->cfg.hsv;
    bool moved = old.hue != h.hue || old.saturation != h.saturation;
    if (!moved && old.value == h.value)
        return true;
    layout_t l = layout(m);
    m->cfg.hsv = h;
    if (moved) {
        lv_point_t a = marker(l, old), b = marker(l, h);
        damage(m, a.x, a.y, l.knob, l.knob);
        damage(m, b.x, b.y, l.knob, l.knob);
    }
    damage(m, l.cx, l.cy, l.cw / 2, l.ch / 2);
    damage(m, l.cx, l.g.track_start.y, l.g.track_end.x - l.cx + l.thumb, l.thumb);
    if (notify)
        lv_obj_send_event(m->obj, LV_EVENT_VALUE_CHANGED, NULL);
    return true;
}
bool shore_picker_set(shore_picker_t *m, shore_hsv_t h)
{
    if (!m || !valid(h))
        return false;
    shore_picker_cancel_touch(m);
    return change(m, h, false);
}
bool shore_picker_set_rgb(shore_picker_t *m, uint32_t value)
{
    shore_hsv_t h;
    return m && shore_hsv_from_rgb(value, m->cfg.hsv.hue, &h) && shore_picker_set(m, h);
}
bool shore_picker_store(shore_picker_t *m, unsigned index)
{
    if (!m || index >= 4)
        return false;
    shore_picker_cancel_touch(m);
    uint32_t color = rgb(m->cfg.hsv);
    if (color != m->cfg.slots[index]) {
        m->cfg.slots[index] = color;
        slot_damage(m, index);
    }
    return true;
}
bool shore_picker_recall(shore_picker_t *m, unsigned index)
{
    return m && index < 4 && shore_picker_set_rgb(m, m->cfg.slots[index]);
}
bool shore_picker_read(const shore_picker_t *m, shore_picker_config_t *out)
{
    if (!m || !out)
        return false;
    *out = m->cfg;
    return true;
}
lv_obj_t *shore_picker_object(shore_picker_t *m)
{
    return m ? m->obj : NULL;
}
bool shore_picker_configure(shore_picker_t *m, const shore_picker_config_t *c)
{
    if (!m || !config_valid(c))
        return false;
    m->cfg = *c;
    m->contact = IDLE;
    lv_obj_set_style_bg_color(m->obj, lv_color_hex(shore_skin_colors(&m->skin, c->theme)->panel),
                              0);
    lv_obj_invalidate(m->obj);
    return true;
}

static uint32_t contrast(uint32_t c)
{
    return (c >> 16) * 299 + ((c >> 8) & 255) * 587 + (c & 255) * 114 > 143000 ? 0x07131f
                                                                               : 0xffffff;
}
static const lv_font_t *hexfont(int width, int height)
{
    static const lv_font_t *fonts[] = {&shore_hex40, &shore_hex30, &shore_hex22, &shore_hex16,
                                       &shore_hex12};
    for (int i = 0; i < 4; i++)
        if (fonts[i]->line_height <= height && shore_font_width(fonts[i], "#DDDDDD") <= width)
            return fonts[i];
    return &shore_hex12;
}
static void draw(shore_picker_t *m, lv_event_t *ev)
{
    paint_t p = shore_paint(ev);
    if (p.w < 128 || p.h < 128)
        return;
    layout_t l = layout(m);
    shore_picker_geometry_t g = l.g;
    const shore_colors_t *pal = shore_skin_colors(&m->skin, m->cfg.theme);
    shore_hsv_t h = m->cfg.hsv;
    uint32_t current = rgb(h);
    h.value = 1000;
    uint32_t bright = rgb(h);
    int r = g.radius;
    int x = g.center.x, y = g.center.y;
    int border = bound(r / 24, 2, 8);
    shore_disc(p, x, y, r + border, pal->secondary, 35);
    lv_draw_image_dsc_t image;
    lv_draw_image_dsc_init(&image);
    image.src = &disk;
    image.scale_x = image.scale_y = r * 4;
    image.antialias = true;
    image.pivot.x = image.pivot.y = 0;
    lv_area_t a = {p.x + x - r, p.y + y - r, p.x + x - r + 127, p.y + y - r + 127};
    lv_draw_image(p.layer, &image, &a);
    lv_point_t cursor = marker(l, h);
    shore_disc(p, cursor.x, cursor.y, l.knob, 0x07131f, 235);
    shore_disc(p, cursor.x, cursor.y, l.knob - smax(1, l.knob / 6), 0xffffff, 255);
    shore_disc(p, cursor.x, cursor.y, l.knob - smax(3, l.knob / 3), bright, 255);

    char hex[8];
    snprintf(hex, sizeof hex, "#%06X", (unsigned)(current & 0xffffff));
    int cr = bound(l.ch / 3, 5, 32);
    shore_box(p, l.cx - l.cw / 2 - 1, l.cy - l.ch / 2 - 1, l.cw + 2, l.ch + 2, cr + 1,
              pal->secondary, 70);
    shore_box(p, l.cx - l.cw / 2, l.cy - l.ch / 2, l.cw, l.ch, cr, current, 255);
    shore_font_label(p, l.cx, l.cy, hexfont(l.cw - 6, l.ch * 3 / 4), 0, contrast(current), hex);

    int x1 = g.track_start.x, x2 = g.track_end.x;
    y = g.track_start.y;
    int b = smax(2, l.thumb * 3 / 5);
    shore_box(p, x1 - b - 1, y - b - 1, x2 - x1 + 2 * b + 3, 2 * b + 3, b + 1, pal->secondary, 72);
    lv_draw_rect_dsc_t d;
    lv_draw_rect_dsc_init(&d);
    d.radius = b;
    d.bg_opa = LV_OPA_COVER;
    d.bg_grad.dir = LV_GRAD_DIR_HOR;
    d.bg_grad.stops_count = 2;
    d.bg_grad.stops[0].color = lv_color_hex(0);
    d.bg_grad.stops[0].opa = 255;
    d.bg_grad.stops[0].frac = 0;
    d.bg_grad.stops[1].color = lv_color_hex(bright);
    d.bg_grad.stops[1].opa = 255;
    d.bg_grad.stops[1].frac = 255;
    a = (lv_area_t){p.x + x1 - b, p.y + y - b, p.x + x2 + b, p.y + y + b};
    lv_draw_rect(p.layer, &d, &a);
    x = thumb_x(l, m->cfg.hsv);
    shore_disc(p, x, y, l.thumb, 0x07131f, 255);
    shore_disc(p, x, y, l.thumb - smax(1, l.thumb / 7), 0xffffff, 255);
    shore_disc(p, x, y, l.thumb - smax(3, l.thumb / 3), current, 255);
    for (int i = 0; i < 4; i++) {
        lv_point_t at = g.slots[i];
        bool held = m->contact == SLOT + i;
        int t = bound(g.slot_radius / 4, 2, 6);
        if (held)
            shore_disc(p, at.x, at.y, g.slot_radius + t, pal->text, 255);
        shore_disc(p, at.x, at.y, g.slot_radius + 1, pal->secondary, 90);
        shore_disc(p, at.x, at.y, g.slot_radius, m->cfg.slots[i], 255);
    }
}
static int hit(layout_t l, int x, int y)
{
    shore_picker_geometry_t g = l.g;
    int dx = x - g.center.x, dy = y - g.center.y;
    int r = g.radius + smax(2, l.knob / 2);
    if (dx * dx + dy * dy <= r * r)
        return DISK;
    if (x >= g.track_start.x - l.thumb * 2 && x <= g.track_end.x + l.thumb * 2 &&
        abs(y - g.track_start.y) <= l.thumb * 3 / 2)
        return TRACK;
    int extra = smax(2, g.slot_radius / 4);
    r = smin(g.slot_radius + extra, (g.slots[1].x - g.slots[0].x) / 2);
    for (int i = 0; i < 4; i++) {
        dx = x - g.slots[i].x;
        dy = y - g.slots[i].y;
        if (dx * dx + dy * dy <= r * r)
            return SLOT + i;
    }
    return IDLE;
}
static void pointer(shore_picker_t *m, lv_event_t *ev)
{
    lv_indev_t *dev = lv_event_get_indev(ev);
    if (!dev || lv_indev_get_type(dev) != LV_INDEV_TYPE_POINTER || lv_obj_get_width(m->obj) < 128 ||
        lv_obj_get_height(m->obj) < 128)
        return;
    lv_point_t pt;
    lv_area_t bounds;
    lv_obj_get_coords(m->obj, &bounds);
    lv_indev_get_point(dev, &pt);
    int x = pt.x - bounds.x1, y = pt.y - bounds.y1;
    layout_t l = layout(m);
    shore_picker_geometry_t g = l.g;
    lv_event_code_t code = lv_event_get_code(ev);
    if (code == LV_EVENT_PRESSED) {
        m->contact = hit(l, x, y);
        m->since = lv_tick_get();
        if (m->contact >= SLOT)
            slot_damage(m, m->contact - SLOT);
    }
    int part = m->contact;
    if (part == IDLE)
        return;
    bool up = code == LV_EVENT_RELEASED;
    if (part >= SLOT && hit(l, x, y) != part) {
        shore_picker_cancel_touch(m);
        return;
    }
    if (up)
        shore_picker_cancel_touch(m);
    shore_hsv_t h = m->cfg.hsv;
    if (part == DISK) {
        int dx = x - g.center.x, dy = y - g.center.y;
        if (dx != 0 || dy != 0) {
            int angle = (int)roundf(atan2f(dy, dx) * 572.95779513f);
            h.hue = (angle + 3600) % 3600;
        }
        h.saturation =
            bound((int)roundf(sqrtf((float)dx * dx + (float)dy * dy) * 1000 / g.radius), 0, 1000);
    } else if (part == TRACK) {
        int len = g.track_end.x - g.track_start.x;
        h.value = (bound(x - g.track_start.x, 0, len) * 1000 + len / 2) / len;
    } else {
        if (!up)
            return;
        unsigned index = part - SLOT;
        if (lv_tick_elaps(m->since) >= 650) {
            if (m->cfg.slots[index] != rgb(h)) {
                shore_picker_store(m, index);
                lv_obj_send_event(m->obj, LV_EVENT_READY, &index);
            }
            return;
        }
        shore_hsv_from_rgb(m->cfg.slots[index], h.hue, &h);
    }
    change(m, h, true);
}
static void key(shore_picker_t *m, uint32_t k)
{
    shore_hsv_t h = m->cfg.hsv;
    if (k == LV_KEY_LEFT || k == LV_KEY_RIGHT)
        h.hue = (h.hue + (k == LV_KEY_LEFT ? 3590 : 10)) % 3600;
    else if (k == LV_KEY_UP || k == LV_KEY_DOWN)
        h.value = bound((int)h.value + (k == LV_KEY_UP ? 10 : -10), 0, 1000);
    else if (k == '+' || k == '-')
        h.saturation = bound((int)h.saturation + (k == '+' ? 10 : -10), 0, 1000);
    else if (k >= '1' && k <= '4')
        shore_hsv_from_rgb(m->cfg.slots[k - '1'], h.hue, &h);
    else
        return;
    shore_picker_cancel_touch(m);
    change(m, h, true);
}
static void event(lv_event_t *ev)
{
    shore_picker_t *m = lv_event_get_user_data(ev);
    switch (lv_event_get_code(ev)) {
    case LV_EVENT_DRAW_MAIN:
        draw(m, ev);
        break;
    case LV_EVENT_SIZE_CHANGED:
    case LV_EVENT_PRESS_LOST:
        shore_picker_cancel_touch(m);
        break;
    case LV_EVENT_PRESSED:
    case LV_EVENT_PRESSING:
    case LV_EVENT_RELEASED:
        pointer(m, ev);
        break;
    case LV_EVENT_KEY:
        key(m, lv_event_get_key(ev));
        break;
    case LV_EVENT_DELETE:
        free(m);
        break;
    default:
        break;
    }
}
shore_picker_t *shore_picker_create(lv_obj_t *parent, const shore_picker_config_t *config)
{
    shore_picker_config_t c = SHORE_PICKER_DEFAULT;
    if (config)
        c = *config;
    if (!parent || !config_valid(&c))
        return NULL;
    shore_picker_t *m = calloc(1, sizeof *m);
    if (!m)
        return NULL;
    m->obj = shore_base(parent);
    if (!m->obj) {
        free(m);
        return NULL;
    }
    lv_obj_add_event_cb(m->obj, event, LV_EVENT_ALL, m);
    lv_obj_set_style_bg_opa(m->obj, LV_OPA_COVER, 0);
    shore_picker_configure(m, &c);
    return m;
}

bool shore_picker_palette(shore_picker_t *m, const shore_palette_t *p)
{
    if (!m || !shore_skin_set(&m->skin, m->obj, m->cfg.theme, p))
        return false;
    return true;
}
