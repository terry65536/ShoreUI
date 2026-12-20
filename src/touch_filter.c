// SPDX-License-Identifier: MIT
#include "shore_touch_filter.h"

bool shore_touch_filter_init(shore_touch_filter_t *f, const shore_filter_config_t *config)
{
    shore_filter_config_t c = SHORE_FILTER_DEFAULT;
    if (config)
        c = *config;
    if (!f || c.dead_px > 12 || c.jump_px > 4095 || (c.jump_px && c.jump_px <= c.dead_px))
        return false;
    *f = (shore_touch_filter_t){.config = c};
    return true;
}

void shore_touch_filter_reset(shore_touch_filter_t *f)
{
    if (f)
        *f = (shore_touch_filter_t){.config = f->config};
}

bool shore_touch_filter_finish(shore_touch_filter_t *f)
{
    bool valid = f && !f->pending;
    shore_touch_filter_reset(f);
    return valid;
}

/* Square radii keep thresholds exact on both axes. */
static unsigned distance(shore_xy_t a, shore_xy_t b)
{
    unsigned dx = a.x > b.x ? a.x - b.x : b.x - a.x;
    unsigned dy = a.y > b.y ? a.y - b.y : b.y - a.y;
    return dx > dy ? dx : dy;
}

/* Two samples beyond the jump threshold and within 45 degrees of the
 * same direction are evidence of a fast drag. Use 64 bits for uint16
 * extremes. Only the second, current point is ever delivered. */
static bool consistent(shore_xy_t from, shore_xy_t first, shore_xy_t second)
{
    int64_t ux = (int32_t)first.x - from.x, uy = (int32_t)first.y - from.y;
    int64_t vx = (int32_t)second.x - from.x, vy = (int32_t)second.y - from.y;
    int64_t dot = ux * vx + uy * vy, cross = ux * vy - uy * vx;
    return dot > 0 && cross >= -dot && cross <= dot;
}

shore_filter_result_t shore_touch_filter_push(shore_touch_filter_t *f, shore_xy_t point,
                                               shore_xy_t *out)
{
    if (!f || !out)
        return SHORE_FILTER_INVALID;
    shore_filter_result_t result;
    unsigned delta = distance(f->last, point);
    if (!f->active) {
        f->active = true;
        result = SHORE_FILTER_FIRST;
    } else if (f->config.jump_px && delta > f->config.jump_px) {
        if (!f->pending || !consistent(f->last, f->candidate, point)) {
            f->pending = true;
            f->candidate = point;
            *out = f->last;
            return SHORE_FILTER_WAIT;
        }
        result = SHORE_FILTER_CONFIRMED;
    } else {
        bool hold = delta <= f->config.dead_px;
        if (hold)
            point = f->last;
        result = f->pending ? SHORE_FILTER_SPIKE : hold ? SHORE_FILTER_HOLD : SHORE_FILTER_MOVE;
    }
    f->pending = false;
    f->last = point;
    *out = point;
    return result;
}
