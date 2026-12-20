// SPDX-License-Identifier: MIT
#pragma once
#include "shore_ui.h"

#ifdef __cplusplus
extern "C" {
#endif
typedef struct shore_picker shore_picker_t;
typedef struct {
    uint16_t hue;               /* 0..3599, tenths of a degree clockwise from red */
    uint16_t saturation, value; /* 0..1000, tenths of a percent */
} shore_hsv_t;
typedef struct {
    uint32_t rgb;    /* 0xRRGGBB */
    uint16_t rgb565; /* native order, no panel byte swapping */
} shore_swatch_t;
enum { SHORE_PICKER_SLOTS = 4 };
typedef struct {
    shore_shape_t shape;
    shore_theme_t theme;
    shore_hsv_t hsv;
    uint32_t slots[SHORE_PICKER_SLOTS];
} shore_picker_config_t;
#define SHORE_PICKER_DEFAULT                                                                       \
    {SHORE_RECT, SHORE_DEEP, {1720, 704, 918}, {0xff886b, 0xffd07e, 0x50e5cf, 0xb19dff}}

/* Pure integer conversions. Gray keeps the supplied fallback hue.
 * On failure the output is unchanged. */
bool shore_hsv_from_rgb(uint32_t rgb, unsigned fallback_hue, shore_hsv_t *out);
bool shore_hsv_color(shore_hsv_t hsv, shore_swatch_t *out);

/* LVGL thread or port lock. The parent owns the widget. NULL configuration
 * selects SHORE_PICKER_DEFAULT. User color changes send LV_EVENT_VALUE_CHANGED.
 * Hold a swatch for 650 ms and release to save. A changed slot emits
 * LV_EVENT_READY with a pointer to an unsigned index valid during the callback.
 * Programmatic updates send no events. */
shore_picker_t *shore_picker_create(lv_obj_t *parent, const shore_picker_config_t *config);
lv_obj_t *shore_picker_object(shore_picker_t *picker);
bool shore_picker_read(const shore_picker_t *picker, shore_picker_config_t *out);
bool shore_picker_configure(shore_picker_t *picker, const shore_picker_config_t *config);
bool shore_picker_set(shore_picker_t *picker, shore_hsv_t hsv);
bool shore_picker_set_rgb(shore_picker_t *picker, uint32_t rgb);
bool shore_picker_store(shore_picker_t *picker, unsigned index);
bool shore_picker_recall(shore_picker_t *picker, unsigned index);
void shore_picker_cancel_touch(shore_picker_t *picker);
/* Local coordinates after LVGL layout. Object at least 128x128.
 * Use equal sides for SHORE_ROUND. */
typedef struct {
    lv_point_t center;
    int32_t radius;
    lv_point_t track_start, track_end;
    lv_point_t slots[SHORE_PICKER_SLOTS];
    int32_t slot_radius;
} shore_picker_geometry_t;
bool shore_picker_geometry(const shore_picker_t *picker, shore_picker_geometry_t *out);
#ifdef __cplusplus
}
#endif
