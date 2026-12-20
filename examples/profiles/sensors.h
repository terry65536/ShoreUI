// SPDX-License-Identifier: MIT
// ShoreUI 0.20.0. This header embeds all three sensor histories.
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
        188, 194, 202, 211, 215, 209, 203, 201,
        197, 211, 220, 223, 225, 220, 222, 228,
        237, 243,
    };
    shore_desk_t *desk = shore_desk_create(parent, &cfg);
    if (!desk) return NULL;
    shore_meter_t *meter = shore_desk_meter(desk);
    if (!shore_meter_load_slots(meter, 485, data, sizeof data / sizeof data[0]) ||
        !shore_meter_select(meter, 17)) {
        lv_obj_delete(shore_desk_object(desk));
        return NULL;
    }
    shore_meter_set_detail(meter, false);
    static const int16_t samples_1[] = {
        622, 625, 617, 613, 595, 580, 602, 621,
        659, 662, 661, 647, 646, 638, 622, 631,
        585, 562,
    };
    cfg.meter.quantity = SHORE_HUMIDITY;
    cfg.meter.theme = SHORE_DEEP;
    cfg.meter.interval = 5;
    meter = shore_desk_add_sensor(desk, &cfg.meter);
    if (!meter || !shore_meter_load_slots(meter, 485, samples_1, sizeof samples_1 / sizeof samples_1[0]) ||
        !shore_meter_select(meter, 17)) {
        lv_obj_delete(shore_desk_object(desk));
        return NULL;
    }
    shore_meter_set_detail(meter, false);
    static const int16_t samples_2[] = {
        396, 387, 383, 375, 369, 367, 366, 358,
        352, 349, 345, 334, 337, 340, 334, 329,
        330, 332,
    };
    cfg.meter.quantity = SHORE_VOLTAGE;
    cfg.meter.theme = SHORE_DEEP;
    cfg.meter.interval = 5;
    meter = shore_desk_add_sensor(desk, &cfg.meter);
    if (!meter || !shore_meter_load_slots(meter, 485, samples_2, sizeof samples_2 / sizeof samples_2[0]) ||
        !shore_meter_select(meter, 17)) {
        lv_obj_delete(shore_desk_object(desk));
        return NULL;
    }
    shore_meter_set_detail(meter, false);
    shore_desk_show(desk, SHORE_DESK_SENSORS);
    shore_desk_refresh(desk);
    return desk;
}
