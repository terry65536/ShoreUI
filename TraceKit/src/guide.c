// SPDX-License-Identifier: MIT
#include "shore_guide.h"

enum { NONE, START, STOP, SAMPLE, IGNORE };

bool shore_guide_long(unsigned step)
{
    /* Two of each intent per four trials. Labels are fixed before capture. */
    static const bool plan[SHORE_GUIDE_COUNT] = {false, true, true,  false, true, false,
                                                 false, true, false, true,  true, false};
    return step < SHORE_GUIDE_COUNT && plan[step];
}

bool shore_guide_init(shore_guide_t *g, unsigned w, unsigned h, bool round, unsigned dead,
                      unsigned jump, int cx, int cy, int radius)
{
    if (!g || radius < 1 || radius > 512 || cx < radius || cy < radius || cx > 1024 || cy > 1024 ||
        (unsigned)(cx + radius) >= w || (unsigned)(cy + radius) >= h ||
        !shore_trace_init(&g->trace, w, h, round, dead, jump))
        return false;
    shore_filter_config_t cfg = {dead, jump};
    if (!shore_touch_filter_init(&g->filter, &cfg))
        return false;
    g->completed = g->contact = 0;
    g->phase = SHORE_GUIDE_IDLE;
    g->retry = false;
    g->cx = cx;
    g->cy = cy;
    g->radius = radius;
    int s = w < h ? (int)w : (int)h;
    g->stop_x = (int)w / 2;
    g->stop_y = (int)h * 84 / 100;
    g->stop_h = s < 170 ? 22 : s < 250 ? 28 : 36;
    g->stop_w = g->stop_h * 2 + 6;
    return cy + radius < g->stop_y - g->stop_h / 2;
}
static bool button(const shore_guide_t *g, int x, int y)
{
    return x >= g->stop_x - g->stop_w / 2 && x < g->stop_x + g->stop_w / 2 &&
           y >= g->stop_y - g->stop_h / 2 && y < g->stop_y + g->stop_h / 2;
}
static bool circle(const shore_guide_t *g, int x, int y)
{
    int dx = x - g->cx, dy = y - g->cy;
    return dx * dx + dy * dy <= g->radius * g->radius;
}
bool shore_guide_pressed(const shore_guide_t *g)
{
    return g && (g->contact == SAMPLE || g->contact == START);
}
void shore_guide_abort(shore_guide_t *g)
{
    if (!g || g->phase >= SHORE_GUIDE_DONE)
        return;
    if (g->phase == SHORE_GUIDE_READY && g->contact == SAMPLE) {
        shore_trace_abort(&g->trace);
        shore_touch_filter_reset(&g->filter);
        g->retry = true;
    }
    g->contact = IGNORE;
}
void shore_guide_press(shore_guide_t *g, uint32_t now, int x, int y)
{
    if (!g || g->phase >= SHORE_GUIDE_DONE || g->contact == IGNORE)
        return;
    /* A finger already down when writing finishes cannot start a new trace. */
    if (g->phase == SHORE_GUIDE_WRITING) {
        g->contact = IGNORE;
        return;
    }
    if ((unsigned)x >= g->trace.width || (unsigned)y >= g->trace.height) {
        shore_guide_abort(g);
        return;
    }
    int dx = 2 * x + 1 - g->trace.width, dy = 2 * y + 1 - g->trace.height;
    if (g->trace.round && dx * dx + dy * dy > g->trace.width * g->trace.width) {
        shore_guide_abort(g);
        return;
    }
    if (g->contact == NONE) {
        if (button(g, x, y))
            g->contact = STOP;
        else if (circle(g, x, y))
            g->contact = g->phase == SHORE_GUIDE_IDLE ? START : SAMPLE;
        else {
            g->contact = IGNORE;
            g->retry = g->phase == SHORE_GUIDE_READY;
        }
    }
    if ((g->contact == STOP && !button(g, x, y)) || (g->contact == START && !circle(g, x, y)))
        g->contact = IGNORE;
    if (g->contact != SAMPLE)
        return;
    g->retry = false;
    shore_trace_press(&g->trace, now, x, y);
    if (g->trace.discarded) {
        shore_guide_abort(g);
        return;
    }
    shore_xy_t stable;
    shore_touch_filter_push(&g->filter, (shore_xy_t){(uint16_t)x, (uint16_t)y}, &stable);
}
bool shore_guide_stop(shore_guide_t *g)
{
    if (!g || (g->phase != SHORE_GUIDE_IDLE && g->phase != SHORE_GUIDE_READY))
        return false;
    g->phase = SHORE_GUIDE_STOPPED;
    g->contact = NONE;
    shore_trace_abort(&g->trace);
    return true;
}
bool shore_guide_release(shore_guide_t *g, uint32_t now)
{
    if (!g || g->phase >= SHORE_GUIDE_DONE)
        return false;
    unsigned action = g->contact;
    g->contact = NONE;
    if (action == STOP)
        return shore_guide_stop(g);
    if (action == START)
        g->phase = SHORE_GUIDE_READY;
    if (g->phase != SHORE_GUIDE_READY || action == NONE)
        return false;
    if (action != SAMPLE) {
        if (g->trace.discarded)
            shore_trace_release(&g->trace, now, false);
        return false;
    }
    bool cancelled = !shore_touch_filter_finish(&g->filter);
    if (!shore_trace_release(&g->trace, now, cancelled)) {
        g->retry = true;
        return false;
    }
    g->phase = SHORE_GUIDE_WRITING;
    return true;
}
bool shore_guide_write(const shore_guide_t *g, shore_trace_line_t sink, void *ctx)
{
    if (!g || g->phase != SHORE_GUIDE_WRITING || !sink)
        return false;
    return shore_trace_write_marked(&g->trace, sink, ctx, g->completed + 1,
                                    shore_guide_long(g->completed),
                                    g->completed >= SHORE_GUIDE_FIT);
}
void shore_guide_ack(shore_guide_t *g, bool ok)
{
    if (!g || g->phase != SHORE_GUIDE_WRITING)
        return;
    if (!ok) {
        g->phase = SHORE_GUIDE_FAILED;
        return;
    }
    if (++g->completed == SHORE_GUIDE_COUNT) {
        g->phase = SHORE_GUIDE_DONE;
        return;
    }
    shore_trace_t *t = &g->trace;
    shore_trace_init(t, t->width, t->height, t->round, t->dead, t->jump);
    g->phase = SHORE_GUIDE_READY;
}
