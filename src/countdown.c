// SPDX-License-Identifier: MIT
#include "internal.h"
#include "shore_countdown.h"
#include <stdlib.h>

enum { NONE, RESET, TOGGLE, ADD, DIAL };
struct shore_countdown {
    lv_obj_t *obj;
    lv_timer_t *timer;
    shore_skin_t skin;
    shore_theme_t theme;
    shore_countdown_state_t state;
    uint32_t last;
    void *owner;
    void (*refresh)(void *owner, bool done);
    int contact;
    bool round;
};

void shore_countdown_bind(shore_countdown_t *m, void *owner, void (*refresh)(void *, bool))
{
    m->owner = owner;
    m->refresh = refresh;
}

static void update_readout(shore_countdown_t *m)
{
    lv_obj_invalidate(m->obj);
    if (m->refresh)
        m->refresh(m->owner, m->state.phase == SHORE_CD_DONE);
}

lv_obj_t *shore_countdown_object(shore_countdown_t *m)
{
    return m ? m->obj : NULL;
}

bool shore_countdown_read(const shore_countdown_t *m, shore_countdown_state_t *out)
{
    if (!m || !out)
        return false;
    *out = m->state;
    return true;
}

bool shore_countdown_palette(shore_countdown_t *m, const shore_palette_t *palette)
{
    return m && shore_skin_set(&m->skin, m->obj, m->theme, palette);
}

void shore_countdown_theme(shore_countdown_t *m, shore_theme_t theme)
{
    if (m && (unsigned)theme <= SHORE_OLED) {
        m->theme = theme;
        shore_countdown_palette(m, NULL);
    }
}

void shore_countdown_cancel_touch(shore_countdown_t *m)
{
    if (m && m->contact) {
        m->contact = NONE;
        m->state.preview = 0;
        lv_obj_invalidate(m->obj);
    }
}

static unsigned display_seconds(uint32_t ms)
{
    return (ms + 999) / 1000;
}

/* Return false after READY. The application may delete the widget or
 * start a new session synchronously in the event handler. */
static bool advance(shore_countdown_t *m)
{
    shore_countdown_state_t *s = &m->state;
    if (s->phase != SHORE_CD_RUNNING)
        return true;
    uint32_t now = lv_tick_get();
    uint32_t delta = now - m->last;
    m->last = now;
    if (delta >= s->remaining_ms) {
        lv_timer_pause(m->timer);
        s->remaining_ms = 0;
        s->phase = SHORE_CD_DONE;
        shore_countdown_cancel_touch(m);
        update_readout(m);
        lv_obj_send_event(m->obj, LV_EVENT_READY, NULL);
        return false;
    }
    unsigned before = display_seconds(s->remaining_ms);
    s->remaining_ms -= delta;
    if (before != display_seconds(s->remaining_ms))
        update_readout(m);
    return true;
}

static void tick(lv_timer_t *timer)
{
    advance(lv_timer_get_user_data(timer));
}

bool shore_countdown_set(shore_countdown_t *m, unsigned seconds)
{
    if (!m || !seconds || seconds > 3600)
        return false;
    lv_timer_pause(m->timer);
    shore_countdown_cancel_touch(m);
    m->state = (shore_countdown_state_t){.seconds = seconds, .remaining_ms = seconds * 1000};
    update_readout(m);
    return true;
}

bool shore_countdown_action(shore_countdown_t *m, shore_countdown_action_t action)
{
    if (!m || (unsigned)action > SHORE_CD_ADD_MINUTE)
        return false;
    shore_countdown_cancel_touch(m);
    if (action != SHORE_CD_RESET && !advance(m))
        return false;
    shore_countdown_state_t *s = &m->state;
    if (action == SHORE_CD_RESET) {
        shore_countdown_set(m, s->seconds);
    } else if (action == SHORE_CD_ADD_MINUTE) {
        if (s->seconds == 3600)
            return false;
        int add = smin(60, 3600 - s->seconds);
        s->seconds += add;
        if (s->phase == SHORE_CD_DONE)
            shore_countdown_set(m, s->seconds);
        else
            s->remaining_ms += add * 1000;
    } else if (s->phase == SHORE_CD_RUNNING) {
        lv_timer_pause(m->timer);
        s->phase = SHORE_CD_PAUSED;
    } else {
        if (s->phase == SHORE_CD_DONE)
            s->remaining_ms = 1000u * s->seconds;
        s->phase = SHORE_CD_RUNNING;
        m->last = lv_tick_get();
        lv_timer_reset(m->timer);
        lv_timer_resume(m->timer);
    }
    update_readout(m);
    lv_obj_send_event(m->obj, LV_EVENT_VALUE_CHANGED, NULL);
    return true;
}

