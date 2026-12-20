// SPDX-License-Identifier: MIT
#pragma once
#include "shore_ui.h"
#ifdef __cplusplus
extern "C" {
#endif

typedef struct shore_ruler shore_ruler_t;
typedef struct shore_keypad shore_keypad_t;
typedef enum {
    SHORE_RULER_TEMP,
    SHORE_RULER_RPM,
    SHORE_RULER_GAIN,
    SHORE_RULER_PERCENT,
    SHORE_RULER_NUMBER
} shore_ruler_mode_t;
typedef struct {
    shore_shape_t shape;
    shore_theme_t theme;
    shore_ruler_mode_t mode; /* presentation only */
    int32_t minimum, maximum, step, value;
    uint8_t decimals;
} shore_ruler_config_t;
#define SHORE_RULER_DEFAULT {SHORE_RECT, SHORE_DEEP, SHORE_RULER_TEMP, 160, 320, 5, 235, 1}

/* Signed fixed-point integers. 235 with decimals=1 means 23.5. Both
 * endpoints and the value must lie on the same grid from minimum.
 * Limits: -99999..99999, decimals=0..2, minimum < maximum, step > 0.
 * All object operations belong to the LVGL thread or port lock. */
bool shore_ruler_valid(const shore_ruler_config_t *config);
shore_ruler_t *shore_ruler_create(lv_obj_t *parent, const shore_ruler_config_t *config);
lv_obj_t *shore_ruler_object(shore_ruler_t *ruler);
bool shore_ruler_read(const shore_ruler_t *ruler, shore_ruler_config_t *out);
/* Configure atomically. Invalid input leaves the old ruler untouched.
 * Programmatic updates are silent. Only actual user changes send
 * LV_EVENT_VALUE_CHANGED. The parent owns the object's lifetime. */
bool shore_ruler_configure(shore_ruler_t *ruler, const shore_ruler_config_t *config);
bool shore_ruler_set(shore_ruler_t *ruler, int32_t value);
/* Signed steps, clamped at the endpoints. False if no change. */
bool shore_ruler_nudge(shore_ruler_t *ruler, int32_t steps);
/* Cancel a pending tap/drag without rolling back delivered changes. */
void shore_ruler_cancel_touch(shore_ruler_t *ruler);
/* The ruler lazily owns a keypad. Tapping the readout or pressing Enter
 * begins an edit. The accessor is borrowed and NULL outside an edit.
 * Cancel silently discards the draft. See shore_keypad.h for input. */
bool shore_ruler_edit(shore_ruler_t *ruler);
shore_keypad_t *shore_ruler_keypad(shore_ruler_t *ruler);
void shore_ruler_cancel_edit(shore_ruler_t *ruler);
#ifdef __cplusplus
}
#endif
