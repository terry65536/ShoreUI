// SPDX-License-Identifier: MIT
// ShoreUI 0.19.0. This header embeds all three sensor histories.
#pragma once
#include "shore_desk.h"

static inline shore_desk_t *shore_desk_from_project(lv_obj_t *parent, shore_shape_t shape)
{
    shore_desk_config_t cfg = SHORE_DESK_DEFAULT;
    cfg.coast.shape = shape;
    cfg.coast.theme = SHORE_OLED;
    cfg.coast.minute = 1310;
    cfg.coast.speed = 60;
    cfg.coast.bay = 1;
    cfg.coast.playing = false;
    cfg.coast.panorama = false;
    cfg.coast.still = false;
    cfg.meter.quantity = SHORE_HUMIDITY;
    cfg.meter.theme = SHORE_OLED;
    cfg.meter.interval = 6;
    cfg.light.theme = SHORE_DEEP;
    cfg.light.state.brightness = 68;
    cfg.light.state.kelvin = 4000;
    cfg.light.state.on = true;
    static const int16_t data[] = {
        622, 625, 617, 613, 595, 580, 602, 621,
        659, 662, 661, 647, 646, 638, 622, 631,
        585, 562,
    };
    shore_desk_t *desk = shore_desk_create(parent, &cfg);
    if (!desk) return NULL;
    shore_meter_t *meter = shore_desk_meter(desk);
    if (!shore_meter_load_slots(meter, 1210, data, sizeof data / sizeof data[0]) ||
        !shore_meter_select(meter, 13)) {
        lv_obj_delete(shore_desk_object(desk));
        return NULL;
    }
    shore_meter_set_detail(meter, true);
    static const int16_t samples_0[] = {
        188, 194, 202, 211, 215, 209, 203, 201,
        197, 211, 220, 223, 225, 220, 222, 228,
        237, 243,
    };
    cfg.meter.quantity = SHORE_TEMPERATURE;
    cfg.meter.theme = SHORE_OLED;
    cfg.meter.interval = 5;
    meter = shore_desk_add_sensor(desk, &cfg.meter);
    if (!meter || !shore_meter_load_slots(meter, 1200, samples_0, sizeof samples_0 / sizeof samples_0[0]) ||
        !shore_meter_select(meter, 12)) {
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
    cfg.meter.theme = SHORE_OLED;
    cfg.meter.interval = 7;
    meter = shore_desk_add_sensor(desk, &cfg.meter);
    if (!meter || !shore_meter_load_slots(meter, 1220, samples_2, sizeof samples_2 / sizeof samples_2[0]) ||
        !shore_meter_select(meter, 14)) {
        lv_obj_delete(shore_desk_object(desk));
        return NULL;
    }
    shore_meter_set_detail(meter, false);
    shore_desk_show(desk, SHORE_DESK_SENSORS);
    shore_desk_refresh(desk);
    return desk;
}