typedef struct {
    shore_countdown_geometry_t g;
    int w, h, pitch, key, time_x, time_y, font, max_width;
    bool wide;
} layout_t;

static layout_t layout(const shore_countdown_t *m)
{
    int w = lv_obj_get_width(m->obj), h = lv_obj_get_height(m->obj);
    int side = smin(w, h);
    layout_t l = {.w = w, .h = h};
    l.wide = !m->round && 2 * w >= 3 * h;
    bool tall = !m->round && 10 * h >= 14 * w;
    int r = side * 41 / 100;
    int cx = w / 2, cy = h / 2 - side / 64;
    int bx = cx, by = cy + r * 61 / 100;
    l.pitch = smax(31, r * 58 / 100);
    l.key = smax(12, r / 4);
    if (l.wide) {
        cx = w * 27 / 100;
        cy = h / 2;
        r = smin(h * 41 / 100, w * 22 / 100);
        bx = w * 74 / 100;
        by = h * 70 / 100;
        l.pitch = smin(w * 15 / 100, h * 36 / 100);
        l.key = smin(l.pitch * 43 / 100, h * 14 / 100);
    } else if (tall) {
        cy = h / 3;
        r = smin(w * 42 / 100, h * 27 / 100);
        by = h * 79 / 100;
        l.pitch = w * 30 / 100;
        l.key = l.pitch * 43 / 100;
    }
    l.g.center = (lv_point_t){cx, cy};
    l.g.radius = r;
    l.g.start = l.wide || tall ? 124 : 165;
    l.g.span = 2 * (270 - l.g.start);
    for (int i = 0; i < 3; ++i)
        l.g.buttons[i] = (lv_point_t){bx + (i - 1) * l.pitch, by};
    l.time_x = l.wide ? bx : cx;
    l.time_y = l.wide ? h * 36 / 100 : cy + r / 22;
    l.font = l.wide ? h * 30 / 100 : r * 49 / 100;
    l.max_width = l.wide ? w * 44 / 100 : r * 148 / 100;
    return l;
}

bool shore_countdown_geometry(const shore_countdown_t *m, shore_countdown_geometry_t *out)
{
    if (!m || !out)
        return false;
    layout_t l = layout(m);
    if (smin(l.w, l.h) < 128)
        return false;
    *out = l.g;
    return true;
}

static int offset(int r, int a)
{
    int n = r * lv_trigo_sin(a);
    return (n + (n < 0 ? -16384 : 16384)) / 32768;
}

static void arc(paint_t p, int x, int y, int r, int width, int a, int b, uint32_t color, int opa)
{
    if (b <= a)
        return;
    lv_draw_arc_dsc_t d;
    lv_draw_arc_dsc_init(&d);
    d.center = (lv_point_t){p.x + x, p.y + y};
    d.radius = r + width / 2;
    d.width = width;
    d.start_angle = a;
    d.end_angle = b;
    d.rounded = 1;
    d.color = lv_color_hex(color);
    d.opa = opa;
    lv_draw_arc(p.layer, &d);
}

static void horizon(paint_t p, const shore_colors_t *c, int x, int y, int r, bool done)
{
    int t = smax(1, r / 8);
    int half = r * 7 / 4;
    shore_disc(p, x, y - r / 5, r, c->marker, 255);
    shore_box(p, x - r - 1, y, 2 * r + 3, r + 1, 0, c->panel, 255);
    shore_box(p, x - half, y + t, 2 * half, t, t, c->line, 255);
    shore_box(p, x - r, y + 4 * t, 2 * r, t, t, c->line, 196);
    shore_box(p, x - r / 2, y + 7 * t, r, t, t, c->line, 148);
    if (done || r >= 16) {
        for (int i = 0; i < 5; ++i) {
            int angle = 200 + i * 35;
            shore_disc(p, x + offset(half, angle + 90), y + offset(half, angle), t,
                       c->marker, 255);
        }
    }
}

