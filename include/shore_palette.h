// SPDX-License-Identifier: MIT
#pragma once
#include "shore_desk.h"
#include "shore_keypad.h"
#include "shore_picker.h"
#include "shore_timewheel.h"

#ifdef __cplusplus
extern "C" {
#endif
/* Four RGB888 colors. The high byte must be zero. */
typedef struct {
    uint32_t panel, text, accent, marker;
} shore_palette_t;
#define SHORE_PALETTE_DEFAULT {0x10182e, 0xf3f4ff, 0x94dfff, 0xffb678}
bool shore_palette_valid(const shore_palette_t *palette);

/* Per-instance overlays. Pass NULL as palette to restore the current built-in
 * theme. The colors are copied. Invalid arguments leave the object unchanged.
 * Run on the LVGL thread or under the port lock. No user events are sent.
 * A desktop also themes its pages, including meters added later. A ruler
 * also themes its keypad, whether it is open or created later. */
bool shore_ui_palette(shore_ui_t *ui, const shore_palette_t *palette);
bool shore_timeline_palette(shore_timeline_t *timeline, const shore_palette_t *palette);
bool shore_meter_palette(shore_meter_t *meter, const shore_palette_t *palette);
bool shore_light_palette(shore_light_t *light, const shore_palette_t *palette);
bool shore_ruler_palette(shore_ruler_t *ruler, const shore_palette_t *palette);
bool shore_keypad_palette(shore_keypad_t *pad, const shore_palette_t *palette);
bool shore_picker_palette(shore_picker_t *picker, const shore_palette_t *palette);
bool shore_timewheel_palette(shore_timewheel_t *wheel, const shore_palette_t *palette);
bool shore_desk_palette(shore_desk_t *desk, const shore_palette_t *palette);
#ifdef __cplusplus
}
#endif
