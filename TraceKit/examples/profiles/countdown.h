// SPDX-License-Identifier: MIT
// ShoreUI 0.31.0. One-shot countdown, initially idle.
#pragma once
#include "shore_countdown.h"

static inline shore_countdown_t *shore_countdown_from_project(lv_obj_t *parent, shore_shape_t shape)
{
    const shore_countdown_config_t c = {shape, SHORE_DEEP, 1500};
    return shore_countdown_create(parent, &c);
}
