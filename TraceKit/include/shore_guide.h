// SPDX-License-Identifier: MIT
#pragma once
#include "shore_touch_filter.h"
#include "shore_trace.h"
#ifdef __cplusplus
extern "C" {
#endif

enum { SHORE_GUIDE_COUNT = 12, SHORE_GUIDE_FIT = 8 };
typedef enum {
    SHORE_GUIDE_IDLE,
    SHORE_GUIDE_READY,
    SHORE_GUIDE_WRITING,
    SHORE_GUIDE_DONE,
    SHORE_GUIDE_STOPPED,
    SHORE_GUIDE_FAILED
} shore_guide_phase_t;
typedef struct {
    shore_trace_t trace;
    shore_touch_filter_t filter;
    shore_guide_phase_t phase;
    unsigned completed;
    int cx, cy, radius;
    int stop_x, stop_y, stop_w, stop_h;
    unsigned contact;
    bool retry;
} shore_guide_t;

/* Dedicated input, caller-owned storage. A single complete trace is held at
 * a time. The centre and radius must be inside a standard coast scene. */
bool shore_guide_init(shore_guide_t *g, unsigned w, unsigned h, bool round, unsigned dead,
                      unsigned jump, int cx, int cy, int radius);
bool shore_guide_long(unsigned zero_based_step);
bool shore_guide_pressed(const shore_guide_t *g);
void shore_guide_press(shore_guide_t *g, uint32_t now_ms, int x, int y);
void shore_guide_abort(shore_guide_t *g);
/* Signal the writer only on true: one frame is ready OR Stop was confirmed. */
bool shore_guide_release(shore_guide_t *g, uint32_t now_ms);
bool shore_guide_stop(shore_guide_t *g);
/* Only the writer may call this while WRITING. The UI must take its lock
 * before acknowledging, and must not reinitialize the object while busy. */
bool shore_guide_write(const shore_guide_t *g, shore_trace_line_t sink, void *ctx);
void shore_guide_ack(shore_guide_t *g, bool ok);
#ifdef __cplusplus
}
#endif
