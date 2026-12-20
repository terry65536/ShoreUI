// SPDX-License-Identifier: MIT
// ShoreUI 0.21.0. Hue in tenths of degrees, saturation and value in tenths of percent.
#pragma once
#include "shore_picker.h"

static inline shore_picker_t *shore_picker_from_project(lv_obj_t *parent, shore_shape_t shape)
{
    const shore_picker_config_t c = {
        shape, SHORE_OLED,
        {2522, 384, 1000},
        {0xFF0000, 0xFFD07E, 0x0A46F3, 0xB19DFF}
    };
    return shore_picker_create(parent, &c);
}
