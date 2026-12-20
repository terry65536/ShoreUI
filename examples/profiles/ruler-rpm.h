// SPDX-License-Identifier: MIT
// ShoreUI 0.23.0. Units are fixed point with 0 decimal places.
#pragma once
#include "shore_ruler.h"

static inline shore_ruler_t *shore_ruler_from_project(lv_obj_t *parent, shore_shape_t shape)
{
    const shore_ruler_config_t c = {
        shape, SHORE_DEEP, SHORE_RULER_RPM,
        0, 6000, 100, 2400, 0
    };
    return shore_ruler_create(parent, &c);
}
