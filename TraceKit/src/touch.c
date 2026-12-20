// SPDX-License-Identifier: MIT
#include "shore_touch.h"

static int64_t magnitude(int64_t a)
{
    return a < 0 ? -a : a;
}
static int64_t divide_nearest(int64_t n, int64_t d)
{
    if (d < 0) {
        d = -d;
        n = -n;
    }
    return (n + (n < 0 ? -d / 2 : d / 2)) / d;
}
static int tolerance(int w, int h)
{
    int t = (w < h ? w : h) / 30;
    return t < 5 ? 5 : t > 20 ? 20 : t;
}
bool shore_touch_target(unsigned w, unsigned h, bool round, unsigned i, shore_xy_t *out)
{
    if (!out || i >= 5 || w < 128 || h < 128 || w > 4096 || h > 4096 || (round && w != h))
        return false;
    unsigned pad = round ? 25 : 16, x = (w * pad + 50) / 100, y = (h * pad + 50) / 100;
    if (i == 4) {
        x = (w * 65 + 50) / 100;
        y = (h * 43 + 50) / 100;
    } else {
        if (i == 1 || i == 2)
            x = w - 1 - x;
        if (i >= 2)
            y = h - 1 - y;
    }
    *out = (shore_xy_t){(uint16_t)x, (uint16_t)y};
    return true;
}

/* The raw basis vectors are twice the difference of opposite edge
 * midpoints. Center both axes before inversion to keep the 1/2 pixel
 * center exact. Bounds above keep the intermediates below 2^51. */
static void project(const shore_touch_map_t *m, shore_xy_t p, int64_t *x, int64_t *y)
{
    int64_t u = 4 * (int64_t)p.x - m->sx, v = 4 * (int64_t)p.y - m->sy;
    *x = divide_nearest((m->width - 1) * m->det + (u * m->vy - v * m->vx) * m->span_x, 2 * m->det);
    *y = divide_nearest((m->height - 1) * m->det + (v * m->hx - u * m->hy) * m->span_y, 2 * m->det);
}
shore_fit_t shore_touch_fit(const shore_touch_profile_t *p, shore_touch_map_t *out)
{
    shore_xy_t targets[5];
    if (!p || !out)
        return SHORE_FIT_INVALID;
    for (int i = 0; i < 5; i++)
        if (!shore_touch_target(p->width, p->height, p->round, i, &targets[i]))
            return SHORE_FIT_INVALID;
    const shore_xy_t *a = p->raw;
    shore_touch_map_t m = {.width = p->width,
                           .height = p->height,
                           .round = p->round,
                           .span_x = targets[2].x - targets[0].x,
                           .span_y = targets[2].y - targets[0].y,
                           .hx = a[1].x + a[2].x - a[0].x - a[3].x,
                           .hy = a[1].y + a[2].y - a[0].y - a[3].y,
                           .vx = a[2].x + a[3].x - a[0].x - a[1].x,
                           .vy = a[2].y + a[3].y - a[0].y - a[1].y,
                           .sx = a[0].x + a[1].x + a[2].x + a[3].x,
                           .sy = a[0].y + a[1].y + a[2].y + a[3].y};
    m.det = (int64_t)m.hx * m.vy - (int64_t)m.hy * m.vx;
    int64_t h = magnitude(m.hx) + magnitude(m.hy), v = magnitude(m.vx) + magnitude(m.vy);
    if (h < 32 || v < 32 || 6 * magnitude(m.det) < h * v)
        return SHORE_FIT_DEGENERATE;
    int tol = tolerance(p->width, p->height);
    for (int i = 0; i < 5; i++) {
        int64_t x, y;
        project(&m, a[i], &x, &y);
        int64_t dx = magnitude(x - targets[i].x), dy = magnitude(y - targets[i].y);
        int64_t error = dx > dy ? dx : dy;
        if (error > tol)
            return i == 4 ? SHORE_FIT_CHECK : SHORE_FIT_CORNERS;
        if (i == 4)
            m.error_px = (uint16_t)error;
    }
    *out = m;
    return SHORE_FIT_OK;
}
bool shore_touch_map(const shore_touch_map_t *m, shore_xy_t p, shore_xy_t *out)
{
    if (!m || !out || !m->det)
        return false;
    int64_t x, y;
    project(m, p, &x, &y);
    int w = m->width, h = m->height, t = tolerance(w, h);
    if (x < -t || x >= w + t || y < -t || y >= h + t)
        return false;
    if (x < 0)
        x = 0;
    if (x >= w)
        x = w - 1;
    if (y < 0)
        y = 0;
    if (y >= h)
        y = h - 1;
    if (m->round) {
        int64_t dx = 2 * x - (w - 1), dy = 2 * y - (h - 1);
        if (dx * dx + dy * dy > (int64_t)w * w)
            return false;
    }
    *out = (shore_xy_t){(uint16_t)x, (uint16_t)y};
    return true;
}
