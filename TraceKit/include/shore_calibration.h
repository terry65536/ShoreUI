// SPDX-License-Identifier: MIT
#pragma once
#include "shore_touch.h"
#include <lvgl.h>
#ifdef __cplusplus
extern "C" {
#endif

typedef struct shore_calibration shore_calibration_t;
typedef enum {
    SHORE_CAL_POINTS,
    SHORE_CAL_RETRY,
    SHORE_CAL_READY,
    SHORE_CAL_DONE
} shore_cal_state_t;
/* Full-size, unpadded parent. Recreate when resolution or rotation changes.
 * All calls run in the LVGL thread. The overlay owns the handle. */
shore_calibration_t *shore_calibration_create(lv_obj_t *parent, unsigned width, unsigned height,
                                              bool round);
lv_obj_t *shore_calibration_object(shore_calibration_t *c);
unsigned shore_calibration_step(const shore_calibration_t *c);
shore_cal_state_t shore_calibration_state(const shore_calibration_t *c);
shore_fit_t shore_calibration_error(const shore_calibration_t *c);
/* Feed raw samples before coordinate transforms. One contact, one release.
 * Never forward the same contacts to underlying controls. Cancel a lost
 * contact and wait for release before starting another. */
shore_cal_state_t shore_calibration_feed(shore_calibration_t *c, bool down, shore_xy_t raw);
void shore_calibration_cancel(shore_calibration_t *c);
/* READY shows the result. One more tap enters DONE. Copy results before
 * deleting the overlay with lv_obj_delete(shore_calibration_object(c)). */
bool shore_calibration_result(const shore_calibration_t *c, shore_touch_map_t *map,
                              shore_touch_profile_t *profile);
#ifdef __cplusplus
}
#endif
