// SPDX-License-Identifier: MIT
#pragma once
#include "shore_ui.h"
#ifdef __cplusplus
extern "C" {
#endif

/* All object calls run on the LVGL thread or under the port lock.
 * The controller owns no hardware, task or periodic timer. */
typedef struct shore_light shore_light_t;
typedef struct {
    uint8_t brightness; /* 1..100%, retained even when switched off */
    uint16_t kelvin;    /* 2700..6500 in 100 K steps */
    bool on;
} shore_light_state_t;
typedef struct {
    shore_shape_t shape;
    shore_theme_t theme;
    shore_light_state_t state;
} shore_light_config_t;
#define SHORE_LIGHT_DEFAULT                                                                        \
    {                                                                                              \
        SHORE_RECT, SHORE_DEEP,                                                                    \
        {                                                                                          \
            68, 4000, true                                                                         \
        }                                                                                          \
    }

typedef struct {
    uint16_t warm, cool;
} shore_light_mix_t;

/* Normalized linear blend for a demo. Not a calibrated photometric model.
 * When on, warm + cool = round(full_scale * brightness / 100).
 * Invalid inputs return false and leave out unchanged. */
bool shore_light_mix(shore_light_state_t state, unsigned full_scale, shore_light_mix_t *out);

/* NULL config uses SHORE_LIGHT_DEFAULT. LVGL parent owns the object.
 * User edits send LV_EVENT_VALUE_CHANGED. Programmatic updates are silent. */
shore_light_t *shore_light_create(lv_obj_t *parent, const shore_light_config_t *config);
lv_obj_t *shore_light_object(shore_light_t *light);
bool shore_light_read(const shore_light_t *light, shore_light_state_t *out);
bool shore_light_set(shore_light_t *light, shore_light_state_t state);
void shore_light_theme(shore_light_t *light, shore_theme_t theme);
/* Stop a pending tap or drag. Values already delivered are retained. */
void shore_light_cancel_touch(shore_light_t *light);

#ifdef __cplusplus
}
#endif
