// SPDX-License-Identifier: MIT
// ShoreUI 0.25.0. Units are fixed point with 2 decimal places.
#pragma once
#include "shore_ruler.h"

static inline shore_ruler_t *shore_ruler_from_project(lv_obj_t *parent, shore_shape_t shape)
{
    const shore_ruler_config_t c = {
        shape, SHORE_OLED, SHORE_RULER_GAIN,
        -4800, 600, 5, -1230, 2
    };
    return shore_ruler_create(parent, &c);
}
