// SPDX-License-Identifier: MIT
#pragma once
#include "shore_timewheel.h"

/* Keep one form per view. It must outlive the LVGL parent.
 * The owner can inspect minute after closing, or handle LV_EVENT_READY.
 * The first open creates the wheel. Later opens reuse it. */
typedef struct {
    shore_timewheel_t *wheel;
    uint16_t minute;
} clock_form_t;

static inline void clock_form_event(lv_event_t *event)
{
    clock_form_t *form = lv_event_get_user_data(event);
    lv_event_code_t code = lv_event_get_code(event);
    if (code == LV_EVENT_DELETE) {
        form->wheel = NULL;
        return;
    }
    if (code != LV_EVENT_READY && code != LV_EVENT_CANCEL)
        return;
    shore_timewheel_config_t config;
    if (code == LV_EVENT_READY && shore_timewheel_read(form->wheel, &config))
        form->minute = config.minute;
    lv_obj_set_hidden(shore_timewheel_object(form->wheel), true);
}

static inline bool clock_form_open(clock_form_t *form, lv_obj_t *parent, shore_shape_t shape)
{
    if (!form || !parent)
        return false;
    /* Five-minute steps. Use an initial minute aligned to that interval. */
    shore_timewheel_config_t config = {shape, SHORE_DEEP, form->minute, 5};
    if (!form->wheel) {
        form->wheel = shore_timewheel_create(parent, &config);
        if (!form->wheel)
            return false;
        lv_obj_add_event_cb(shore_timewheel_object(form->wheel), clock_form_event, LV_EVENT_ALL,
                            form);
    } else if (lv_obj_get_parent(shore_timewheel_object(form->wheel)) != parent ||
               !shore_timewheel_configure(form->wheel, &config)) {
        return false;
    }
    lv_obj_set_hidden(shore_timewheel_object(form->wheel), false);
    return true;
}
