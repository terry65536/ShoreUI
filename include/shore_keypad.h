// SPDX-License-Identifier: MIT
#pragma once
#include "shore_ruler.h"
#ifdef __cplusplus
extern "C" {
#endif

typedef enum {
    SHORE_ENTRY_VALID,
    SHORE_ENTRY_INCOMPLETE,
    SHORE_ENTRY_RANGE,
    SHORE_ENTRY_STEP,
    SHORE_ENTRY_PRECISION
} shore_entry_status_t;
typedef struct {
    char text[10]; /* null-terminated signed decimal draft */
    int32_t value; /* scaled integer, usable only with SHORE_ENTRY_VALID */
    shore_entry_status_t status;
    bool replace; /* the first digit replaces the highlighted value */
} shore_entry_t;

/* LVGL thread or port lock. Reuses the ruler's fixed-point rules, with no
 * requirement to create a ruler. Parent owns the widget. NULL config on
 * creation selects SHORE_RULER_DEFAULT. Start a new edit with begin(). */
shore_keypad_t *shore_keypad_create(lv_obj_t *parent, const shore_ruler_config_t *config);
lv_obj_t *shore_keypad_object(shore_keypad_t *pad);
bool shore_keypad_begin(shore_keypad_t *pad, const shore_ruler_config_t *config);
bool shore_keypad_read(const shore_keypad_t *pad, shore_entry_t *out);
/* Accept ASCII digits, '.', '-' (toggle sign), '+', LV_KEY_BACKSPACE,
 * LV_KEY_DEL (clear), LV_KEY_ENTER and LV_KEY_ESC. True means handled.
 * Only valid confirmation sends LV_EVENT_READY, with a pointer to the
 * scaled int32_t for the duration of the callback. ESC restores the last
 * accepted value and sends LV_EVENT_CANCEL. Cancel-touch drops a press only. */
bool shore_keypad_press(shore_keypad_t *pad, uint32_t key);
void shore_keypad_cancel_touch(shore_keypad_t *pad);
/* Visible key rectangle in object-local pixels, inclusive. False for
 * disabled or missing keys. Query after LVGL has updated the layout. */
bool shore_keypad_area(const shore_keypad_t *pad, uint32_t key, lv_area_t *out);
#ifdef __cplusplus
}
#endif
