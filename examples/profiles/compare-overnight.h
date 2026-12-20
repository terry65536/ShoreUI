// SPDX-License-Identifier: MIT
// ShoreUI 0.21.0. This header embeds all three sensor histories.
#pragma once
#include "shore_desk.h"

static inline shore_desk_t *shore_desk_from_project(lv_obj_t *parent, shore_shape_t shape)
{
    shore_desk_config_t cfg = SHORE_DESK_DEFAULT;
    cfg.coast.shape = shape;
    cfg.coast.theme = SHORE_OLED;
    cfg.coast.minute = 60;
    cfg.coast.speed = 60;
    cfg.coast.bay = 1;
    cfg.coast.playing = false;
    cfg.coast.panorama = false;
    cfg.coast.still = false;
    cfg.meter.quantity = SHORE_VOLTAGE;
    cfg.meter.theme = SHORE_OLED;
    cfg.meter.interval = 5;
    cfg.light.theme = SHORE_DEEP;
    cfg.light.state.brightness = 68;
    cfg.light.state.kelvin = 4000;
    cfg.light.state.on = true;
    static const int16_t data[] = {
        334, 332, 325, 318, 317, 320, 325, 331,
        333, 335, 334, 332, 331,
    };
    shore_desk_t *desk = shore_desk_create(parent, &cfg);
    if (!desk) return NULL;
    shore_meter_t *meter = shore_desk_meter(desk);
    if (!shore_meter_load_slots(meter, 0, data, sizeof data / sizeof data[0]) ||
        !shore_meter_select(meter, 12)) {
        lv_obj_delete(shore_desk_object(desk));
        return NULL;
    }
    shore_meter_set_detail(meter, false);
    static const int16_t samples_0[] = {
        196, 194, 192, 197, 206, 211, 216, 221,
        217, 215, 212, 214, 218, 230, 238, 240,
        234, 229, 225, 231, 236, 243, 249, 251,
        247,
    };
    cfg.meter.quantity = SHORE_TEMPERATURE;
    cfg.meter.theme = SHORE_OLED;
    cfg.meter.interval = 5;
    meter = shore_desk_add_sensor(desk, &cfg.meter);
    if (!meter || !shore_meter_load_slots(meter, 1380, samples_0, sizeof samples_0 / sizeof samples_0[0]) ||
        !shore_meter_select(meter, 24)) {
        lv_obj_delete(shore_desk_object(desk));
        return NULL;
    }
    shore_meter_set_detail(meter, false);
    static const int16_t samples_1[] = {
        650, 627, 615, 621, 625, SHORE_METER_MISSING, SHORE_METER_MISSING, 639,
        620, 615, 596, 584, 578, 585, 590, 601,
        588, 571, 568, 575, 582,
    };
    cfg.meter.quantity = SHORE_HUMIDITY;
    cfg.meter.theme = SHORE_OLED;
    cfg.meter.interval = 6;
    meter = shore_desk_add_sensor(desk, &cfg.meter);
    if (!meter || !shore_meter_load_slots(meter, 1380, samples_1, sizeof samples_1 / sizeof samples_1[0]) ||
        !shore_meter_select(meter, 20)) {
        lv_obj_delete(shore_desk_object(desk));
        return NULL;
    }
    shore_meter_set_detail(meter, false);
    shore_meter_set_day(shore_desk_sensor(desk, SHORE_VOLTAGE), 1);
    shore_desk_show(desk, SHORE_DESK_COMPARE);
    shore_desk_refresh(desk);
    return desk;
}
