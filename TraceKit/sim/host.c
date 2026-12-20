// SPDX-License-Identifier: MIT
#include "internal.h"
#include "shore_targets.h"
#include "shore_calibration.h"
#include "shore_meter.h"
#include "shore_light.h"
#include "shore_ruler.h"
#include "shore_keypad.h"
#include "shore_picker.h"
#include "shore_countdown.h"
#include "shore_touch_filter.h"
#include "shore_testcard.h"
#include "shore_desk.h"
#include "shore_feed.h"
#include "shore_guide_view.h"
#include "shore_sweep_view.h"
#include <string.h>
#define EXPORT(name) __attribute__((export_name(#name)))
#define MAX_SIDE 1024
#define MAX_PIXELS (1024 * 640)
static lv_display_t *display;
static lv_indev_t *mouse;
static lv_point_t pt;
static bool down;
static int width, height;
static shore_calibration_t *wizard;
static shore_config_t saved;
static shore_touch_map_t mapping;
static bool calibrated, rejected;
static uint16_t frame[MAX_PIXELS], buffer[MAX_SIDE * 24];
static shore_ui_t *ui;
static shore_countdown_t *countdown;
static unsigned finishes, edits;
static shore_desk_t *desk;
static shore_feed_t feed;
static unsigned page_events;
static shore_meter_t *meter;
static shore_light_t *light;
static shore_ruler_t *ruler;
static shore_picker_t *picker;
static unsigned picker_changes, picker_saves;
static unsigned ruler_events;
static unsigned light_events;
static int light_theme;
static shore_testcard_t *card;
static shore_config_t coast;
static int16_t samples[SHORE_METER_CAPACITY];
static unsigned sequence;
static uint32_t transferred;
static bool whole_scene;
static bool panel_buffer;
// Scratch lasts until the next row call. Keep the full map out of firmware.
EXPORT(target_row) const uint8_t *target_row(int y)
{
    static uint8_t row[MAX_SIDE];
    if (!ui || desk || card || wizard || picker || ruler)
        return NULL;
    size_t n = light   ? shore_light_target_row(light, y, row, sizeof(row))
               : meter ? shore_meter_target_row(meter, y, row, sizeof(row))
                       : shore_target_row(ui, y, row, sizeof(row));
    return n && n == (size_t)width ? row : NULL;
}
// Test option. Set before boot(). The normal simulator keeps the original
// buffer size so existing screenshots keep the same LVGL strip boundaries.
EXPORT(panel_rows) void panel_rows(int enable)
{
    panel_buffer = enable;
}
// Host only. Record the rectangles LVGL really handed to the flush callback.
// Coalesce adjacent DMA strips only if this leaves the exact area unchanged.
enum { MAX_AREAS = 128 };
static uint16_t areas[MAX_AREAS][4];
static int area_count;
static void record_area(const lv_area_t *a)
{
    if (area_count < 0)
        return;
    if (area_count > 0) {
        uint16_t *p = areas[area_count - 1];
        if (p[0] == a->x1 && p[2] == a->x2 && p[3] + 1 == a->y1) {
            p[3] = a->y2;
            return;
        }
    }
    if (area_count == MAX_AREAS) {
        area_count = -1;
        return;
    }
    uint16_t *p = areas[area_count++];
    p[0] = a->x1;
    p[1] = a->y1;
    p[2] = a->x2;
    p[3] = a->y2;
}
EXPORT(regions) const uint16_t *regions(void)
{
    return &areas[0][0];
}
// Returns -1 on overflow. Read regions() before the next display operation.
EXPORT(take_regions) int take_regions(void)
{
    int count = area_count;
    area_count = 0;
    return count;
}
EXPORT(partial) void partial(int enable)
{
    whole_scene = !enable;
    if (ui)
        shore_set_partial(ui, enable);
}

static void flush(lv_display_t *d, const lv_area_t *a, uint8_t *map)
{
    int row = (a->x2 - a->x1 + 1) * 2;
    for (int y = a->y1; y <= a->y2; y++, map += row)
        memcpy(frame + y * width + a->x1, map, row);
    transferred += (uint32_t)row * (a->y2 - a->y1 + 1);
    record_area(a);
    sequence++;
    lv_display_flush_ready(d);
}
static void read_pointer(lv_indev_t *in, lv_indev_data_t *data)
{
    (void)in;
    data->point = pt;
    data->state = down ? LV_INDEV_STATE_PRESSED : LV_INDEV_STATE_RELEASED;
}
static void remove_wizard(void)
{
    if (wizard) {
        lv_obj_delete(shore_calibration_object(wizard));
        wizard = NULL;
        shore_set(ui, saved);
    }
}
static void leave_meter(void)
{
    if (!meter)
        return;
    lv_obj_delete(shore_meter_object(meter));
    meter = NULL;
    lv_obj_set_hidden(shore_object(ui), false);
    shore_set(ui, coast);
}
static void light_changed(lv_event_t *e)
{
    (void)e;
    light_events++;
}
static void leave_light(void)
{
    if (!light)
        return;
    lv_obj_delete(shore_light_object(light));
    light = NULL;
    lv_obj_set_hidden(shore_object(ui), false);
    shore_set(ui, coast);
}
EXPORT(light_close) void light_close(void)
{
    if (!wizard && !down)
        leave_light();
}
/* The touch lab uses two isolated modules. It feeds the same sequence
 * of samples to real LVGL widgets with and without the board filter. */
