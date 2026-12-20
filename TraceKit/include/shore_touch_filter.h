// SPDX-License-Identifier: MIT
#pragma once
#include "shore_touch.h"

#ifdef __cplusplus
extern "C" {
#endif

/* One instance per input. Logical pixels after calibration and bounds checks.
 * A zero radius disables the corresponding stage. No allocation or timer. */
typedef struct {
    uint16_t dead_px; /* 0..12, hold changes within this radius */
    uint16_t jump_px; /* 0 or dead_px + 1 .. 4095, verify larger jumps */
} shore_filter_config_t;
#define SHORE_FILTER_DEFAULT {2, 24}

typedef struct {
    shore_filter_config_t config;
    shore_xy_t last, candidate;
    bool active, pending;
} shore_touch_filter_t;

typedef enum {
    SHORE_FILTER_INVALID = -1,
    SHORE_FILTER_FIRST,
    SHORE_FILTER_MOVE,
    SHORE_FILTER_HOLD,
    SHORE_FILTER_WAIT,
    SHORE_FILTER_CONFIRMED,
    SHORE_FILTER_SPIKE
} shore_filter_result_t;

/* NULL config uses SHORE_FILTER_DEFAULT. Invalid configs leave f unchanged.
 * Initialize between contacts. Process only valid single-touch samples. */
bool shore_touch_filter_init(shore_touch_filter_t *f, const shore_filter_config_t *config);
/* FIRST through SPIKE all represent pressed samples. Always deliver *out,
 * including repeated points. WAIT defers a jump by one sample. */
shore_filter_result_t shore_touch_filter_push(shore_touch_filter_t *f, shore_xy_t point,
                                               shore_xy_t *out);
/* Call on real release. False means cancel the widget gesture BEFORE
 * reporting release, because the final jump was never confirmed. */
bool shore_touch_filter_finish(shore_touch_filter_t *f);
/* On bus errors, invalid coordinates or multitouch: reset, cancel the
 * gesture and ignore remaining samples until a physical release. */
void shore_touch_filter_reset(shore_touch_filter_t *f);

#ifdef __cplusplus
}
#endif
