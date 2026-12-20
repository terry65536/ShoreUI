// SPDX-License-Identifier: MIT
#pragma once
#include "shore_palette.h"
#ifdef __cplusplus
extern "C" {
#endif

/* LVGL thread or port lock. The parent owns both object and timer. */
typedef struct shore_countdown shore_countdown_t;
typedef struct {
    shore_shape_t shape;
    shore_theme_t theme;
    uint16_t seconds; /* 1..3600 */
} shore_countdown_config_t;
#define SHORE_COUNTDOWN_DEFAULT {SHORE_RECT, SHORE_DEEP, 1500}

typedef enum {
    SHORE_CD_IDLE, SHORE_CD_RUNNING, SHORE_CD_PAUSED, SHORE_CD_DONE
} shore_countdown_phase_t;
typedef enum {
    SHORE_CD_RESET, SHORE_CD_TOGGLE, SHORE_CD_ADD_MINUTE
} shore_countdown_action_t;
typedef struct {
    uint16_t seconds;       /* Duration restored by RESET */
    uint16_t preview;       /* Pending dial edit in seconds, or 0 */
    uint32_t remaining_ms;  /* Snapshot as of last LVGL update */
    shore_countdown_phase_t phase;
} shore_countdown_state_t;
typedef struct {
    lv_point_t center, buttons[3]; /* Local coordinates in action order */
    int radius, start, span;       /* Clockwise degrees from 3 o'clock */
} shore_countdown_geometry_t;

/* Starts idle. A natural finish sends LV_EVENT_READY once. Touch edits
 * and successful actions send LV_EVENT_VALUE_CHANGED, never periodic ticks.
 * Programmatic set is silent and stops any active countdown. */
shore_countdown_t *shore_countdown_create(lv_obj_t *parent, const shore_countdown_config_t *cfg);
lv_obj_t *shore_countdown_object(shore_countdown_t *m);
bool shore_countdown_read(const shore_countdown_t *m, shore_countdown_state_t *out);
bool shore_countdown_geometry(const shore_countdown_t *m, shore_countdown_geometry_t *out);
bool shore_countdown_set(shore_countdown_t *m, unsigned seconds);
bool shore_countdown_action(shore_countdown_t *m, shore_countdown_action_t action);
bool shore_countdown_palette(shore_countdown_t *m, const shore_palette_t *palette);
void shore_countdown_theme(shore_countdown_t *m, shore_theme_t theme);
void shore_countdown_cancel_touch(shore_countdown_t *m);

#ifdef __cplusplus
}
#endif
