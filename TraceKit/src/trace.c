// SPDX-License-Identifier: MIT
#include "shore_trace.h"
#include <stdio.h>

bool shore_trace_init(shore_trace_t *t, unsigned w, unsigned h, bool round, unsigned dead,
                      unsigned jump)
{
    if (!t || w < 128 || h < 128 || w > 1024 || h > 1024 || w * h > 655360 || (round && w != h) ||
        w * 10 > h * 28 || h * 10 > w * 28 || dead > 12 || jump > 4095 || (jump && jump <= dead))
        return false;
    // Avoid constructing the sample array on a small task stack.
    t->width = w;
    t->height = h;
    t->round = round;
    t->dead = dead;
    t->jump = jump;
    t->count = 0;
    t->start = t->duration = 0;
    t->discarded = t->sealed = t->cancelled = false;
    return true;
}

void shore_trace_abort(shore_trace_t *t)
{
    if (t && !t->sealed) {
        t->discarded = true;
        t->count = 0;
    }
}

static bool monotonic(const shore_trace_t *t, uint32_t ms)
{
    return ms <= 600000 && (!t->count || ms >= t->points[t->count - 1].ms);
}

void shore_trace_press(shore_trace_t *t, uint32_t now, int x, int y)
{
    if (!t || t->sealed || t->discarded)
        return;
    if (t->count >= SHORE_TRACE_LIMIT || (unsigned)x >= t->width || (unsigned)y >= t->height) {
        shore_trace_abort(t);
        return;
    }
    if (!t->count)
        t->start = now;
    uint32_t ms = now - t->start; // tolerate a millisecond counter wrap
    int dx = 2 * x + 1 - t->width, dy = 2 * y + 1 - t->height;
    if (!monotonic(t, ms) || (t->round && dx * dx + dy * dy > t->width * t->width)) {
        shore_trace_abort(t);
        return;
    }
    t->points[t->count++] = (shore_trace_point_t){ms, (uint16_t)x, (uint16_t)y};
}

bool shore_trace_release(shore_trace_t *t, uint32_t now, bool cancelled)
{
    if (!t || t->sealed)
        return false;
    uint32_t elapsed = now - t->start;
    if (t->discarded || !t->count || !monotonic(t, elapsed)) {
        t->discarded = false;
        t->count = 0;
        return false;
    }
    t->duration = elapsed;
    t->cancelled = cancelled;
    t->sealed = true;
    return true;
}

static uint32_t update(uint32_t crc, const char *line)
{
    for (;;) {
        crc ^= *line ? (uint8_t)*line : '\n';
        for (int bit = 0; bit < 8; bit++)
            crc = (crc >> 1) ^ ((crc & 1) ? UINT32_C(0xedb88320) : 0);
        if (!*line++)
            return crc;
    }
}

static bool emit(const shore_trace_t *t, shore_trace_line_t sink, void *ctx, unsigned index,
                 bool hold, bool check)
{
    if (!t || !t->sealed || !sink || !t->count || t->count > SHORE_TRACE_LIMIT)
        return false;
    char line[80];
    uint32_t crc = UINT32_MAX;
    int n = snprintf(line, sizeof line, "ST1,B,%u,%u,%u,%u,%u,%u,%lu,%u", (unsigned)t->width,
                     (unsigned)t->height, (unsigned)t->round, (unsigned)t->dead, (unsigned)t->jump,
                     (unsigned)t->count, (unsigned long)t->duration, (unsigned)t->cancelled);
    for (unsigned i = 0;; i++) {
        if (n < 0 || (size_t)n >= sizeof line || !sink(ctx, line))
            return false;
        crc = update(crc, line);
        if (i == t->count)
            break;
        const shore_trace_point_t *p = &t->points[i];
        n = snprintf(line, sizeof line, "ST1,P,%u,%lu,%u,%u", i, (unsigned long)p->ms,
                     (unsigned)p->x, (unsigned)p->y);
    }
    n = snprintf(line, sizeof line, "ST1,E,%08lX", (unsigned long)~crc);
    if (n <= 0 || (size_t)n >= sizeof line || !sink(ctx, line))
        return false;
    if (!index)
        return true;
    n = snprintf(line, sizeof line, "SG1,%u,%s,%s,%08lX", index, hold ? "long" : "short",
                 check ? "check" : "fit", (unsigned long)~crc);
    if (n <= 0 || (size_t)n + 10 > sizeof line)
        return false;
    crc = update(UINT32_MAX, line);
    return snprintf(line + n, sizeof line - n, ",%08lX", (unsigned long)~crc) == 9 &&
           sink(ctx, line);
}
bool shore_trace_write(const shore_trace_t *t, shore_trace_line_t sink, void *ctx)
{
    return emit(t, sink, ctx, 0, false, false);
}
bool shore_trace_write_marked(const shore_trace_t *t, shore_trace_line_t sink, void *ctx,
                              unsigned index, bool hold, bool check)
{
    return index && index <= 32 && emit(t, sink, ctx, index, hold, check);
}