static shore_touch_filter_t filter;
EXPORT(filter_init) int filter_init(int dead, int jump)
{
    if ((unsigned)dead > 12 || (unsigned)jump > 4095)
        return 0;
    shore_filter_config_t c = {(uint16_t)dead, (uint16_t)jump};
    return shore_touch_filter_init(&filter, &c);
}
EXPORT(filter_push) int filter_push(int x, int y)
{
    if ((unsigned)x > 65535 || (unsigned)y > 65535)
        return SHORE_FILTER_INVALID;
    shore_xy_t p = {(uint16_t)x, (uint16_t)y}, out;
    return shore_touch_filter_push(&filter, p, &out);
}
EXPORT(filter_end) int filter_end(void)
{
    return shore_touch_filter_finish(&filter);
}
EXPORT(filter_value) int filter_value(int i)
{
    if (i == 2)
        return filter.pending;
    if (!filter.active || (unsigned)i > 1)
        return -1;
    return i ? filter.last.y : filter.last.x;
}
EXPORT(filter_dial) int filter_dial(int i)
{
    return shore_light_sim_dial(light, i);
}
EXPORT(light_set) int light_set(int level, int kelvin, int on, int theme)
{
    if (!ui || picker || ruler || desk || wizard || meter || card || down || level < 1 ||
        level > 100 || kelvin < 2700 || kelvin > 6500 || kelvin % 100 || (unsigned)on > 1 ||
        (unsigned)theme > SHORE_OLED)
        return 0;
    shore_light_config_t cfg = {shore_get(ui).shape, (shore_theme_t)theme, {level, kelvin, on}};
    if (light) {
        if (theme != light_theme) {
            shore_light_theme(light, cfg.theme);
            light_theme = theme;
        }
        return shore_light_set(light, cfg.state);
    }
    light = shore_light_create(lv_screen_active(), &cfg);
    if (!light)
        return 0;
    coast = shore_get(ui);
    shore_config_t pause = coast;
    pause.playing = false;
    shore_set(ui, pause);
    lv_obj_set_hidden(shore_object(ui), true);
    lv_obj_add_event_cb(shore_light_object(light), light_changed, LV_EVENT_VALUE_CHANGED, NULL);
    light_events = 0;
    light_theme = theme;
    return 1;
}
EXPORT(light_large_touch) int light_large_touch(int enabled)
{
    shore_light_t *view = desk ? shore_desk_light(desk) : light;
    if (!view)
        return -1;
    if (enabled == -1)
        return shore_light_large_touch(view);
    return !down && (unsigned)enabled < 2 && shore_light_set_large_touch(view, enabled);
}
EXPORT(light_info) int light_info(int i)
{
    shore_light_state_t v;
    shore_light_mix_t mix;
    if (!shore_light_read(light, &v) || !shore_light_mix(v, 1023, &mix))
        return -1;
    switch (i) {
    case 0:
        return v.brightness;
    case 1:
        return v.kelvin;
    case 2:
        return v.on;
    case 3:
        return mix.warm;
    case 4:
        return mix.cool;
    case 5:
        return (int)light_events;
    case 6:
        return light_theme;
    default:
        return -1;
    }
}
EXPORT(meter_data) int16_t *meter_data(void)
{
    return samples;
}
// Replace the active view only after the entire new history validates.
static int open_history(int kind, int theme, int first, int interval, int n, bool gaps)
{
    if (!ui || picker || ruler || desk || wizard || card || light || down ||
        (unsigned)kind > SHORE_VOLTAGE || (unsigned)theme > SHORE_OLED || (unsigned)first >= 1440 ||
        interval < 1 || interval > 15 || n < 1 || n > SHORE_METER_CAPACITY)
        return 0;
    shore_meter_config_t cfg = {(shore_quantity_t)kind, shore_get(ui).shape, (shore_theme_t)theme,
                                (uint16_t)first, (uint8_t)interval};
    shore_meter_t *next = shore_meter_create(lv_screen_active(), &cfg);
    if (!next)
        return 0;
    bool ok = gaps ? shore_meter_load_slots(next, first, samples, n)
                   : shore_meter_load(next, first, samples, n);
    if (!ok) {
        lv_obj_delete(shore_meter_object(next));
        return 0;
    }
    if (meter)
        lv_obj_delete(shore_meter_object(meter));
    else {
        coast = shore_get(ui);
        shore_config_t pause = coast;
        pause.playing = false;
        shore_set(ui, pause);
        lv_obj_set_hidden(shore_object(ui), true);
    }
    meter = next;
    return 1;
}
EXPORT(meter_open) int meter_open(int kind, int theme, int first, int interval, int n)
{
    return open_history(kind, theme, first, interval, n, false);
}
EXPORT(meter_slots) int meter_slots(int kind, int theme, int first, int interval, int n)
{
    return open_history(kind, theme, first, interval, n, true);
}
EXPORT(meter_gap) int meter_gap(void)
{
    return !wizard && shore_meter_push_gap(meter);
}
EXPORT(meter_at) int meter_at(int minute, int value)
{
    return !wizard && shore_meter_push_at(meter, minute, value);
}
EXPORT(meter_fill) int meter_fill(int minute, int value)
{
    return !wizard && shore_meter_fill_at(meter, minute, value);
}
EXPORT(meter_close) void meter_close(void)
{
    if (!wizard && !down)
        leave_meter();
}
EXPORT(meter_push) int meter_push(int value)
{
    return !wizard && shore_meter_push(meter, value);
}
EXPORT(meter_pick) int meter_pick(int index)
{
    return !wizard && shore_meter_select(meter, index);
}
EXPORT(meter_style) void meter_style(int theme)
{
    shore_meter_theme(meter, (shore_theme_t)theme);
}
EXPORT(meter_detail) int meter_detail(int enable)
{
    if (wizard || down || !meter)
        return 0;
    shore_meter_set_detail(meter, enable != 0);
    return 1;
}
EXPORT(meter_info) int meter_info(int field)
{
    shore_reading_t r;
    if (!shore_meter_read(meter, &r))
        return -1;
    switch (field) {
    case 0:
        return r.count;
    case 1:
        return r.index;
    case 2:
        return r.minute;
    case 3:
        return r.value;
    case 4:
        return r.minimum;
    case 5:
        return r.mean;
    case 6:
        return r.maximum;
    case 7:
        return r.latest;
    case 8:
        return r.valid_count;
    case 9:
        return shore_meter_window(meter).detail;
    case 10:
        return shore_meter_window(meter).first;
    case 11:
        return shore_meter_window(meter).count;
    default:
        return -1;
    }
}
static void on_picker(lv_event_t *ev)
{
    if (lv_event_get_code(ev) == LV_EVENT_READY)
        picker_saves++;
    else
        picker_changes++;
}
EXPORT(picker_mount)
int picker_mount(int theme, int hue, int sat, int v, uint32_t a, uint32_t b, uint32_t c, uint32_t d)
{
    if (!ui || down || desk || light || card || wizard || meter || ruler ||
        (unsigned)theme > SHORE_OLED || (unsigned)hue >= 3600 || (unsigned)sat > 1000 ||
        (unsigned)v > 1000)
        return 0;
    shore_config_t pause = shore_get(ui);
    shore_picker_config_t cfg = {pause.shape, (shore_theme_t)theme, {hue, sat, v}, {a, b, c, d}};
    if (picker)
        return shore_picker_configure(picker, &cfg);
    picker = shore_picker_create(lv_screen_active(), &cfg);
    if (!picker)
        return 0;
    picker_changes = picker_saves = 0;
    lv_obj_add_event_cb(shore_picker_object(picker), on_picker, LV_EVENT_READY, NULL);
    lv_obj_add_event_cb(shore_picker_object(picker), on_picker, LV_EVENT_VALUE_CHANGED, NULL);
    pause.playing = false;
    shore_set(ui, pause);
    lv_obj_set_hidden(shore_object(ui), true);
    return 1;
}
EXPORT(picker_info) int picker_info(int i)
{
    shore_picker_config_t c;
    if (!shore_picker_read(picker, &c))
        return -1;
    if (i < 10) {
        shore_swatch_t sw;
        shore_hsv_color(c.hsv, &sw);
        const int fields[] = {c.hsv.hue, c.hsv.saturation, c.hsv.value,  sw.rgb,
                              sw.rgb565, picker_changes,   picker_saves, c.theme};
        return (unsigned)i < 8 ? fields[i] : -1;
    }
    if (i < 14)
        return c.slots[i - 10];
    shore_picker_geometry_t g;
    if (!shore_picker_geometry(picker, &g))
        return -1;
    if (i >= 30 && i < 38)
        return i % 2 ? g.slots[(i - 30) / 2].y : g.slots[(i - 30) / 2].x;
    const int geom[] = {g.center.x,    g.center.y,      g.radius,     g.track_start.x,
                        g.track_end.x, g.track_start.y, g.slot_radius};
    return i >= 20 && i < 27 ? geom[i - 20] : -1;
}
EXPORT(picker_set) int picker_set(int hue, int s, int v)
{
    return !down && (unsigned)hue < 3600 && (unsigned)s <= 1000 && (unsigned)v <= 1000 &&
           shore_picker_set(picker, (shore_hsv_t){hue, s, v});
}
EXPORT(picker_rgb) int picker_rgb(uint32_t color)
{
    return !down && shore_picker_set_rgb(picker, color);
}
EXPORT(picker_slot) int picker_slot(int i, int store)
{
    return !down && (store ? shore_picker_store(picker, i) : shore_picker_recall(picker, i));
}
EXPORT(picker_key) int picker_key(int i)
{
    const uint32_t keys[] = {LV_KEY_LEFT, LV_KEY_RIGHT, LV_KEY_UP, LV_KEY_DOWN, '+',
                             '-',         '1',          '2',       '3',         '4'};
    if (!picker || down || (unsigned)i >= 10)
        return 0;
    uint32_t key = keys[i];
    lv_obj_send_event(shore_picker_object(picker), LV_EVENT_KEY, &key);
    return 1;
}
static void on_ruler_change(lv_event_t *e)
{
    (void)e;
    ruler_events++;
}
EXPORT(ruler_mount)
int ruler_mount(int theme, int mode, int lo, int hi, int step, int value, int decimals)
{
    if (!ui || picker || down || desk || light || card || wizard || meter ||
        (unsigned)decimals > 2 || (unsigned)theme > SHORE_OLED ||
        (unsigned)mode > SHORE_RULER_NUMBER)
        return 0;
    shore_config_t pause = shore_get(ui);
    shore_ruler_config_t c = {
        pause.shape, (shore_theme_t)theme, (shore_ruler_mode_t)mode, lo, hi, step,
        value,       (uint8_t)decimals};
    if (ruler)
        return shore_ruler_configure(ruler, &c);
    ruler = shore_ruler_create(lv_screen_active(), &c);
    if (!ruler)
        return 0;
    ruler_events = 0;
    lv_obj_add_event_cb(shore_ruler_object(ruler), on_ruler_change, LV_EVENT_VALUE_CHANGED, NULL);
    pause.playing = false;
    shore_set(ui, pause);
    lv_obj_set_hidden(shore_object(ui), true);
    return 1;
}
EXPORT(ruler_info) int ruler_info(int i)
{
    shore_ruler_config_t c;
    if (!shore_ruler_read(ruler, &c))
        return INT32_MIN;
    switch (i) {
    case 0:
        return c.value;
    case 1:
        return (int)ruler_events;
    case 2:
        return c.minimum;
    case 3:
        return c.maximum;
    case 4:
        return c.step;
    case 5:
        return c.decimals;
    case 6:
        return (int)c.mode;
    case 7:
        return (int)c.theme;
    default:
        return INT32_MIN;
    }
}
EXPORT(keypad_open) int keypad_open(void)
{
    return !down && shore_ruler_edit(ruler);
}
EXPORT(keypad_info) int keypad_info(int i)
{
    shore_entry_t e;
    if (!shore_keypad_read(shore_ruler_keypad(ruler), &e))
        return -1;
    if (i == 0)
        return e.status;
    if (i == 1)
        return e.value;
    if (i == 2)
        return e.replace;
    return i >= 10 && i < 20 ? e.text[i - 10] : -1;
}
EXPORT(keypad_press) int keypad_press(int key)
{
    return !down && shore_keypad_press(shore_ruler_keypad(ruler), key);
}
EXPORT(keypad_area) int keypad_area(int key, int field)
{
    lv_area_t a;
    if (!shore_keypad_area(shore_ruler_keypad(ruler), key, &a))
        return -1;
    return field == 0 ? a.x1 : field == 1 ? a.y1 : field == 2 ? a.x2 : field == 3 ? a.y2 : -1;
}
EXPORT(ruler_set) int ruler_set(int v)
{
    return shore_ruler_set(ruler, v);
}
EXPORT(ruler_nudge) int ruler_nudge(int n)
{
    return shore_ruler_nudge(ruler, n);
}
EXPORT(ruler_key) int ruler_key(int index)
{
    static const uint32_t keys[] = {LV_KEY_LEFT, LV_KEY_RIGHT, LV_KEY_DOWN,
                                    LV_KEY_UP,   LV_KEY_HOME,  LV_KEY_END};
    if (!ruler || down || (unsigned)index >= sizeof keys / sizeof keys[0])
        return 0;
    uint32_t key = keys[index];
    lv_obj_send_event(shore_ruler_object(ruler), LV_EVENT_KEY, &key);
    return 1;
}
EXPORT(boot) uint16_t *boot(int w, int h, int round)
{
    if (w < 128 || h < 128 || w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS)
        return NULL;
    if ((round && w != h) || w * 10 > h * 28 || h * 10 > w * 28)
        return NULL;
    shore_config_t c = SHORE_DEFAULT;
    if (!display) {
        lv_init();
        display = lv_display_create(w, h);
        lv_display_set_color_format(display, LV_COLOR_FORMAT_RGB565);
        lv_display_set_flush_cb(display, flush);
        mouse = lv_indev_create();
        lv_indev_set_type(mouse, LV_INDEV_TYPE_POINTER);
        lv_indev_set_read_cb(mouse, read_pointer);
        lv_indev_set_mode(mouse, LV_INDEV_MODE_EVENT);
    } else {
        remove_wizard();
        if (countdown) {
            lv_obj_delete(shore_countdown_object(countdown));
            countdown = NULL;
        }
        if (picker) {
            shore_picker_cancel_touch(picker);
            lv_obj_delete(shore_picker_object(picker));
            picker = NULL;
        }
        if (ruler) {
            shore_ruler_cancel_touch(ruler);
            lv_obj_delete(shore_ruler_object(ruler));
            ruler = NULL;
        }
        if (card) {
            shore_testcard_cancel_touch(card);
            lv_obj_delete(shore_testcard_object(card));
            card = NULL;
        }
        shore_light_cancel_touch(light);
        leave_light();
        shore_meter_cancel_touch(meter);
        leave_meter();
        shore_cancel_touch(ui);
        down = false;
        lv_indev_read(mouse);
        c = shore_get(ui);
        if (desk) {
            lv_obj_delete(shore_desk_object(desk));
            desk = NULL;
            shore_feed_init(&feed, NULL);
        } else
            lv_obj_delete(shore_object(ui));
        lv_display_set_resolution(display, w, h);
    }
    size_t capacity = panel_buffer ? w * 24 * sizeof buffer[0] : sizeof buffer;
    lv_display_set_buffers(display, buffer, NULL, capacity, LV_DISPLAY_RENDER_MODE_PARTIAL);
    calibrated = rejected = false;
    height = h;
    width = w;
    area_count = 0;
    c.shape = round ? SHORE_ROUND : SHORE_RECT;
    ui = shore_create(lv_screen_active(), &c);
    if (!ui)
        return NULL;
    shore_set_partial(ui, !whole_scene);
    lv_refr_now(display);
    return frame;
}
static void count_event(lv_event_t *e)
{
    if (lv_event_get_code(e) == LV_EVENT_READY)
        ++finishes;
    else
        ++edits;
}
EXPORT(countdown_boot) uint16_t *countdown_boot(int w, int h, int round, int theme, int seconds)
{
    if ((unsigned)theme > SHORE_OLED || seconds < 1 || seconds > 3600)
        return NULL;
    uint16_t *ptr = boot(w, h, round);
    if (!ptr)
        return NULL;
    shore_config_t c = shore_get(ui);
    c.playing = false;
    shore_set(ui, c);
    lv_obj_set_hidden(shore_object(ui), true);
    shore_countdown_config_t cfg = {c.shape, (shore_theme_t)theme, seconds};
    countdown = shore_countdown_create(lv_screen_active(), &cfg);
    if (!countdown)
        return NULL;
    edits = finishes = 0;
    lv_obj_t *obj = shore_countdown_object(countdown);
    lv_obj_add_event_cb(obj, count_event, LV_EVENT_READY, NULL);
    lv_obj_add_event_cb(obj, count_event, LV_EVENT_VALUE_CHANGED, NULL);
    lv_refr_now(display);
    return ptr;
}
static shore_countdown_t *current_timer(void)
{
    return desk ? shore_desk_countdown(desk) : countdown;
}
EXPORT(desk_countdown) int desk_countdown(int seconds)
{
    if (!desk || down)
        return 0;
    shore_countdown_t *m = shore_desk_add_countdown(desk, seconds);
    if (!m)
        return 0;
    edits = finishes = 0;
    lv_obj_t *obj = shore_countdown_object(m);
    lv_obj_add_event_cb(obj, count_event, LV_EVENT_READY, NULL);
    lv_obj_add_event_cb(obj, count_event, LV_EVENT_VALUE_CHANGED, NULL);
    return 1;
}
EXPORT(desk_time_area) int desk_time_area(int i)
{
    lv_area_t a;
    if (!shore_desk_countdown_area(desk, &a) || (unsigned)i >= 4)
        return -1;
    int coords[] = {a.x1, a.y1, a.x2, a.y2};
    return coords[i];
}
EXPORT(countdown_info) int countdown_info(int field)
{
    shore_countdown_state_t s;
    if (!shore_countdown_read(current_timer(), &s))
        return -1;
    if ((unsigned)field < 6) {
        int info[] = {s.seconds, s.remaining_ms, s.phase, s.preview, finishes, edits};
        return info[field];
    }
    shore_countdown_geometry_t g;
    if (!shore_countdown_geometry(current_timer(), &g))
        return -1;
    int geo[] = {g.center.x, g.center.y, g.radius, g.start, g.span, g.buttons[0].x,
                 g.buttons[0].y, g.buttons[1].x, g.buttons[1].y, g.buttons[2].x, g.buttons[2].y};
    return field >= 6 && field <= 16 ? geo[field - 6] : -1;
}
EXPORT(countdown_set) int countdown_set(int seconds)
{
    return shore_countdown_set(current_timer(), seconds);
}
EXPORT(countdown_key) int countdown_key(int action)
{
    return shore_countdown_action(current_timer(), (shore_countdown_action_t)action);
}
EXPORT(countdown_theme) void countdown_theme(int theme)
{
    shore_countdown_theme(countdown, (shore_theme_t)theme);
}
// Run in a separate instance so the live sensor history and screen stay put.
EXPORT(card_boot) uint16_t *card_boot(int w, int h, int round, int rows)
{
    if (rows < 4 || rows > 48 || (rows & 1) || w < 128 || w > MAX_SIDE ||
        w * rows > (int)(sizeof buffer / sizeof buffer[0]))
        return NULL;
    uint16_t *ptr = boot(w, h, round);
    if (!ptr)
        return NULL;
    shore_config_t c = shore_get(ui);
    c.playing = false;
    shore_set(ui, c);
    lv_obj_set_hidden(shore_object(ui), true);
    lv_display_set_buffers(display, buffer, NULL, w * rows * sizeof buffer[0],
                           LV_DISPLAY_RENDER_MODE_PARTIAL);
    card = shore_testcard_create(lv_screen_active(), round ? SHORE_ROUND : SHORE_RECT);
    if (!card)
        return NULL;
    lv_refr_now(display);
    return ptr;
}
EXPORT(card_get) int card_get(int field)
{
    if (!card)
        return -1;
    shore_card_state_t s = shore_testcard_read(card);
    switch (field) {
    case 0:
        return s.hits;
    case 1:
        return s.seen ? s.x : -1;
    case 2:
        return s.seen ? s.y : -1;
    case 3:
        return s.pressed;
    default: {
        int x, y;
        return field >= 4 && field < 9 && shore_testcard_target(card, field - 4, &x, &y)
                   ? x | (y << 16)
                   : -1;
    }
    }
}
EXPORT(card_clear) void card_clear(void)
{
    shore_testcard_reset(card);
}
EXPORT(preview) uint16_t *preview(int minute, int bay)
{
    static uint16_t thumb[128 * 76];
    shore_art(thumb, 128, 76, (unsigned)minute % 1440,
              shore_level_cm((unsigned)minute, bay) * 1000 / 312, (unsigned)bay % 3, 0, false,
              NULL);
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
    if (down)
        lv_indev_read(mouse);
    lv_timer_handler();
    return sequence;
}
static void send_pointer(int x, int y, int pressed)
{
    pt.x = x;
    pt.y = y;
    down = pressed;
    lv_indev_read(mouse);
}
void cancel(void);
EXPORT(cal_begin) int cal_begin(void)
{
    if (!ui || picker || desk || ruler || wizard || card)
        return 0;
    cancel();
    saved = shore_get(ui);
    wizard =
        shore_calibration_create(lv_screen_active(), width, height, saved.shape == SHORE_ROUND);
    if (!wizard)
        return 0;
    shore_config_t paused = saved;
    paused.playing = false;
    shore_set(ui, paused);
    calibrated = rejected = false;
    return 1;
}
EXPORT(cal_clear) void cal_clear(void)
{
    cancel();
    remove_wizard();
    calibrated = rejected = false;
}
EXPORT(cal_info) int cal_info(int field)
{
    if (field == 0)
        return wizard ? 1 + shore_calibration_state(wizard) : calibrated ? 4 : 0;
    if (calibrated && field == 4)
        return mapping.error_px;
    if (!wizard)
        return -1;
    unsigned step = shore_calibration_step(wizard);
    if (field == 1)
        return step;
    if (field == 5)
        return shore_calibration_error(wizard);
    shore_touch_map_t m;
    if (field == 4 && shore_calibration_result(wizard, &m, NULL))
        return m.error_px;
    shore_xy_t target;
    if (!shore_touch_target(width, height, saved.shape == SHORE_ROUND, step, &target))
        return -1;
    return field == 2 ? target.x : field == 3 ? target.y : -1;
}
/* Inspect the corrected position without generating another input event. */
EXPORT(cal_project) int cal_project(int x, int y)
{
    if (!calibrated || (unsigned)x > 65535 || (unsigned)y > 65535)
        return -1;
    shore_xy_t result;
    if (!shore_touch_map(&mapping, (shore_xy_t){(uint16_t)x, (uint16_t)y}, &result))
        return -1;
    return result.x | (result.y << 16);
}
/* The raw entry point permits tests with arbitrary sensor geometry.
 * The browser uses the same path with a synthetic 12-bit controller. */
