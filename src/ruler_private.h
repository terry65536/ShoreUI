// SPDX-License-Identifier: MIT
#pragma once
#include "internal.h"
#include "shore_ruler.h"
uint32_t shore_ruler_accent(const shore_ruler_config_t *c);
void shore_format_number(char *buf, int v, unsigned digits, bool trim);
void shore_numeric(paint_t p, int x, int y, int size, const char *num, bool neg, uint32_t ink);
const lv_font_t *shore_ruler_font(int size);
const char *shore_ruler_unit(shore_ruler_mode_t mode);
