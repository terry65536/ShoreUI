// SPDX-License-Identifier: MIT
#include "internal.h"
#include <stdlib.h>

#ifndef SHORE_ART_PIXELS
#define SHORE_ART_PIXELS 42000
#endif
#if SHORE_ART_PIXELS < 1
#error "SHORE_ART_PIXELS must be positive"
#endif
struct shore_scene {
    lv_obj_t *obj;
    lv_image_dsc_t image;
    int scale, minute, height, bay;
    unsigned phase;
    bool round;
};

static void redraw(shore_scene_t *s)
{
    lv_image_dsc_t *im = &s->image;
    if (im->data)
        shore_art((uint16_t *)im->data, im->header.w, im->header.h, s->minute, s->height, s->bay,
                  s->phase, s->round);
    lv_obj_invalidate(s->obj);
}
static void scene_event(lv_event_t *e)
{
    shore_scene_t *s = lv_event_get_user_data(e);
    lv_image_dsc_t *im = &s->image;
    switch (lv_event_get_code(e)) {
    case LV_EVENT_DELETE:
        free((void *)im->data);
        free(s);
        break;
    case LV_EVENT_SIZE_CHANGED: {
        int w = lv_obj_get_width(s->obj), h = lv_obj_get_height(s->obj);
        if (w < 1 || h < 1)
            return;
        int k = 1, sw = w, sh = h;
        while ((uint64_t)sw * sh > SHORE_ART_PIXELS) {
            ++k;
            sw = (w + k - 1) / k;
            sh = (h + k - 1) / k;
        }
        if (im->data && im->header.w == sw && im->header.h == sh && s->scale == k)
            break;
        free((void *)im->data);
        // Try a smaller texture automatically if the heap is fragmented.
        uint8_t *pixels = NULL;
        for (; k <= smax(w, h); k++) {
            sw = (w + k - 1) / k;
            sh = (h + k - 1) / k;
            pixels = malloc(sw * sh * 2);
            if (pixels || sw < 64 || sh < 32)
                break;
        }
        *im = (lv_image_dsc_t){.header = {.magic = LV_IMAGE_HEADER_MAGIC,
                                          .cf = LV_COLOR_FORMAT_RGB565,
                                          .w = sw,
                                          .h = sh,
                                          .stride = sw * 2},
                               .data_size = (uint32_t)(sw * sh * 2),
                               .data = pixels};
        s->scale = k;
        redraw(s);
        break;
    }
    case LV_EVENT_DRAW_MAIN: {
        paint_t p = shore_paint(e);
        if (!im->data) {
            shore_box(p, 0, 0, p.w, p.h, 0, 0x384e71, 255);
            break;
        }
        lv_draw_image_dsc_t d;
        lv_draw_image_dsc_init(&d);
        d.src = im;
        d.scale_x = d.scale_y = s->scale * 256;
        d.antialias = false;
        d.pivot.x = d.pivot.y = 0;
        lv_area_t a = {p.x, p.y, p.x + im->header.w - 1, p.y + im->header.h - 1};
        lv_draw_image(p.layer, &d, &a);
        break;
    }
    default:
        break;
    }
}
shore_scene_t *shore_scene_create(lv_obj_t *parent)
{
    shore_scene_t *s = calloc(1, sizeof *s);
    if (!s)
        return NULL;
    s->minute = 1062;
    s->obj = shore_base(parent);
    if (!s->obj) {
        free(s);
        return NULL;
    }
    lv_obj_set_clickable(s->obj, false);
    lv_obj_add_event_cb(s->obj, scene_event, LV_EVENT_ALL, s);
    return s;
}
lv_obj_t *shore_scene_object(shore_scene_t *s)
{
    return s->obj;
}
uint32_t shore_scene_bytes(const shore_scene_t *s)
{
    return s->image.data ? s->image.data_size : 0;
}
void shore_scene_round(shore_scene_t *s, bool round)
{
    if (s->round != round) {
        s->round = round;
        redraw(s);
    }
}
void shore_scene_set(shore_scene_t *s, unsigned minute, unsigned height, unsigned bay,
                     unsigned phase)
{
    int m = minute % 1440, b = bay % 3, h = height > 1000 ? 1000 : (int)height;
    if (s->minute == m && s->height == h && s->bay == b && s->phase == phase)
        return;
    s->minute = m;
    s->height = h;
    s->bay = b;
    s->phase = phase;
    redraw(s);
}
