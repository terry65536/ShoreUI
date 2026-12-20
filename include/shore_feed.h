// SPDX-License-Identifier: MIT
#pragma once
#include "shore_desk.h"

#ifdef __cplusplus
extern "C" {
#endif

/* Each quantity has its own sequence. Slot 1 follows the initial history,
 * or uses first_minute on an empty meter. Count every scheduled sample,
 * including lost ones. Zero is invalid. No wrap within a session. */
typedef struct {
    shore_quantity_t quantity;
    uint32_t slot;
    int32_t value; /* meter units, or SHORE_METER_MISSING */
} shore_sample_t;

typedef enum {
    SHORE_FEED_INVALID = 0, /* invalid value/slot or unavailable meter */
    SHORE_FEED_APPENDED,    /* newer slot, possibly with inferred gaps */
    SHORE_FEED_FILLED,      /* late packet repaired a retained gap */
    SHORE_FEED_DUPLICATE,   /* same value, no write */
    SHORE_FEED_CONFLICT,    /* would replace an existing value */
    SHORE_FEED_EXPIRED      /* no longer in the retained window */
} shore_feed_result_t;

typedef struct {
    shore_desk_t *desk; /* borrowed */
    uint32_t last[3];
} shore_feed_t;

/* State belongs to the LVGL thread. Start after loading initial histories.
 * One feed per desk. While active, use it for all sample writes. Selection,
 * inspection, navigation and style changes remain independent. Stop all
 * consumers before deleting the desk or replacing histories. */
void shore_feed_init(shore_feed_t *feed, shore_desk_t *desk);
shore_feed_result_t shore_feed_apply(shore_feed_t *feed, shore_sample_t sample);
uint32_t shore_feed_last(const shore_feed_t *feed, shore_quantity_t quantity);

#ifdef __cplusplus
}
#endif
