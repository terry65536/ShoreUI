// SPDX-License-Identifier: MIT
#pragma once
#include <stdbool.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif

/* Independent of LVGL. Raw sensor units are unsigned 0..65535.
 * Target order is upper left, upper right, lower right, lower left,
 * then a separate asymmetric validation point. Coordinates start at 0. */
typedef struct {
    uint16_t x, y;
} shore_xy_t;
typedef struct {
    uint16_t width, height;
    bool round;
    shore_xy_t raw[5];
} shore_touch_profile_t;
/* Output of shore_touch_fit. Keep this immutable. Refit after rotation,
 * resizing, or changing sensor orientation. Do not use a raw struct as a file format. */
typedef struct {
    int32_t hx, hy, vx, vy, sx, sy;
    int64_t det;
    uint16_t width, height, span_x, span_y;
    uint16_t error_px; /* worst absolute coordinate error of the fifth tap */
    bool round;
} shore_touch_map_t;
typedef enum {
    SHORE_FIT_OK,
    SHORE_FIT_INVALID,
    SHORE_FIT_DEGENERATE,
    SHORE_FIT_CORNERS,
    SHORE_FIT_CHECK
} shore_fit_t;
bool shore_touch_target(unsigned width, unsigned height, bool round, unsigned index,
                        shore_xy_t *out);
/* Only SHORE_FIT_OK replaces *out. The first four taps fit a parallelogram;
 * the last is never included in the fit. */
shore_fit_t shore_touch_fit(const shore_touch_profile_t *profile, shore_touch_map_t *out);
/* Maps one raw sample. Mild edge overshoot is clamped, distant outliers and
 * points outside the circular face are rejected without modifying *out. */
bool shore_touch_map(const shore_touch_map_t *map, shore_xy_t raw, shore_xy_t *out);

#ifdef __cplusplus
}
#endif