EXPORT(cal_raw) void cal_raw(int x, int y, int pressed)
{
    if (rejected) {
        if (!pressed)
            rejected = false;
        return;
    }
    if ((unsigned)x > 65535 || (unsigned)y > 65535) {
        cancel();
        rejected = pressed;
        return;
    }
    shore_xy_t raw = {(uint16_t)x, (uint16_t)y};
    if (wizard) {
        if (shore_calibration_feed(wizard, pressed, raw) == SHORE_CAL_DONE) {
            calibrated = shore_calibration_result(wizard, &mapping, NULL);
            remove_wizard();
        }
        return;
    }
    if (!calibrated)
        return;
    shore_xy_t mapped;
    if (!shore_touch_map(&mapping, raw, &mapped)) {
        cancel();
        rejected = pressed;
        return;
    }
    send_pointer(mapped.x, mapped.y, pressed);
}
EXPORT(touch) void touch(int x, int y, int pressed)
{
    if (!wizard && !calibrated) {
        send_pointer(x, y, pressed);
        return;
    }
    x = bound(x, 0, width - 1);
    y = bound(y, 0, height - 1);
    int rx = 3820 - (3420 * y + (height - 1) / 2) / (height - 1) +
             (101 * x + (width - 1) / 2) / (width - 1);
    int ry = 153 + (3660 * x + (width - 1) / 2) / (width - 1) +
             (118 * y + (height - 1) / 2) / (height - 1);
    cal_raw(rx, ry, pressed);
}
EXPORT(cancel) void cancel(void)
{
    shore_countdown_cancel_touch(countdown);
    shore_picker_cancel_touch(picker);
    shore_ruler_cancel_touch(ruler);
    shore_desk_cancel_touch(desk);
    if (wizard)
        shore_calibration_cancel(wizard);
    rejected = false;
    shore_testcard_cancel_touch(card);
    shore_light_cancel_touch(light);
    shore_meter_cancel_touch(meter);
    shore_cancel_touch(ui);
    down = false;
    lv_indev_reset(mouse, NULL);
    lv_indev_read(mouse);
    lv_obj_invalidate(shore_object(ui));
}
static void desk_changed(lv_event_t *e)
{
    (void)e;
    ++page_events;
}
EXPORT(desk_open)
int desk_open(int kind, int theme, int first, int interval, int count, int index, int detail,
              int level, int kelvin, int on, int lamp_theme)
{
    if (!ui || picker || wizard || ruler || card || meter || light || desk || countdown || down ||
        (unsigned)kind > 2 || (unsigned)theme > 2 || (unsigned)lamp_theme > 2 ||
        (unsigned)first >= 1440 || interval < 1 || interval > 15 || count < 1 ||
        count > SHORE_METER_CAPACITY || index < 0 || index >= count || (unsigned)detail > 1 ||
        (unsigned)on > 1 || level < 1 || level > 100 || kelvin < 2700 || kelvin > 6500 ||
        kelvin % 100)
        return 0;
    shore_desk_config_t cfg = SHORE_DESK_DEFAULT;
    cfg.coast = shore_get(ui);
    cfg.meter = (shore_meter_config_t){kind, cfg.coast.shape, theme, first, interval};
    cfg.light = (shore_light_config_t){cfg.coast.shape, lamp_theme, {level, kelvin, on}};
    shore_desk_t *next = shore_desk_create(lv_screen_active(), &cfg);
    if (!next)
        return 0;
    shore_meter_t *m = shore_desk_meter(next);
    if (!shore_meter_load_slots(m, first, samples, count) || !shore_meter_select(m, index)) {
        lv_obj_delete(shore_desk_object(next));
        return 0;
    }
    shore_meter_set_detail(m, detail);
    shore_sim_restore(shore_desk_coast(next), shore_sim_clock(ui, 0), shore_sim_clock(ui, 1), 0, 0);
    lv_obj_delete(shore_object(ui));
    desk = next;
    shore_feed_init(&feed, desk);
    ui = shore_desk_coast(desk);
    shore_set_partial(ui, !whole_scene);
    page_events = 0;
    lv_obj_add_event_cb(shore_desk_object(desk), desk_changed, LV_EVENT_VALUE_CHANGED, NULL);
    shore_desk_refresh(desk);
    return 1;
}
EXPORT(desk_add)
int desk_add(int kind, int theme, int first, int interval, int count, int index, int detail)
{
    if (!desk || down || (unsigned)kind > 2 || (unsigned)theme > 2 || (unsigned)first >= 1440 ||
        interval < 1 || interval > 15 || count < 1 || count > SHORE_METER_CAPACITY || index < 0 ||
        index >= count || (unsigned)detail > 1)
        return 0;
    for (int i = 0; i < count; i++) {
        int v = samples[i];
        if (v != SHORE_METER_MISSING &&
            (v < (kind == 0 ? -9999 : 0) || v > (kind == 1 ? 1000 : 9999)))
            return 0;
    }
    shore_meter_config_t cfg = {kind, shore_get(ui).shape, theme, first, interval};
    shore_meter_t *m = shore_desk_add_sensor(desk, &cfg);
    if (!m || !shore_meter_load_slots(m, first, samples, count) || !shore_meter_select(m, index))
        return 0;
    shore_meter_set_detail(m, detail);
    shore_desk_refresh_sensor(desk, kind);
    return 1;
}
EXPORT(desk_sensor) int desk_sensor(int kind)
{
    return !down && shore_desk_open_sensor(desk, (shore_quantity_t)kind);
}
EXPORT(feed_apply) int feed_apply(int kind, uint32_t slot, int value)
{
    return shore_feed_apply(&feed, (shore_sample_t){(shore_quantity_t)kind, slot, value});
}
EXPORT(feed_last) uint32_t feed_last(int kind)
{
    return shore_feed_last(&feed, (shore_quantity_t)kind);
}
EXPORT(feed_info) int feed_info(int kind, int field)
{
    shore_meter_t *m = shore_desk_sensor(desk, (shore_quantity_t)kind);
    shore_reading_t r;
    if (!shore_meter_read(m, &r))
        return -1;
    switch (field) {
    case 0:
        return r.count;
    case 1:
        return r.index;
    case 2:
        return r.minute;
    case 3:
        return r.value;
    case 4:
        return r.valid_count;
    default:
        return field >= 5 && field < 5 + r.count ? shore_meter_sample(m, field - 5) : INT32_MIN;
    }
}
EXPORT(desk_push) int desk_push(int kind, int value)
{
    shore_meter_t *m = shore_desk_sensor(desk, (shore_quantity_t)kind);
    if (!m ||
        !(value == SHORE_METER_MISSING ? shore_meter_push_gap(m) : shore_meter_push(m, value)))
        return 0;
    shore_desk_refresh_sensor(desk, (shore_quantity_t)kind);
    return 1;
}
EXPORT(desk_show) int desk_show(int page)
{
    return !down && shore_desk_show(desk, (shore_page_t)page);
}
EXPORT(compare_info) double compare_info(int field)
{
    shore_comparison_t r;
    if (!shore_desk_compare_read(desk, &r))
        return -1;
    switch (field) {
    case 0:
        return (double)r.first;
    case 1:
        return (double)r.time;
    case 2:
        return (double)r.last;
    case 3:
        return r.installed;
    case 4:
        return r.scheduled;
    case 5:
        return r.following;
    default:
        return field >= 6 && field <= 8 ? r.value[field - 6] : -1;
    }
}
EXPORT(compare_day) int compare_day(int k, uint32_t day)
{
    shore_meter_t *m = shore_desk_sensor(desk, (shore_quantity_t)k);
    if (!m || down)
        return 0;
    shore_meter_set_day(m, day);
    shore_desk_refresh_sensor(desk, (shore_quantity_t)k);
    return 1;
}
EXPORT(compare_seek) int compare_seek(double t)
{
    return !down && t >= -9007199254740991.0 && t <= 9007199254740991.0 &&
           shore_desk_compare_seek(desk, (int64_t)t);
}
EXPORT(compare_step) int compare_step(int dir)
{
    if (down || !desk || shore_desk_page(desk) != SHORE_DESK_COMPARE)
        return 0;
    if (!dir) {
        shore_desk_compare_latest(desk);
        return 1;
    }
    return shore_desk_compare_step(desk, dir);
}
EXPORT(desk_info) int desk_info(int i)
{
    if (!desk)
        return -1;
    shore_reading_t r;
    shore_light_state_t v;
    shore_light_read(shore_desk_light(desk), &v);
    shore_meter_read(shore_desk_meter(desk), &r);
    switch (i) {
    case 0:
        return (int)shore_desk_page(desk);
    case 1:
        return r.index;
    case 2:
        return r.value;
    case 3:
        return shore_meter_window(shore_desk_meter(desk)).detail;
    case 4:
        return v.brightness;
    case 5:
        return v.kelvin;
    case 6:
        return v.on;
    case 7:
        return (int)page_events;
    case 8:
        return (int)shore_desk_quantity(desk);
    case 9:
        return r.minute;
    case 10:
        return r.count;
    default:
        return -1;
    }
}
EXPORT(palette)
int palette(int enabled, uint32_t panel, uint32_t text, uint32_t accent, uint32_t marker)
{
    shore_palette_t colors = {panel, text, accent, marker};
    const shore_palette_t *p = enabled ? &colors : NULL;
    if (!ui || down || wizard || card || (unsigned)enabled > 1)
        return 0;
    if (countdown)
        return shore_countdown_palette(countdown, p);
    if (desk)
        return shore_desk_palette(desk, p);
    if (light)
        return shore_light_palette(light, p);
    if (meter)
        return shore_meter_palette(meter, p);
    if (picker)
        return shore_picker_palette(picker, p);
    if (ruler)
        return shore_ruler_palette(ruler, p);
    return shore_ui_palette(ui, p);
}
EXPORT(style) void style(int theme, int panorama, int still)
{
    shore_config_t c = shore_get(ui);
    c.theme = (shore_theme_t)theme;
    c.panorama = panorama;
    c.still = still;
    shore_set(ui, c);
}
static shore_ui_t *clock_view(void)
{
    if (!ui || meter || light || picker || ruler || wizard || card)
        return NULL;
    return desk ? shore_desk_coast(desk) : ui;
}
EXPORT(large_touch) int large_touch(int enabled)
{
    shore_ui_t *view = clock_view();
    if (!view)
        return -1;
    if (enabled == -1)
        return shore_large_touch(view);
    return !down && (unsigned)enabled < 2 && shore_set_large_touch(view, enabled);
}

