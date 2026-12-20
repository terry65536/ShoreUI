// SPDX-License-Identifier: MIT
#pragma once
#include "shore_sweep.h"
#include "shore_ui.h"
#ifdef __cplusplus
extern "C" {
#endif
/* Mount once, at a fixed resolution. Deliver mapped touch samples explicitly.
 * The caller owns the state for the lifetime of the view. */
lv_obj_t *shore_sweep_create(lv_obj_t *parent, shore_sweep_t *s, bool round);
/* Convenience entry for a dedicated coast screen. Pauses and hides its HUD. */
lv_obj_t *shore_sweep_mount(shore_ui_t *ui, shore_sweep_t *s);
/* Call when an input operation returns true. For a new point while dragging
 * only the changed marker and its surroundings need to be refreshed. */
void shore_sweep_refresh(lv_obj_t *view, const shore_sweep_t *s);
#ifdef __cplusplus
}
#endif
