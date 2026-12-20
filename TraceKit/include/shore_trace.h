// SPDX-License-Identifier: MIT
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define SHORE_TRACE_LIMIT 512
typedef struct {
    uint32_t ms;
    uint16_t x, y;
} shore_trace_point_t;

/* One owner records a single contact. After release returns true the
 * capture is immutable until explicitly initialized again. */
typedef struct {
    shore_trace_point_t points[SHORE_TRACE_LIMIT];
    uint32_t start, duration;
    uint16_t width, height, dead, jump, count;
    bool round, discarded, sealed, cancelled;
} shore_trace_t;

/* Filter off is represented by dead == jump == 0. Use logical pixels.
 * The caller must keep sampling across a contact, even without movement. */
bool shore_trace_init(shore_trace_t *t, unsigned width, unsigned height, bool round,
                      unsigned dead, unsigned jump);
void shore_trace_press(shore_trace_t *t, uint32_t now_ms, int x, int y);
/* Call on invalid coordinates, bus errors or multitouch, then wait for up. */
void shore_trace_abort(shore_trace_t *t);
/* True once per initialization after a complete contact. An invalid or
 * overlong contact is discarded until its physical release. Cancelled here
 * means the filter rejected the final jump, not a missing sample. */
bool shore_trace_release(shore_trace_t *t, uint32_t now_ms, bool cancelled);

/* The sink receives a temporary NUL-terminated ASCII line without LF.
 * Return false to stop. Serialize after release, outside the read callback. */
typedef bool (*shore_trace_line_t)(void *ctx, const char *line);
bool shore_trace_write(const shore_trace_t *t, shore_trace_line_t sink, void *ctx);
/* Append an SG1 marker bound to the preceding ST1 CRC. Index starts at 1. */
bool shore_trace_write_marked(const shore_trace_t *t, shore_trace_line_t sink, void *ctx,
                              unsigned index, bool hold, bool check);

#ifdef __cplusplus
}
#endif
