// SPDX-License-Identifier: MIT
#pragma once
#include "shore_ui.h"
#ifdef __cplusplus
extern "C" {
#endif

/* Use on the LVGL thread or with the port lock. No timer or sensor driver.
 * Temperature in tenths of °C (-9999..9999), humidity in tenths of %
 * (0..1000), voltage in hundredths of V (0..9999). */
#define SHORE_METER_CAPACITY 96
typedef enum { SHORE_TEMPERATURE, SHORE_HUMIDITY, SHORE_VOLTAGE } shore_quantity_t;
typedef struct shore_meter shore_meter_t;
typedef struct {
    shore_quantity_t quantity;
    shore_shape_t shape;
    shore_theme_t theme;
    uint16_t first_minute; /* 0..1439. Midnight wraps automatically. */
    uint8_t interval;      /* 1..15 minutes between readings */
} shore_meter_config_t;
#define SHORE_METER_DEFAULT {SHORE_TEMPERATURE, SHORE_RECT, SHORE_DEEP, 0, 5}

typedef struct {
    uint16_t minute;
    int16_t value, minimum, maximum, mean;
    uint8_t index, count; /* Zero-based, oldest first. */
    bool latest;
} shore_reading_t;

/* The parent owns the LVGL object. Deleting it releases the meter and data.
 * The initial buffer is empty. NULL config uses SHORE_METER_DEFAULT. */
shore_meter_t *shore_meter_create(lv_obj_t *parent, const shore_meter_config_t *config);
lv_obj_t *shore_meter_object(shore_meter_t *meter);
void shore_meter_theme(shore_meter_t *meter, shore_theme_t theme);
/* Atomic replacement. Invalid input leaves the last good history intact. */
bool shore_meter_load(shore_meter_t *meter, unsigned first_minute, const int16_t *values,
                      unsigned count);
/* The oldest item is dropped at capacity. An inspected sample stays pinned
 * until evicted, when the cursor moves to the oldest retained reading. */
bool shore_meter_push(shore_meter_t *meter, int value);
bool shore_meter_read(const shore_meter_t *meter, shore_reading_t *out);
/* Selecting the last point enables automatic following. Only a user change
 * sends LV_EVENT_VALUE_CHANGED from shore_meter_object(). */
bool shore_meter_select(shore_meter_t *meter, unsigned index);
void shore_meter_latest(shore_meter_t *meter);
void shore_meter_cancel_touch(shore_meter_t *meter);

#ifdef __cplusplus
}
#endif