/* TraceKit uses separate, event-mode WASM instances for the two trials.
 * tick() rereads the previous pointer. Advancing to a recorded timestamp
 * must never synthesize a press, particularly just before a release. */
static struct {
    shore_touch_filter_t filter;
    shore_xy_t point;
    unsigned elapsed, count;
    int long_at, target;
    bool ready, round, cancelled;
} trial;
static void note_long_press(lv_event_t *event)
{
    (void)event;
    if (trial.ready && trial.long_at < 0)
        trial.long_at = (int)trial.elapsed;
}
EXPORT(trial_boot)
uint16_t *trial_boot(int w, int h, int round, int threshold, int large, int dead, int jump)
{
    static bool attached;
    if ((unsigned)round > 1 || (unsigned)large > 1 || threshold < 150 || threshold > 1500 ||
        (unsigned)dead > 12 || (unsigned)jump > 4095 || (jump && jump <= dead))
        return NULL;
    trial.ready = false;
    if (down)
        cancel();
    uint16_t *ptr = boot(w, h, round);
    if (!ptr)
        return NULL;
    shore_config_t c = SHORE_DEFAULT;
    c.shape = round ? SHORE_ROUND : SHORE_RECT;
    c.playing = false;
    c.still = true;
    shore_set(ui, c);
    if (!shore_set_large_touch(ui, large))
        return NULL;
    if (!attached) {
        lv_indev_add_event_cb(mouse, note_long_press, LV_EVENT_LONG_PRESSED, NULL);
        attached = true;
    }
    lv_indev_set_long_press_time(mouse, (uint16_t)threshold);
    memset(&trial, 0, sizeof trial);
    shore_filter_config_t cfg = {(uint16_t)dead, (uint16_t)jump};
    trial.ready = shore_touch_filter_init(&trial.filter, &cfg);
    trial.round = round;
    trial.long_at = -1;
    lv_refr_now(display);
    return trial.ready ? ptr : NULL;
}
/* Absolute milliseconds relative to the first down. The final up is a
 * separate read even when it has the same timestamp as the last down. */
