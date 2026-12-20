// SPDX-License-Identifier: MIT
#pragma once
#include "shore_ui.h"
#ifdef __cplusplus
extern "C" {
#endif

/* A visual panel check, independent of the calibration wizard. Attach on the
 * LVGL thread, to a parent with both dimensions >=128. Use a square parent
 * for a round face. The parent owns the object and its state. */
typedef struct shore_testcard shore_testcard_t;
typedef struct {
    uint16_t x, y; /* Last valid position, in local LVGL coordinates. */
    uint8_t hits;  /* Bits 0..3 clockwise from top left, bit 4 center. */
    bool seen, pressed;
} shore_card_state_t;

shore_testcard_t *shore_testcard_create(lv_obj_t *parent, shore_shape_t shape);
lv_obj_t *shore_testcard_object(shore_testcard_t *card);
shore_card_state_t shore_testcard_read(const shore_testcard_t *card);
/* Query after layout. On error the outputs are unchanged. */
bool shore_testcard_target(const shore_testcard_t *card, unsigned index, int *x, int *y);
/* The first completed tap per target sends LV_EVENT_VALUE_CHANGED. */
void shore_testcard_cancel_touch(shore_testcard_t *card);
void shore_testcard_reset(shore_testcard_t *card);

#ifdef __cplusplus
}
#endif
