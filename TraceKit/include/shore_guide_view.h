// SPDX-License-Identifier: MIT
#pragma once
#include "shore_ui.h"
#include "shore_guide.h"
#ifdef __cplusplus
extern "C" {
#endif
/* Dedicated, fixed-size coast page. This replaces the controls on that page
 * for the lifetime of the view. The state must outlive the object. */
lv_obj_t *shore_guide_mount(shore_ui_t *ui, shore_guide_t *g, unsigned dead, unsigned jump);
#ifdef __cplusplus
}
#endif