static void buttons(paint_t p, const shore_colors_t *c, layout_t l, const shore_countdown_t *m)
{
    for (int i = 0; i < 3; ++i) {
        lv_point_t b = l.g.buttons[i];
        int x = b.x, y = b.y, r = i == 1 ? l.key : l.key * 4 / 5;
        bool pressed = m->contact == RESET + i;
        uint32_t ink = (pressed || i == 1) ? c->panel : c->text;
        if (i == 2 && m->state.seconds == 3600)
            ink = c->secondary;
        shore_disc(p, x, y, r, pressed ? c->marker : i == 1 ? c->line : c->text,
                   pressed || i == 1 ? 255 : 30);
        int k = r * 43 / 100, t = smax(2, r / 7);
        if (i == 0) {
            arc(p, x, y, k, t, 225, 520, ink, 255);
            int a = x - k * 3 / 4, b0 = y - k * 3 / 4;
            shore_box(p, a, b0 - k / 2, t, k / 2 + t, 0, ink, 255);
            shore_box(p, a, b0, k / 2 + t, t, 0, ink, 255);
        } else if (i == 2) {
            shore_box(p, x - k, y - t / 2, 2 * k, t, t, ink, 255);
            shore_box(p, x - t / 2, y - k, t, 2 * k, t, ink, 255);
        } else if (m->state.phase == SHORE_CD_RUNNING) {
            for (int j = -1; j <= 1; j += 2)
                shore_box(p, x + j * k / 2 - t / 2, y - k, t, 2 * k, t, ink, 255);
        } else {
            for (int j = 0; j < 2 * k; ++j) {
                int half = k - j / 2;
                shore_box(p, x - k * 2 / 3 + j, y - half, 1, 2 * half, 0, ink, 255);
            }
        }
    }
}

static void draw(shore_countdown_t *m, lv_event_t *e)
{
    layout_t l = layout(m);
    if (smin(l.w, l.h) < 128)
        return;
    const shore_colors_t *c = shore_skin_colors(&m->skin, m->theme);
    paint_t p = shore_paint(e);
    shore_countdown_state_t s = m->state;
    int r = l.g.radius, x = l.g.center.x, y = l.g.center.y;
    int a = l.g.start, span = l.g.span;
    int sec = s.preview ? s.preview : display_seconds(s.remaining_ms);
    bool edit = s.preview || s.phase == SHORE_CD_IDLE;
    bool done = !edit && s.phase == SHORE_CD_DONE;
    int total = edit ? 3600 : s.seconds;
    int end = a + (span * sec + total / 2) / total;
    int t = smax(4, r / 13);
    uint32_t accent = done || (!edit && s.phase == SHORE_CD_PAUSED) ? c->marker : c->line;
    arc(p, x, y, r, t, a, a + span, c->text, 40);
    arc(p, x, y, r, t, a, done ? a + span : end, accent, 255);
    for (int i = 0; i <= 12; ++i) {
        int angle = a + (span * i + 6) / 12;
        int dist = r - t * 2;
        shore_disc(p, x + offset(dist, angle + 90), y + offset(dist, angle),
                   smax(1, t / (i % 3 ? 5 : 3)), c->secondary, i % 3 ? 135 : 255);
    }
    if (!done) {
        int dx = x + offset(r, end + 90), dy = y + offset(r, end);
        shore_disc(p, dx, dy, t + 2, c->panel, 255);
        shore_disc(p, dx, dy, t, s.preview ? c->text : c->marker, 255);
    }
    horizon(p, c, x, l.wide ? y + r / 18 : y - r * 43 / 100,
            l.wide ? r * 36 / 100 : r * 15 / 100, done);
    char text[] = "00:00";
    text[0] += sec / 600;
    text[1] += sec / 60 % 10;
    text[3] += sec % 60 / 10;
    text[4] += sec % 10;
    int size = smin(92, l.font);
    while (size > 12 && shore_twidth(size, "00:00") > l.max_width)
        --size;
    shore_label(p, l.time_x, l.time_y, size, 0, done || s.preview ? c->marker : c->text, text);
    buttons(p, c, l, m);
}

static int dial_angle(layout_t l, int dx, int dy)
{
    if (!dx && !dy)
        return -l.g.start; /* Undefined angle. Cancel a drag through the origin. */
    int angle = lv_atan2(dy, dx);
    return (angle < 90 ? angle + 360 : angle) - l.g.start;
}