EXPORT(trial_step) int trial_step(unsigned ms, int x, int y, int pressed)
{
    if (!trial.ready || ms > 600000 || ms < trial.elapsed || (unsigned)pressed > 1 ||
        (!trial.count && (ms != 0 || !pressed)))
        return 0;
    if (pressed) {
        if (trial.count >= 512 || (unsigned)x >= (unsigned)width || (unsigned)y >= (unsigned)height)
            return 0;
        int dx = 2 * x + 1 - width, dy = 2 * y + 1 - height;
        if (trial.round && dx * dx + dy * dy > width * width)
            return 0;
        if (!trial.count) {
            const uint8_t *row = target_row(y);
            trial.target = row ? row[x] : 0;
        }
    }
    lv_tick_inc(ms - trial.elapsed);
    trial.elapsed = ms;
    if (pressed) {
        shore_touch_filter_push(&trial.filter, (shore_xy_t){x, y}, &trial.point);
        trial.count++;
        send_pointer(trial.point.x, trial.point.y, true);
    } else {
        trial.cancelled = !shore_touch_filter_finish(&trial.filter);
        if (trial.cancelled)
            cancel();
        else
            send_pointer(trial.point.x, trial.point.y, false);
        trial.ready = false;
    }
    return 1;
}
EXPORT(trial_info) int trial_info(int field)
{
    const int values[] = {trial.long_at, trial.target, trial.point.x, trial.point.y,
                          trial.cancelled, (int)trial.count, (int)trial.elapsed};
    return (unsigned)field < sizeof values / sizeof values[0] ? values[field] : -1;
}
EXPORT(wheel_open) int wheel_open(void)
{
    return !down && shore_edit_time(clock_view());
}
EXPORT(wheel_info) int wheel_info(int i)
{
    shore_ui_t *view = clock_view();
    if (!view)
        return -1;
    if (i == 12 || i == 13)
        return shore_sim_speed_center(view, i - 12);
    shore_timewheel_t *wheel = shore_time_editor(view);
    shore_timewheel_config_t c;
    if (!shore_timewheel_read(wheel, &c))
        return -1;
    if (i == 0)
        return c.minute;
    shore_timewheel_geometry_t g;
    if (!shore_timewheel_geometry(wheel, &g))
        return -1;
    const int values[] = {c.minute,   g.hour.x,   g.minute.x, g.hour.y,       g.pitch, g.cancel.x,
                          g.cancel.y, g.accept.x, g.accept.y, g.minute_focus, g.rows,  c.step};
    return (unsigned)i < sizeof values / sizeof values[0] ? values[i] : -1;
}
EXPORT(wheel_set) int wheel_set(int minute)
{
    return !down && shore_timewheel_set(shore_time_editor(clock_view()), minute);
}
EXPORT(wheel_key) int wheel_key(int i)
{
    const uint32_t keys[] = {LV_KEY_LEFT, LV_KEY_RIGHT, LV_KEY_UP,
                             LV_KEY_DOWN, LV_KEY_ENTER, LV_KEY_ESC};
    shore_timewheel_t *wheel = shore_time_editor(clock_view());
    if (!wheel || down || (unsigned)i >= sizeof keys / sizeof keys[0])
        return 0;
    uint32_t key = keys[i];
    lv_obj_send_event(shore_timewheel_object(wheel), LV_EVENT_KEY, &key);
    return 1;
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
EXPORT(scene_clock) uint32_t scene_clock(int field)
{
    return shore_sim_clock(ui, field);
}
EXPORT(scene_restore)
int scene_restore(uint32_t phase, uint32_t fraction, unsigned idle, unsigned hidden)
{
    return ui && !meter && !light && !wizard && !card && !down &&
           shore_sim_restore(ui, phase, fraction, idle, hidden);
}
/* Used in an independent WASM instance so a guide never disturbs a replay. */
static shore_guide_t guided;
static lv_obj_t *guide_layer;
static char guide_log[16384];
static size_t guide_used;
static bool collect_line(void *ctx, const char *line)
{
    (void)ctx;
    size_t n = strlen(line);
    if (guide_used + n + 2 > sizeof guide_log)
        return false;
    memcpy(guide_log + guide_used, line, n);
    guide_used += n;
    guide_log[guide_used++] = '\n';
    guide_log[guide_used] = '\0';
    return true;
}
EXPORT(guide_boot) uint16_t *guide_boot(int w, int h, int round)
{
    uint16_t *ptr = boot(w, h, round);
    guide_layer = ptr ? shore_guide_mount(ui, &guided, 2, 24) : NULL;
    if (!guide_layer)
        return NULL;
    lv_refr_now(display);
    return ptr;
}
EXPORT(guide_feed) int guide_feed(unsigned t, int x, int y, int kind)
{
    if (!guide_layer)
        return 0;
    bool notify = false;
    unsigned contact = guided.contact;
    shore_guide_phase_t phase = guided.phase;
    if (kind == 1)
        shore_guide_press(&guided, t, x, y);
    else if (kind == 3)
        notify = shore_guide_stop(&guided);
    else {
        if (kind == 2)
            shore_guide_abort(&guided);
        notify = shore_guide_release(&guided, t);
    }
    if (guided.contact != contact || guided.phase != phase)
        lv_obj_invalidate(guide_layer);
    return notify;
}
EXPORT(guide_flush) const char *guide_flush(int ok)
{
    if (!guide_layer || guided.phase != SHORE_GUIDE_WRITING)
        return NULL;
    guide_used = 0;
    bool success = ok && shore_guide_write(&guided, collect_line, NULL);
    shore_guide_ack(&guided, success);
    lv_obj_invalidate(guide_layer);
    return success ? guide_log : NULL;
}
EXPORT(guide_info) int guide_info(int field)
{
    const shore_guide_t *g = &guided;
    int fields[] = {g->phase, g->completed, g->cx, g->cy, g->radius, g->stop_x, g->stop_y,
                    shore_guide_long(g->completed), g->retry, shore_guide_pressed(g),
                    g->trace.count, sizeof guided};
    return field >= 0 && (unsigned)field < sizeof fields/sizeof fields[0] ? fields[field] : -1;
}
/* Dedicated instance for the touch coverage test. */
static shore_sweep_t sweep;
static lv_obj_t *sweep_layer;
EXPORT(sweep_boot) uint16_t *sweep_boot(int w, int h, int round)
{
    uint16_t *ptr = boot(w, h, round);
    sweep_layer = ptr ? shore_sweep_mount(ui, &sweep) : NULL;
    if (!sweep_layer)
        return NULL;
    lv_refr_now(display);
    return ptr;
}
EXPORT(sweep_feed) int sweep_feed(unsigned t, int x, int y, int kind)
{
    if (!sweep_layer)
        return 0;
    bool dirty = false;
    switch (kind) {
    case 0: dirty = shore_sweep_release(&sweep, t); break;
    case 1: dirty = shore_sweep_press(&sweep, t, x, y); break;
    case 2:
        dirty = shore_sweep_abort(&sweep);
        shore_sweep_release(&sweep, t);
        break;
    case 3: dirty = shore_sweep_stop(&sweep); break;
    }
    if (dirty)
        shore_sweep_refresh(sweep_layer, &sweep);
    return dirty;
}
EXPORT(sweep_info) int sweep_info(int field)
{
    int fields[] = {sweep.phase, sweep.count, sweep.total, sweep.rim_count, sweep.rim_total,
                    sweep.cols, sweep.rows, sweep.rings, sweep.last, sizeof sweep};
    return field >= 0 && (unsigned)field < sizeof fields / sizeof fields[0] ? fields[field] : -1;
}
EXPORT(sweep_cell) int sweep_cell(unsigned id, int field)
{
    int x, y;
    if (!shore_sweep_center(&sweep, id, &x, &y))
        return -1;
    int fields[] = {x, y, shore_sweep_rim(&sweep, id), shore_sweep_status(&sweep, id)};
    return field >= 0 && field < 4 ? fields[field] : -1;
}
EXPORT(sweep_zone) int sweep_zone(int x, int y)
{
    return shore_sweep_zone(&sweep, x, y);
}
EXPORT(sweep_report) const char *sweep_report(void)
{
    static char line[SHORE_SWEEP_LINE];
    return shore_sweep_report(&sweep, line) ? line : NULL;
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
    case 5:
        return c.theme;
    case 6:
        return c.panorama;
    case 7:
        return c.still;
    case 8:
        return (int)shore_texture_bytes(ui);
    case 9:
        return (int)transferred;
    case 10:
        return shore_controls_visible(ui);
    default:
        return -1;
    }
}
