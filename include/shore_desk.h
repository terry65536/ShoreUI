// SPDX-License-Identifier: MIT
#pragma once
#include "shore_light.h"
#include "shore_meter.h"

#ifdef __cplusplus
extern "C" {
#endif

/* A single LVGL parent owns all pages. Use only on the LVGL thread or with
 * the port lock. All pages share the coast's display shape. */
typedef struct shore_desk shore_desk_t;
typedef enum {
    SHORE_DESK_HOME,
    SHORE_DESK_COAST,
    SHORE_DESK_METER,
    SHORE_DESK_LIGHT,
    SHORE_DESK_SENSORS,
    SHORE_DESK_COMPARE,
    SHORE_DESK_COUNTDOWN
} shore_page_t;
typedef struct {
    shore_config_t coast;
    shore_meter_config_t meter;
    shore_light_config_t light;
} shore_desk_config_t;
#define SHORE_DESK_DEFAULT {SHORE_DEFAULT, SHORE_METER_DEFAULT, SHORE_LIGHT_DEFAULT}

/* NULL configuration uses SHORE_DESK_DEFAULT. The initial history is empty.
 * User navigation sends LV_EVENT_VALUE_CHANGED on the desktop object.
 * Programmatic navigation is silent. The coast rests on meter/light pages. */
shore_desk_t *shore_desk_create(lv_obj_t *parent, const shore_desk_config_t *config);
lv_obj_t *shore_desk_object(shore_desk_t *desk);
shore_page_t shore_desk_page(const shore_desk_t *desk);
bool shore_desk_show(shore_desk_t *desk, shore_page_t page);
void shore_desk_cancel_touch(shore_desk_t *desk);

/* Borrowed handles. Keep the objects in place and delete only the desktop
 * or its parent. Use the normal page APIs for data, gestures and events.
 * After writing to hidden pages, refresh the visible home cards once. */
shore_ui_t *shore_desk_coast(shore_desk_t *desk);
shore_meter_t *shore_desk_meter(shore_desk_t *desk);
shore_light_t *shore_desk_light(shore_desk_t *desk);
void shore_desk_refresh(shore_desk_t *desk);

/* Optional, one idle countdown per desktop, 1..3600 seconds. The home
 * shortcut and SHORE_DESK_COUNTDOWN are enabled only after installation.
 * Include shore_countdown.h to use its API. The borrowed object keeps
 * time across page changes. Subscribe to LV_EVENT_READY on that object.
 * The shortcut area uses inclusive desktop-local coordinates. */
struct shore_countdown;
struct shore_countdown *shore_desk_add_countdown(shore_desk_t *desk, unsigned seconds);
struct shore_countdown *shore_desk_countdown(shore_desk_t *desk);
bool shore_desk_countdown_area(shore_desk_t *desk, lv_area_t *out);

/* Optional multi-sensor view. Add one meter per additional quantity.
 * Duplicates, invalid configs and allocation failures return NULL.
 * Two or three registered meters enable SHORE_DESK_SENSORS. The original
 * shore_desk_meter() always returns the current detail meter. Use sensor()
 * with a fixed quantity for producers. Handles are owned by the desktop. */
shore_meter_t *shore_desk_add_sensor(shore_desk_t *desk, const shore_meter_config_t *config);
shore_meter_t *shore_desk_sensor(shore_desk_t *desk, shore_quantity_t quantity);
shore_quantity_t shore_desk_quantity(const shore_desk_t *desk);
/* Open an installed meter directly, without a user navigation event. */
bool shore_desk_open_sensor(shore_desk_t *desk, shore_quantity_t quantity);
/* Invalidate just the corresponding visible card after writing samples. */
void shore_desk_refresh_sensor(shore_desk_t *desk, shore_quantity_t quantity);

/* Shared time axis, restricted to the latest 24 h of available slots.
 * Times are absolute minutes relative to day zero. Bit (1u << quantity)
 * is set in installed for a registered meter, in scheduled for an actual
 * slot at this minute. A scheduled SHORE_METER_MISSING is an explicit gap.
 * Unscheduled channels have no value. Single-meter selections are untouched. */
typedef struct {
    int64_t first, time, last;
    int16_t value[3];
    uint8_t installed, scheduled;
    bool following;
} shore_comparison_t;
/* False for less than two meters or no data. Seek snaps to the nearest
 * scheduled minute, preferring the earlier one on ties. Step accepts -1
 * or +1. Reaching the last slot resumes following. Programmatic calls
 * do not emit navigation events. */
bool shore_desk_compare_read(const shore_desk_t *desk, shore_comparison_t *out);
bool shore_desk_compare_seek(shore_desk_t *desk, int64_t minute);
bool shore_desk_compare_step(shore_desk_t *desk, int direction);
void shore_desk_compare_latest(shore_desk_t *desk);

#ifdef __cplusplus
}
#endif