static int hit(layout_t l, int x, int y)
{
    for (int i = 0; i < 3; ++i) {
        lv_point_t b = l.g.buttons[i];
        int delta = smax(abs(x - b.x), abs(y - b.y));
        if (2 * delta < l.pitch)
            return RESET + i;
    }
    return NONE;
}

static void input(shore_countdown_t *m, lv_event_t *e)
{
    lv_indev_t *d = lv_event_get_indev(e);
    if (!d || lv_indev_get_type(d) != LV_INDEV_TYPE_POINTER)
        return;
    layout_t l = layout(m);
    if (smin(l.w, l.h) < 128)
        return;
    lv_point_t pt;
    lv_area_t a;
    lv_indev_get_point(d, &pt);
    lv_obj_get_coords(m->obj, &a);
    int x = pt.x - a.x1, y = pt.y - a.y1;
    int dx = x - l.g.center.x, dy = y - l.g.center.y;
    int r = l.g.radius, dist = dx * dx + dy * dy;
    int rx = x - l.w / 2, ry = y - l.h / 2, outer = smin(l.w, l.h) / 2;
    if (x < 0 || y < 0 || x >= l.w || y >= l.h ||
        (m->round && rx * rx + ry * ry > outer * outer)) {
        shore_countdown_cancel_touch(m);
        return;
    }
    lv_event_code_t code = lv_event_get_code(e);
    shore_countdown_state_t *s = &m->state;
    if (code == LV_EVENT_PRESSED) {
        m->contact = hit(l, x, y);
        if (!m->contact && (s->phase == SHORE_CD_IDLE || s->phase == SHORE_CD_DONE) &&
            dist >= r * r / 2 && dist <= r * r * 3 / 2) {
            int angle = dial_angle(l, dx, dy);
            if (angle >= -6 && angle <= l.g.span + 6)
                m->contact = DIAL;
        }
        if (m->contact)
            lv_obj_invalidate(m->obj);
    }
    if (!m->contact)
        return;
    if (m->contact == DIAL) {
        int angle = dial_angle(l, dx, dy);
        if (dist < r * r / 3 || angle < -12 || angle > l.g.span + 12) {
            shore_countdown_cancel_touch(m);
            return;
        }
        int minutes = bound((angle * 60 + l.g.span / 2) / l.g.span, 1, 60);
        if (s->preview != minutes * 60) {
            s->preview = minutes * 60;
            lv_obj_invalidate(m->obj);
        }
        if (code == LV_EVENT_RELEASED) {
            shore_countdown_set(m, s->preview);
            lv_obj_send_event(m->obj, LV_EVENT_VALUE_CHANGED, NULL);
        }
    } else if (hit(l, x, y) != m->contact) {
        shore_countdown_cancel_touch(m);
    } else if (code == LV_EVENT_RELEASED) {
        shore_countdown_action(m, (shore_countdown_action_t)(m->contact - RESET));
    }
}

static void countdown_event(lv_event_t *e)
{
    shore_countdown_t *m = lv_event_get_user_data(e);
    switch (lv_event_get_code(e)) {
    case LV_EVENT_DELETE:
        lv_timer_delete(m->timer);
        free(m);
        break;
    case LV_EVENT_PRESS_LOST:
    case LV_EVENT_SIZE_CHANGED:
        shore_countdown_cancel_touch(m);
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

shore_countdown_t *shore_countdown_create(lv_obj_t *parent, const shore_countdown_config_t *cfg)
{
    shore_countdown_config_t c = SHORE_COUNTDOWN_DEFAULT;
    if (cfg)
        c = *cfg;
    if (!parent || (unsigned)c.shape > SHORE_ROUND || (unsigned)c.theme > SHORE_OLED ||
        !c.seconds || c.seconds > 3600)
        return NULL;
    shore_countdown_t *m = calloc(1, sizeof *m);
    if (!m)
        return NULL;
    m->obj = shore_base(parent);
    if (!m->obj) {
        free(m);
        return NULL;
    }
    m->timer = lv_timer_create(tick, 50, m);
    if (!m->timer) {
        lv_obj_delete(m->obj);
        free(m);
        return NULL;
    }
    m->round = c.shape == SHORE_ROUND;
    shore_countdown_set(m, c.seconds);
    lv_obj_add_event_cb(m->obj, countdown_event, LV_EVENT_ALL, m);
    lv_obj_set_style_bg_opa(m->obj, LV_OPA_COVER, 0);
    shore_countdown_theme(m, c.theme);
    return m;
}
