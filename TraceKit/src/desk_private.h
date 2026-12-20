// SPDX-License-Identifier: MIT
#pragma once
#include "internal.h"
#include "shore_desk.h"
#include "shore_countdown.h"

struct shore_desk {
    shore_skin_t skin;
    lv_obj_t *root, *glass;
    shore_ui_t *coast;
    shore_meter_t *meter;
    shore_meter_t *sensors[3];
    unsigned count;
    shore_light_t *light;
    shore_countdown_t *countdown;
    bool time_up;
    shore_page_t page;
    shore_quantity_t kind;
    bool round;
    int press, x, y;
    int64_t pin;
    bool pinned;
};
enum { CMP_PREV = 8, CMP_NEXT, CMP_LATEST, CMP_DRAG };
void shore_compare_draw(shore_desk_t *d, paint_t p);
int shore_compare_hit(shore_desk_t *d, int x, int y);
void shore_compare_drag(shore_desk_t *d, int x);
