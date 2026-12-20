// SPDX-License-Identifier: MIT
#include "shore_trace.h"
#include "shore_touch_filter.h"
#include <string.h>

static shore_trace_t t;
static char logbuf[32768];
static unsigned used;
static bool output(void *ctx, const char *line)
{
    size_t n = strlen(line);
    if (ctx != &t || used + n + 2 > sizeof logbuf)
        return false;
    memcpy(logbuf + used, line, n);
    used += n;
    logbuf[used++] = '\n';
    logbuf[used] = 0;
    return true;
}

#define EXPORT(n) __attribute__((export_name(#n)))
#define TEST(c) do { if (!(c)) return __LINE__; } while (0)
EXPORT(trace_test) int trace_test(void)
{
    TEST(sizeof t < 4150);
    TEST(!shore_trace_init(NULL, 240, 240, true, 0, 0));
    TEST(!shore_trace_init(&t, 240, 241, true, 0, 0));
    TEST(!shore_trace_init(&t, 128, 400, false, 0, 0));
    TEST(!shore_trace_init(&t, 1024, 641, false, 0, 0));
    TEST(!shore_trace_init(&t, 240, 240, false, 2, 2));
    TEST(shore_trace_init(&t, 240, 240, true, 2, 24));
    TEST(!shore_trace_release(&t, 0, false));
    TEST(!shore_trace_write(&t, output, &t));
    shore_trace_press(&t, 1, 0, 0);
    shore_trace_press(&t, 2, 20, 100);
    TEST(!shore_trace_release(&t, 10, false));
    shore_trace_press(&t, 8, 50, 70);
    shore_trace_press(&t, 7, 51, 71);
    TEST(!shore_trace_release(&t, 9, false));
    shore_trace_press(&t, 5, 50, 70);
    TEST(!shore_trace_release(&t, 600006, false));
    for (unsigned i = 0; i <= SHORE_TRACE_LIMIT; ++i)
        shore_trace_press(&t, i, 70, 80);
    TEST(!shore_trace_release(&t, 550, false));
    shore_trace_press(&t, UINT32_MAX - 4, 70, 90);
    shore_trace_press(&t, 0, 71, 90);
    TEST(shore_trace_release(&t, 2, true));
    TEST(!shore_trace_release(&t, 7, false));
    shore_trace_abort(&t);
    shore_trace_press(&t, 5, 4, 4);
    TEST(t.sealed && t.cancelled && t.count == 2 && t.duration == 7 && t.points[1].ms == 5);
    TEST(!shore_trace_write(&t, NULL, NULL) && !shore_trace_write(&t, output, NULL));
    TEST(shore_trace_write(&t, output, &t));
    return 0;
}
static shore_touch_filter_t f;
EXPORT(start) int start(int w, int h, int r, int dead, int jump)
{
    used = 0;
    shore_filter_config_t c = {dead, jump};
    return shore_touch_filter_init(&f, &c) && shore_trace_init(&t, w, h, r, dead, jump);
}
EXPORT(sample) void sample(uint32_t ms, int x, int y)
{
    shore_xy_t p;
    shore_trace_press(&t, ms, x, y);
    shore_touch_filter_push(&f, (shore_xy_t){x,y}, &p);
}
EXPORT(finish) const char *finish(uint32_t ms)
{
    return shore_trace_release(&t, ms, !shore_touch_filter_finish(&f)) &&
           shore_trace_write(&t, output, &t) ? logbuf : NULL;
}
