// SPDX-License-Identifier: MIT
#pragma once
#include "shore_ui.h"
#include "shore_palette.h"

#define INK 0x0b1b2d
#define PAPER 0xf6f7f3
#define SOFT 0x9eafc4
#define SURF 0x54e1ce
#define SUN 0xffae6c
typedef struct {
    uint32_t panel, text, secondary, line, falling, marker, control;
} shore_colors_t;
const shore_colors_t *shore_colors(shore_theme_t preset);
typedef struct {
    shore_colors_t colors;
    bool active;
} shore_skin_t;
static inline const shore_colors_t *shore_skin_colors(const shore_skin_t *skin, shore_theme_t theme)
{
    return skin->active ? &skin->colors : shore_colors(theme);
}
static inline shore_palette_t shore_skin_copy(const shore_skin_t *skin)
{
    const shore_colors_t *c = &skin->colors;
    return (shore_palette_t){c->panel, c->text, c->line, c->marker};
}
bool shore_skin_set(shore_skin_t *skin, lv_obj_t *obj, shore_theme_t theme,
                    const shore_palette_t *palette);
uint32_t shore_scene_bytes(const shore_scene_t *s);
static inline int smin(int a, int b)
{
    return a < b ? a : b;
}
static inline int smax(int a, int b)
{
    return a > b ? a : b;
}
static inline int bound(int v, int a, int b)
{
    return smax(a, smin(v, b));
}
typedef struct {
    lv_layer_t *layer;
    int x, y, w, h;
} paint_t;
lv_obj_t *shore_base(lv_obj_t *parent);
paint_t shore_paint(lv_event_t *e);
const lv_font_t *shore_sfont(int size);
int shore_twidth(int size, const char *s);
int shore_font_width(const lv_font_t *font, const char *text);
void shore_font_label(paint_t p, int x, int y, const lv_font_t *font, int align, uint32_t color,
                      const char *text);
void shore_label(paint_t p, int x, int y, int size, int align, uint32_t color, const char *s);
void shore_box(paint_t p, int x, int y, int w, int h, int r, uint32_t rgb, int opa);
void shore_stroke(paint_t p, int x, int y, int xx, int yy, int width, uint32_t rgb, int opa);
void shore_disc(paint_t p, int x, int y, int r, uint32_t rgb, int opa);
/* Inclusive texture coordinates of moving elements. Track both footprints
 * when an element moves or disappears. An empty box has x1 > x2. */
enum { WATER, BOAT, GULLS, METEOR, LANDMARK, MOTION_COUNT };
typedef struct {
    lv_area_t box[MOTION_COUNT];
} shore_motion_t;
void shore_art(uint16_t *buf, int w, int h, int minute, int level, int bay, unsigned phase,
               bool round, shore_motion_t *motion);
void shore_scene_round(shore_scene_t *s, bool round);
/* The desktop reuses the coast's own texture, chart and clock. */
void shore_coast_embed(shore_ui_t *s, bool tile, bool asleep);
/* Optional owner redraw hook. Keep the timer independent of the desktop. */
struct shore_countdown;
void shore_countdown_bind(struct shore_countdown *timer, void *owner,
                          void (*refresh)(void *owner, bool done));
struct shore_meter;
int shore_meter_sample(const struct shore_meter *m, unsigned i);
unsigned shore_meter_times(const struct shore_meter *m, int64_t *first, unsigned *step);
void shore_reading_digits(paint_t p, int x, int y, int width, int size, int value, int kind,
                          uint32_t ink, uint32_t accent);
int shore_meter_ingest(struct shore_meter *m, uint32_t last, uint32_t slot, int32_t value);
void shore_meter_icon(paint_t p, int x, int y, int r, uint32_t ink, int kind);

#ifdef SHORE_SIM_SNAPSHOT
struct shore_light;
int shore_light_sim_dial(const struct shore_light *light, int index);
/* Browser-only session state. No additional fields on the device. */
uint32_t shore_sim_clock(const shore_ui_t *s, int field);
int shore_sim_speed_center(const shore_ui_t *s, int vertical);
bool shore_sim_restore(shore_ui_t *s, uint32_t phase, uint32_t fraction, unsigned idle,
                       unsigned hidden);
#endif
