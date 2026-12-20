// SPDX-License-Identifier: MIT
// ShoreUI 0.30.0. This header embeds one selected sensor history.
#pragma once
#include "shore_desk.h"

static inline shore_desk_t *shore_desk_from_project(lv_obj_t *parent, shore_shape_t shape)
{
    shore_desk_config_t cfg = SHORE_DESK_DEFAULT;
    cfg.coast.shape = shape;
    cfg.coast.theme = SHORE_DEEP;
    cfg.coast.minute = 1062;
    cfg.coast.speed = 60;
    cfg.coast.bay = 0;
    cfg.coast.playing = false;
    cfg.coast.panorama = false;
    cfg.coast.still = false;
    cfg.meter.quantity = SHORE_TEMPERATURE;
    cfg.meter.theme = SHORE_DEEP;
    cfg.meter.interval = 5;
    cfg.light.theme = SHORE_DEEP;
    cfg.light.state.brightness = 68;
    cfg.light.state.kelvin = 4000;
    cfg.light.state.on = true;
    static const int16_t data[] = {
        210, 211, 213, 210, 220, 225, 219, 215,
        216, 219, 211, 231, 228, 230, 235, 237,
    };
    shore_desk_t *desk = shore_desk_create(parent, &cfg);
    if (!desk) return NULL;
    shore_meter_t *meter = shore_desk_meter(desk);
    if (!shore_meter_load_slots(meter, 480, data, sizeof data / sizeof data[0]) ||
        !shore_meter_select(meter, 15)) {
        lv_obj_delete(shore_desk_object(desk));
        return NULL;
    }
    shore_meter_set_detail(meter, false);
    if (!shore_desk_add_countdown(desk, 1500)) {
        lv_obj_delete(shore_desk_object(desk));
        return NULL;
    }
    shore_desk_refresh(desk);
    return desk;
}
