// SPDX-License-Identifier: MIT
#include "internal.h"
#include <string.h>
#define EXPORT(name) __attribute__((export_name(#name)))
#define MAX_SIDE 1024
#define MAX_PIXELS (1024 * 640)
static lv_display_t *display;
static lv_indev_t *mouse;
static lv_point_t pt;
static bool down;
static int width;
static uint16_t frame[MAX_PIXELS], buffer[MAX_SIDE * 24];
static shore_ui_t *ui;
static unsigned sequence;

static void flush(lv_display_t *d, const lv_area_t *a, uint8_t *map)
{
    int row = (a->x2 - a->x1 + 1) * 2;
    for (int y = a->y1; y <= a->y2; y++, map += row)
        memcpy(frame + y * width + a->x1, map, row);
    sequence++;
    lv_display_flush_ready(d);
}
static void read_pointer(lv_indev_t *in, lv_indev_data_t *data)
{
    (void)in;
    data->point = pt;
    data->state = down ? LV_INDEV_STATE_PRESSED : LV_INDEV_STATE_RELEASED;
}
EXPORT(boot) uint16_t *boot(int w, int h, int round)
{
    if (w < 140 || h < 140 || w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS)
        return NULL;
    shore_config_t c = SHORE_DEFAULT;
    if (!display) {
        lv_init();
        display = lv_display_create(w, h);
        lv_display_set_color_format(display, LV_COLOR_FORMAT_RGB565);
        lv_display_set_flush_cb(display, flush);
        lv_display_set_buffers(display, buffer, NULL, sizeof buffer,
                               LV_DISPLAY_RENDER_MODE_PARTIAL);
        mouse = lv_indev_create();
        lv_indev_set_type(mouse, LV_INDEV_TYPE_POINTER);
        lv_indev_set_read_cb(mouse, read_pointer);
        lv_indev_set_mode(mouse, LV_INDEV_MODE_EVENT);
    } else {
        down = false;
        lv_indev_read(mouse);
        c = shore_get(ui);
        lv_obj_delete(shore_object(ui));
        lv_display_set_resolution(display, w, h);
    }
    width = w;
    c.shape = round ? SHORE_ROUND : SHORE_RECT;
    ui = shore_create(lv_screen_active(), &c);
    lv_refr_now(display);
    return frame;
}
EXPORT(preview) uint16_t *preview(int minute)
{
    static uint16_t thumb[128 * 76];
    shore_art(thumb, 128, 76, minute, shore_level_cm(minute, 0) * 1000 / 312, 0, 0, false);
    return thumb;
}
EXPORT(redraw) unsigned redraw(void)
{
    lv_refr_now(display);
    return sequence;
}
EXPORT(tick) unsigned tick(unsigned ms)
{
    lv_tick_inc(ms);
    lv_timer_handler();
    return sequence;
}
EXPORT(touch) void touch(int x, int y, int pressed)
{
    pt.x = x;
    pt.y = y;
    down = pressed;
    lv_indev_read(mouse);
}
EXPORT(action) void action(int a)
{
    shore_action(ui, (shore_action_t)a);
}
EXPORT(set) void set(int minute, int speed, int bay, int playing)
{
    shore_config_t c = shore_get(ui);
    c.minute = minute;
    c.speed = speed;
    c.bay = bay;
    c.playing = playing;
    shore_set(ui, c);
}
EXPORT(get) int get(int i)
{
    shore_config_t c = shore_get(ui);
    switch (i) {
    case 0:
        return c.minute;
    case 1:
        return c.speed;
    case 2:
        return c.bay;
    case 3:
        return c.playing;
    case 4:
        return shore_level_cm(c.minute, c.bay);
    default:
        return -1;
    }
}
