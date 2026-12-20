// SPDX-License-Identifier: MIT
// Linked into a separate test build. Only public ShoreUI / LVGL APIs are used.
#include "shore_ui.h"
#include "shore_targets.h"
#include "shore_touch.h"
#include "shore_meter.h"
#include "shore_light.h"
#include "shore_ruler.h"
#include "shore_keypad.h"
#include "shore_picker.h"
#include "shore_palette.h"
#include "shore_countdown.h"
#include "../examples/timewheel/clock_form.h"
#include <string.h>
#include "shore_desk.h"
#include "shore_feed_freertos.h"
#include "shore_testcard.h"
#include <stddef.h>

#define EXPORT(name) __attribute__((export_name(#name)))
#define CHECK(condition)                                                                           \
    do {                                                                                           \
        if (!(condition))                                                                          \
            return __LINE__;                                                                       \
    } while (0)

static shore_countdown_t *cd_first, *cd_second;
static lv_obj_t *cd_parent;
static unsigned cd_count;
static void delete_on_ready(lv_event_t *event)
{
    ++cd_count;
    lv_obj_delete(lv_event_get_current_target(event));
    cd_first = NULL;
}
EXPORT(countdown_pair) int countdown_pair(int phase)
{
    shore_countdown_state_t left, right;
    if (!phase) {
        cd_count = 0;
        cd_parent = lv_obj_create(lv_screen_active());
        lv_obj_remove_style_all(cd_parent);
        lv_obj_set_size(cd_parent, 300, 160);
        lv_obj_set_pos(cd_parent, 10, 40);
        shore_countdown_config_t c = SHORE_COUNTDOWN_DEFAULT;
        CHECK(!shore_countdown_create(NULL, &c));
        c.seconds = 0;
        CHECK(!shore_countdown_create(cd_parent, &c));
        c.seconds = 1;
        cd_first = shore_countdown_create(cd_parent, &c);
        cd_second = shore_countdown_create(cd_parent, NULL);
        CHECK(cd_first && cd_second);
        lv_obj_t *one = shore_countdown_object(cd_first);
        lv_obj_t *two = shore_countdown_object(cd_second);
        lv_obj_set_size(one, 140, 140);
        lv_obj_set_size(two, 140, 140);
        lv_obj_set_pos(two, 155, 0);
        lv_obj_add_event_cb(one, delete_on_ready, LV_EVENT_READY, NULL);
        shore_palette_t p = SHORE_PALETTE_DEFAULT;
        CHECK(shore_countdown_palette(cd_first, &p));
        p.marker |= 0x1000000;
        CHECK(!shore_countdown_palette(cd_first, &p));
        CHECK(lv_color_to_u32(lv_obj_get_style_bg_color(one, 0)) % 0x1000000 == p.panel);
        CHECK(shore_countdown_action(cd_first, SHORE_CD_TOGGLE));
        lv_obj_update_layout(cd_parent);
    } else if (phase == 1) {
        CHECK(shore_countdown_read(cd_first, &left) && left.phase == SHORE_CD_RUNNING);
        CHECK(shore_countdown_read(cd_second, &right) && right.preview == 1800);
        lv_obj_set_height(shore_countdown_object(cd_second), 135);
        lv_obj_update_layout(cd_parent);
        CHECK(shore_countdown_read(cd_second, &right) && !right.preview);
    } else if (phase == 2) {
        CHECK(shore_countdown_read(cd_second, &right) && right.seconds == 1500);
        CHECK(shore_countdown_action(cd_second, SHORE_CD_TOGGLE));
    } else if (phase == 3) {
        CHECK(cd_count == 1 && !cd_first);
        CHECK(shore_countdown_read(cd_second, &right) && right.remaining_ms == 1498500);
        lv_obj_delete(cd_parent);
    } else {
        CHECK(cd_count == 1);
    }
    return 0;
}

EXPORT(check_targets) int check_targets(void)
{
    lv_obj_t *panel = lv_obj_create(lv_screen_active());
    lv_obj_remove_style_all(panel);
    lv_obj_set_pos(panel, 45, 21);
    lv_obj_set_size(panel, 208, 160);
    shore_config_t cfg = SHORE_DEFAULT;
    shore_light_config_t lamp = SHORE_LIGHT_DEFAULT;
    shore_meter_config_t sensor = SHORE_METER_DEFAULT;
    shore_timewheel_config_t clock = SHORE_TIMEWHEEL_DEFAULT;
    shore_ui_t *s = shore_create(panel, &cfg);
    shore_light_t *l = shore_light_create(panel, &lamp);
    shore_meter_t *m = shore_meter_create(panel, &sensor);
    shore_timewheel_t *t = shore_timewheel_create(panel, &clock);
    CHECK(s && l && m && t);
    lv_obj_update_layout(panel);
    uint8_t bytes[210];
    memset(bytes, 0xfe, sizeof bytes);
    CHECK(!shore_target_row(s, 159, bytes, 207));
    CHECK(!shore_target_row(s, 160, bytes, 208));
    CHECK(!shore_target_row(NULL, 4, bytes, 210));
    CHECK(!shore_light_target_row(l, -1, bytes, 208));
    CHECK(!shore_light_target_row(l, 20, bytes, 207));
    CHECK(!shore_timewheel_target_row(t, 20, bytes, 207));
    CHECK(!shore_meter_target_row(m, 20, bytes, 207));
    CHECK(!shore_target_row(s, 20, NULL, 208));
    for (unsigned i = 0; i < sizeof bytes; ++i)
        CHECK(bytes[i] == 0xfe);
    uint8_t *row = bytes + 1;
    CHECK(shore_target_row(s, 129, row, 208) == 208);
    CHECK(row[104] == SHORE_TARGET_TIDE);
    CHECK(shore_light_target_row(l, 0, row, 208) == 208);
    CHECK(shore_timewheel_target_row(t, 0, row, 208) == 208);
    CHECK(shore_meter_target_row(m, 40, row, 208) == 208);
    for (int i = 0; i < 208; ++i)
        CHECK(row[i] == SHORE_TARGET_NONE);
    CHECK(bytes[0] == 0xfe && bytes[209] == 0xfe);
    CHECK(!shore_set_large_touch(NULL, true));
    CHECK(!shore_large_touch(s));
    CHECK(shore_set_large_touch(s, true));
    CHECK(shore_large_touch(s));
    CHECK(shore_set_large_touch(s, true));
    cfg.minute = 875;
    shore_set(s, cfg);
    CHECK(shore_large_touch(s) && shore_get(s).minute == 875);
    CHECK(shore_edit_time(s));
    CHECK(!shore_set_large_touch(s, false) && shore_large_touch(s));
    CHECK(shore_finish_time(s, false));
    lv_obj_set_size(panel, 160, 128);
    lv_obj_update_layout(panel);
    CHECK(shore_target_row(s, 100, row, 208) == 160);
    CHECK(row[80] == SHORE_TARGET_TIDE);
    CHECK(shore_large_touch(s));
    CHECK(shore_target_row(s, 94, row, 208) == 160 && row[80] == SHORE_TARGET_STATS);
    CHECK(shore_set_large_touch(s, false) && !shore_large_touch(s));
    CHECK(shore_target_row(s, 94, row, 208) == 160 && row[80] == SHORE_TARGET_TIDE);
    lv_obj_delete(panel);
    return 0;
}

static uint32_t background(lv_obj_t *obj)
{
    return lv_color_to_u32(lv_obj_get_style_bg_color(obj, LV_PART_MAIN)) & 0xffffff;
}

static clock_form_t clocks[2];
static lv_obj_t *clock_parent[2];
static int changes, accepted, dismissed;
static void clock_changes(lv_event_t *ev)
{
    lv_event_code_t code = lv_event_get_code(ev);
    changes += code == LV_EVENT_VALUE_CHANGED;
    accepted += code == LV_EVENT_READY;
    dismissed += code == LV_EVENT_CANCEL;
}
EXPORT(clock_pair) int clock_pair(int phase)
{
    clock_form_t *a = &clocks[0], *b = &clocks[1];
    shore_timewheel_config_t cfg = SHORE_TIMEWHEEL_DEFAULT;
    if (phase == 0) {
        CHECK(!shore_timewheel_create(NULL, NULL));
        CHECK(!shore_timewheel_set(NULL, 0) && !shore_timewheel_read(NULL, &cfg));
        CHECK(!shore_timewheel_object(NULL) && !shore_timewheel_geometry(NULL, NULL));
        CHECK(!shore_edit_time(NULL) && !shore_finish_time(NULL, true));
        CHECK(!shore_timewheel_palette(NULL, NULL));
        for (int i = 0; i < 2; i++) {
            lv_obj_t *o = clock_parent[i] = lv_obj_create(lv_screen_active());
            lv_obj_remove_style_all(o);
            lv_obj_set_scrollable(o, false);
            lv_obj_set_pos(o, 8 + i * 160, 26);
            lv_obj_set_size(o, 144, 144);
            clocks[i].minute = i ? 375 : 1435;
            CHECK(clock_form_open(&clocks[i], o, i ? SHORE_ROUND : SHORE_RECT));
            lv_obj_add_event_cb(shore_timewheel_object(clocks[i].wheel), clock_changes,
                                LV_EVENT_ALL, NULL);
            lv_obj_update_layout(o);
        }
        CHECK(a->wheel != b->wheel);
        CHECK(!clock_form_open(a, clock_parent[1], SHORE_RECT));
        shore_palette_t palette = {0x24182e, 0xffffee, 0xffb89a, 0x50e5cf};
        CHECK(shore_timewheel_palette(a->wheel, &palette));
        palette.text = 0x1000000;
        CHECK(!shore_timewheel_palette(a->wheel, &palette));
        CHECK(background(shore_timewheel_object(a->wheel)) == 0x24182e);
        CHECK(background(shore_timewheel_object(b->wheel)) != 0x24182e);
        CHECK(!shore_timewheel_set(a->wheel, 1436) && !shore_timewheel_set(a->wheel, 1440));
        CHECK(shore_timewheel_set(a->wheel, 5) && shore_timewheel_set(a->wheel, 1435));
        for (int step = 0; step <= 60; step++) {
            cfg.step = step;
            cfg.minute = 0;
            bool good = step > 0 && step <= 30 && 60 % step == 0;
            CHECK(shore_timewheel_configure(b->wheel, &cfg) == good);
        }
        cfg.shape = (shore_shape_t)2;
        cfg.step = 5;
        CHECK(!shore_timewheel_configure(b->wheel, &cfg));
        CHECK(clock_form_open(b, clock_parent[1], SHORE_ROUND));
        CHECK(!changes && !accepted && !dismissed);
    } else if (phase == 1) {
        CHECK(shore_timewheel_read(a->wheel, &cfg) && cfg.minute == 1380 && cfg.step == 5);
        CHECK(a->minute == 1435 && b->minute == 375);
        CHECK(changes == 1 && !accepted && !dismissed);
    } else if (phase == 2) {
        CHECK(a->minute == 1380 && b->minute == 375);
        CHECK(accepted == 1 && dismissed == 1 && changes == 2);
        CHECK(clock_form_open(a, clock_parent[0], SHORE_RECT));
        CHECK(clock_form_open(b, clock_parent[1], SHORE_ROUND));
        CHECK(shore_timewheel_read(b->wheel, &cfg) && cfg.minute == 375);
        CHECK(shore_timewheel_palette(a->wheel, NULL));
        CHECK(background(shore_timewheel_object(a->wheel)) ==
              background(shore_timewheel_object(b->wheel)));
    } else if (phase == 3) {
        lv_obj_set_size(clock_parent[0], 144, 208);
        lv_obj_update_layout(clock_parent[0]);
        shore_timewheel_geometry_t g;
        CHECK(shore_timewheel_geometry(a->wheel, &g) && g.rows == 5);
    } else {
        CHECK(accepted == 1 && dismissed == 1 && changes == 2);
        for (int i = 0; i < 2; i++) {
            lv_obj_delete(clock_parent[i]);
            CHECK(!clocks[i].wheel);
        }
    }
    return 0;
}
EXPORT(clock_position) int clock_position(int index, int field)
{
    shore_timewheel_geometry_t g;
    shore_timewheel_t *m = clocks[index].wheel;
    if (!shore_timewheel_geometry(m, &g))
        return -1;
    lv_area_t box;
    lv_obj_get_coords(shore_timewheel_object(m), &box);
    lv_point_t p = field < 2 ? g.minute : field < 4 ? g.cancel : g.accept;
    return field % 2 ? box.y1 + p.y + (field == 1 ? g.pitch : 0) : box.x1 + p.x;
}
EXPORT(check_palette) int check_palette(void)
{
    lv_obj_t *parent = lv_screen_active();
    shore_palette_t c = SHORE_PALETTE_DEFAULT;
    CHECK(shore_palette_valid(&c) && !shore_palette_valid(NULL));
    CHECK(!shore_ui_palette(NULL, &c) && !shore_timeline_palette(NULL, &c));
    CHECK(!shore_meter_palette(NULL, &c) && !shore_light_palette(NULL, &c));
    CHECK(!shore_desk_palette(NULL, &c) && !shore_picker_palette(NULL, &c));
    CHECK(!shore_ruler_palette(NULL, &c) && !shore_keypad_palette(NULL, &c));
    shore_ruler_t *a = shore_ruler_create(parent, NULL), *b = shore_ruler_create(parent, NULL);
    CHECK(a && b);
    uint32_t base = background(shore_ruler_object(b)), panel = c.panel;
    CHECK(shore_ruler_palette(a, &c));
    c.panel = 0xfff3de;
    CHECK(shore_ruler_edit(a) && shore_ruler_edit(b));
    lv_obj_t *ka = shore_keypad_object(shore_ruler_keypad(a));
    lv_obj_t *kb = shore_keypad_object(shore_ruler_keypad(b));
    CHECK(background(ka) == panel && background(kb) == base);
    CHECK(shore_ruler_palette(b, &c));
    CHECK(background(ka) == panel && background(kb) == c.panel);
    c.marker = 0xffffffff;
    CHECK(!shore_ruler_palette(a, &c) && background(ka) == panel);
    CHECK(shore_ruler_palette(b, NULL) && background(kb) == base);
    lv_obj_delete(shore_ruler_object(a));
    lv_obj_delete(shore_ruler_object(b));
    c.marker = 0x892323;
    shore_desk_t *desk = shore_desk_create(parent, NULL);
    CHECK(desk && shore_desk_palette(desk, &c));
    shore_meter_config_t cfg = SHORE_METER_DEFAULT;
    cfg.quantity = SHORE_HUMIDITY;
    cfg.theme = SHORE_OLED;
    shore_meter_t *meter = shore_desk_add_sensor(desk, &cfg);
    CHECK(meter && background(shore_meter_object(meter)) == c.panel);
    CHECK(background(shore_light_object(shore_desk_light(desk))) == c.panel);
    CHECK(background(shore_object(shore_desk_coast(desk))) == c.panel);
    shore_light_theme(shore_desk_light(desk), SHORE_SAND);
    CHECK(background(shore_light_object(shore_desk_light(desk))) == c.panel);
    CHECK(shore_desk_palette(desk, NULL));
    CHECK(background(shore_meter_object(meter)) == 0);
    CHECK(background(shore_light_object(shore_desk_light(desk))) == 0xfff6e6);
    lv_obj_delete(shore_desk_object(desk));
    shore_timeline_t *chart = shore_timeline_create(parent);
    CHECK(chart && shore_timeline_palette(chart, &c));
    shore_timeline_theme(chart, SHORE_OLED);
    CHECK(background(shore_timeline_object(chart)) == c.panel);
    CHECK(shore_timeline_palette(chart, NULL) && background(shore_timeline_object(chart)) == 0);
    lv_obj_delete(shore_timeline_object(chart));
    return 0;
}
static shore_picker_t *first_picker, *second_picker;
static int color_events, store_events;
static void color_event(lv_event_t *ev)
{
    if (lv_event_get_code(ev) == LV_EVENT_READY) {
        unsigned *index = lv_event_get_param(ev);
        if (index && *index == 0)
            ++store_events;
    } else
        ++color_events;
}
EXPORT(check_rgb) int check_rgb(void)
{
    shore_hsv_t h = {0};
    shore_swatch_t sw = {0};
    CHECK(!shore_hsv_from_rgb(0x1000000, 0, &h) && !shore_hsv_from_rgb(0, 3600, &h));
    CHECK(!shore_hsv_from_rgb(0, 0, NULL) && !shore_hsv_color(h, NULL));
    CHECK(!shore_hsv_color(((shore_hsv_t){3600, 0, 0}), &sw));
    CHECK(!shore_hsv_color(((shore_hsv_t){0, 1001, 0}), &sw));
    CHECK(!shore_hsv_color(((shore_hsv_t){0, 0, 1001}), &sw));
    for (uint32_t i = 0; i < 0x1000000; i++) {
        CHECK(shore_hsv_from_rgb(i, 1521, &h) && shore_hsv_color(h, &sw));
        CHECK(sw.rgb == i);
        CHECK(sw.rgb565 == (((i >> 8) & 0xf800) | ((i >> 5) & 0x7e0) | ((i >> 3) & 31)));
        if (!h.saturation)
            CHECK(h.hue == 1521);
    }
    return 0;
}
EXPORT(check_picker) int check_picker(int stage)
{
    shore_picker_config_t c = SHORE_PICKER_DEFAULT, other = SHORE_PICKER_DEFAULT;
    shore_picker_geometry_t g;
    if (!stage) {
        CHECK(!shore_picker_create(NULL, NULL) && !shore_picker_object(NULL));
        CHECK(!shore_picker_read(NULL, &c) && !shore_picker_geometry(NULL, &g));
        CHECK(!shore_picker_store(NULL, 0) && !shore_picker_recall(NULL, 0));
        first_picker = shore_picker_create(lv_screen_active(), NULL);
        c.theme = SHORE_SAND;
        second_picker = shore_picker_create(lv_screen_active(), &c);
        CHECK(first_picker && second_picker);
        lv_obj_t *a = shore_picker_object(first_picker), *b = shore_picker_object(second_picker);
        lv_obj_set_pos(a, 12, 40);
        lv_obj_set_size(a, 128, 128);
        lv_obj_set_pos(b, 170, 40);
        lv_obj_set_size(b, 128, 128);
        lv_obj_add_event_cb(a, color_event, LV_EVENT_VALUE_CHANGED, NULL);
        lv_obj_add_event_cb(a, color_event, LV_EVENT_READY, NULL);
        lv_obj_update_layout(lv_screen_active());
        CHECK(shore_picker_geometry(first_picker, &g) && g.center.x == 64 && g.center.y == 59);
        CHECK(!shore_picker_read(first_picker, NULL) && !shore_picker_geometry(first_picker, NULL));
        c.slots[2] = 0x1000000;
        CHECK(!shore_picker_create(lv_screen_active(), &c));
        CHECK(!shore_picker_configure(first_picker, &c));
        CHECK(!shore_picker_set_rgb(first_picker, 0x1000000));
        CHECK(!shore_picker_store(first_picker, 4) && !shore_picker_recall(first_picker, 4));
    } else if (stage == 1) {
        CHECK(shore_picker_read(first_picker, &c) && c.hsv.saturation == 0);
        CHECK(c.hsv.hue == 1720 && color_events == 1 && store_events == 1);
        CHECK(c.slots[0] == 0xeaeaea);
        CHECK(shore_picker_read(second_picker, &c) && c.hsv.saturation == 704);
        CHECK(c.slots[0] == other.slots[0]);
        CHECK(shore_picker_set_rgb(second_picker, 0x123456));
        CHECK(shore_picker_store(second_picker, 0) && shore_picker_recall(second_picker, 0));
        CHECK(shore_picker_read(second_picker, &c) && c.slots[0] == 0x123456);
        lv_obj_set_size(shore_picker_object(first_picker), 148, 148);
        lv_obj_update_layout(lv_screen_active());
    } else {
        CHECK(shore_picker_read(first_picker, &c) && c.hsv.saturation == 0);
        CHECK(color_events == 1 && store_events == 1);
        lv_obj_delete(shore_picker_object(first_picker));
        CHECK(shore_picker_read(second_picker, &c) && c.theme == SHORE_SAND);
        lv_obj_delete(shore_picker_object(second_picker));
    }
    return 0;
}
static shore_keypad_t *solo;
static int ready_count, cancel_count, accepted;
static void entry_event(lv_event_t *ev)
{
    if (lv_event_get_code(ev) == LV_EVENT_READY) {
        accepted = *(const int32_t *)lv_event_get_param(ev);
        ++ready_count;
    } else
        ++cancel_count;
}
EXPORT(check_keypad) int check_keypad(int stage)
{
    shore_ruler_config_t c = SHORE_RULER_DEFAULT;
    shore_entry_t d;
    lv_area_t a;
    if (!stage) {
        CHECK(!shore_keypad_create(NULL, NULL) && !shore_keypad_read(NULL, &d));
        CHECK(!shore_keypad_press(NULL, '8') && !shore_keypad_begin(NULL, &c));
        CHECK(!shore_keypad_object(NULL) && !shore_keypad_area(NULL, '1', &a));
        CHECK(!shore_ruler_edit(NULL) && !shore_ruler_keypad(NULL));
        solo = shore_keypad_create(lv_screen_active(), NULL);
        CHECK(solo);
        lv_obj_t *obj = shore_keypad_object(solo);
        lv_obj_set_pos(obj, 33, 17);
        lv_obj_set_size(obj, 192, 192);
        lv_obj_add_event_cb(obj, entry_event, LV_EVENT_READY, NULL);
        lv_obj_add_event_cb(obj, entry_event, LV_EVENT_CANCEL, NULL);
        lv_obj_update_layout(obj);
        CHECK(shore_keypad_read(solo, &d) && d.replace && d.value == 235);
        CHECK(lv_obj_get_child_count(obj) == 0 && !shore_keypad_area(solo, '-', &a));
        CHECK(shore_keypad_area(solo, '2', &a));
        CHECK(a.x1 <= 75 && a.x2 >= 75 && a.y1 <= 63 && a.y2 >= 63);
        CHECK(!shore_keypad_area(solo, '2', NULL) && !shore_keypad_read(solo, NULL));
    } else if (stage == 1) {
        CHECK(shore_keypad_read(solo, &d) && !strcmp(d.text, "2") && !d.replace);
        c.step = 7;
        CHECK(!shore_keypad_begin(solo, &c) && !shore_keypad_create(lv_screen_active(), &c));
        CHECK(shore_keypad_read(solo, &d) && d.status == SHORE_ENTRY_RANGE);
        CHECK(!shore_keypad_press(solo, LV_KEY_ENTER));
        uint32_t key = '6';
        lv_obj_send_event(shore_keypad_object(solo), LV_EVENT_KEY, &key);
        CHECK(shore_keypad_press(solo, LV_KEY_ENTER));
        CHECK(accepted == 260 && ready_count == 1 && !cancel_count);
        CHECK(shore_keypad_press(solo, LV_KEY_DEL) && shore_keypad_press(solo, LV_KEY_ESC));
        CHECK(cancel_count == 1 && ready_count == 1 && shore_keypad_read(solo, &d));
        CHECK(!strcmp(d.text, "26.0") && d.replace);
        c.step = 5;
        CHECK(shore_keypad_begin(solo, &c));
    } else if (stage == 2) {
        lv_obj_set_size(shore_keypad_object(solo), 156, 156);
        lv_obj_update_layout(shore_keypad_object(solo));
    } else {
        CHECK(shore_keypad_read(solo, &d) && d.replace && d.value == 235);
        lv_obj_delete(shore_keypad_object(solo));
        shore_ruler_t *r = shore_ruler_create(lv_screen_active(), NULL);
        CHECK(r && !shore_ruler_keypad(r));
        lv_obj_t *o = shore_ruler_object(r);
        CHECK(lv_obj_get_child_count(o) == 0);
        uint32_t key = LV_KEY_ENTER;
        lv_obj_send_event(o, LV_EVENT_KEY, &key);
        shore_keypad_t *first = shore_ruler_keypad(r);
        CHECK(first && lv_obj_get_child_count(o) == 1);
        key = '2';
        lv_obj_send_event(o, LV_EVENT_KEY, &key);
        key = '7';
        lv_obj_send_event(o, LV_EVENT_KEY, &key);
        CHECK(shore_ruler_edit(r) && shore_keypad_read(first, &d) && d.value == 270);
        key = LV_KEY_ENTER;
        lv_obj_send_event(o, LV_EVENT_KEY, &key);
        CHECK(!shore_ruler_keypad(r) && shore_ruler_read(r, &c) && c.value == 270);
        CHECK(shore_ruler_edit(r) && shore_ruler_keypad(r) == first);
        shore_ruler_cancel_edit(r);
        CHECK(!shore_ruler_keypad(r) && lv_obj_get_child_count(o) == 1);
        CHECK(shore_ruler_edit(r));
        lv_obj_delete(o);
    }
    return 0;
}
static shore_ruler_t *ra, *rb;
static unsigned ruler_edits;
static void edit_ruler(lv_event_t *ev)
{
    (void)ev;
    ++ruler_edits;
}
EXPORT(check_rulers) int check_rulers(int stage)
{
    shore_ruler_config_t c = SHORE_RULER_DEFAULT;
    if (!stage) {
        CHECK(!shore_ruler_valid(NULL) && !shore_ruler_create(NULL, &c));
        CHECK(!shore_ruler_read(NULL, &c) && !shore_ruler_nudge(NULL, 1));
        ra = shore_ruler_create(lv_screen_active(), NULL);
        c.step = 3;
        CHECK(!shore_ruler_create(lv_screen_active(), &c));
        CHECK(!shore_ruler_configure(ra, &c));
        c.step = 5;
        c.shape = SHORE_ROUND;
        c.value = 200;
        rb = shore_ruler_create(lv_screen_active(), &c);
        CHECK(ra && rb);
        lv_obj_t *a = shore_ruler_object(ra), *b = shore_ruler_object(rb);
        lv_obj_set_pos(a, 10, 42);
        lv_obj_set_size(a, 128, 128);
        lv_obj_set_pos(b, 168, 42);
        lv_obj_set_size(b, 128, 128);
        lv_obj_add_event_cb(a, edit_ruler, LV_EVENT_VALUE_CHANGED, NULL);
        lv_obj_add_event_cb(b, edit_ruler, LV_EVENT_VALUE_CHANGED, NULL);
        lv_obj_update_layout(lv_screen_active());
    } else if (stage == 1) {
        CHECK(shore_ruler_read(ra, &c) && c.value == 240 && ruler_edits == 1);
        CHECK(shore_ruler_read(rb, &c) && c.value == 200);
        lv_obj_set_size(shore_ruler_object(rb), 140, 140);
        lv_obj_update_layout(lv_screen_active());
    } else {
        CHECK(shore_ruler_read(rb, &c) && c.value == 200 && ruler_edits == 1);
        lv_obj_delete(shore_ruler_object(ra));
        CHECK(shore_ruler_nudge(rb, 2) && shore_ruler_read(rb, &c) && c.value == 210);
        CHECK(ruler_edits == 1);
        lv_obj_delete(shore_ruler_object(rb));
    }
    return 0;
}

EXPORT(check_feed_queue) int check_feed_queue(void)
{
    shore_desk_t *empty = shore_desk_create(lv_screen_active(), NULL);
    shore_meter_config_t cfg = SHORE_METER_DEFAULT;
    cfg.quantity = SHORE_VOLTAGE;
    CHECK(empty && shore_desk_add_sensor(empty, &cfg));
    CHECK(shore_desk_show(empty, SHORE_DESK_COMPARE));
    shore_comparison_t comparison;
    CHECK(!shore_desk_compare_read(empty, &comparison));
    CHECK(!shore_desk_compare_seek(empty, 0) && !shore_desk_compare_step(empty, 1));
    CHECK(shore_meter_push_gap(shore_desk_meter(empty)));
    CHECK(shore_desk_compare_read(empty, &comparison));
    CHECK(comparison.installed == 5 && comparison.scheduled == 1 && comparison.time == 0);
    CHECK(comparison.value[0] == SHORE_METER_MISSING);
    lv_obj_delete(shore_desk_object(empty));
    shore_desk_t *d = shore_desk_create(lv_screen_active(), NULL);
    CHECK(d);
    shore_meter_t *m = shore_desk_meter(d);
    shore_feed_t f;
    shore_feed_init(&f, d);
    shore_feed_queue_t q = {0};
    shore_feed_result_t rc[2] = {SHORE_FEED_INVALID, SHORE_FEED_EXPIRED};
    shore_sample_t p = {SHORE_TEMPERATURE, 1, 246};
    CHECK(!shore_feed_post(&q, p));
    CHECK(!shore_feed_queue_create(NULL, 1) && !shore_feed_queue_create(&q, 0));
    CHECK(!shore_feed_queue_create(&q, 65536) && !shore_feed_queue_create(&q, 3));
    CHECK(shore_feed_queue_create(&q, 2) && !shore_feed_queue_create(&q, 1));
    CHECK(shore_feed_post(&q, p));
    p.slot = 2;
    p.value = 250;
    CHECK(shore_feed_post(&q, p));
    p.slot = 3;
    CHECK(!shore_feed_post(&q, p));
    CHECK(shore_feed_drain(&q, &f, 0, rc) == 0 && shore_feed_drain(&q, NULL, 1, rc) == 0);
    CHECK(shore_feed_drain(&q, &f, 1, rc) == 1);
    CHECK(rc[0] == SHORE_FEED_APPENDED && rc[1] == SHORE_FEED_EXPIRED);
    shore_reading_t r;
    CHECK(shore_meter_read(m, &r) && r.value == 246 && r.minute == 0 && r.count == 1);
    p.slot = 4;
    CHECK(shore_feed_post(&q, p) && shore_feed_drain(&q, &f, 2, rc) == 2);
    CHECK(rc[0] == SHORE_FEED_APPENDED && rc[1] == SHORE_FEED_APPENDED);
    CHECK(shore_meter_read(m, &r) && r.count == 4 && r.minute == 15 && r.valid_count == 3);
    CHECK(shore_meter_select(m, 2) && shore_meter_read(m, &r) && r.value == SHORE_METER_MISSING);
    p.slot = 3;
    CHECK(shore_feed_post(&q, p));
    p.slot = 5;
    p.value = 10000;
    CHECK(shore_feed_post(&q, p) && shore_feed_drain(&q, &f, 2, rc) == 2);
    CHECK(rc[0] == SHORE_FEED_FILLED && rc[1] == SHORE_FEED_INVALID);
    CHECK(shore_feed_last(&f, SHORE_TEMPERATURE) == 4 && shore_meter_read(m, &r));
    CHECK(r.index == 2 && r.value == 250 && r.valid_count == 4);
    CHECK(shore_feed_drain(&q, &f, 1, NULL) == 0);
    CHECK(shore_feed_post(&q, p) && shore_feed_drain(&q, &f, 1, NULL) == 1);
    shore_feed_queue_destroy(&q);
    CHECK(!q.handle && !shore_feed_post(&q, p) && shore_feed_drain(&q, &f, 1, rc) == 0);
    CHECK(shore_feed_queue_create(&q, 1));
    shore_feed_queue_destroy(&q);
    shore_feed_queue_destroy(&q);
    lv_obj_delete(shore_desk_object(d));
    return 0;
}

// Test immutable output on failure, full 16-bit inputs, and bounds that
// exceed the web host's pixel budget without allocating a display buffer.
EXPORT(check_touch_core) int check_touch_core(void)
{
    shore_touch_profile_t p = {.width = 4096, .height = 128};
    shore_xy_t pt = {0}, dst = {0};
    shore_touch_map_t map = {0};
    CHECK(!shore_touch_target(4097, 128, false, 0, &pt));
    CHECK(!shore_touch_target(4096, 128, true, 0, &pt));
    CHECK(!shore_touch_target(128, 128, true, 5, &pt));
    CHECK(!shore_touch_map(&map, pt, &dst));
    CHECK(shore_touch_fit(NULL, &map) == SHORE_FIT_INVALID);
    for (unsigned i = 0; i < 5; i++) {
        CHECK(shore_touch_target(p.width, p.height, false, i, &pt));
        p.raw[i] = (shore_xy_t){65535 - pt.y * 500, pt.x * 16};
    }
    CHECK(shore_touch_fit(&p, &map) == SHORE_FIT_OK);
    CHECK(shore_touch_map(&map, (shore_xy_t){65535, 0}, &dst));
    CHECK(dst.x == 0 && dst.y == 0);
    CHECK(shore_touch_map(&map, (shore_xy_t){2035, 65535}, &dst));
    CHECK(dst.x == 4095 && dst.y == 127);
    p.raw[4] = (shore_xy_t){0, 0};
    CHECK(shore_touch_fit(&p, &map) == SHORE_FIT_CHECK);
    CHECK(shore_touch_map(&map, (shore_xy_t){65035, 4000}, &dst));
    CHECK(dst.x == 250 && dst.y == 1);
    p = (shore_touch_profile_t){.width = 320, .height = 240};
    for (unsigned i = 0; i < 5; i++) {
        CHECK(shore_touch_target(p.width, p.height, false, i, &pt));
        p.raw[i] = (shore_xy_t){pt.x + 30, pt.y + 10};
    }
    p.raw[4].x += 8;
    CHECK(shore_touch_fit(&p, &map) == SHORE_FIT_OK && map.error_px == 8);
    p.raw[4].x++;
    CHECK(shore_touch_fit(&p, &map) == SHORE_FIT_CHECK);
    CHECK(shore_touch_map(&map, (shore_xy_t){22, 17}, &dst));
    CHECK(dst.x == 0 && dst.y == 7);
    CHECK(!shore_touch_map(&map, (shore_xy_t){21, 22}, &dst));
    CHECK(dst.x == 0 && dst.y == 7);
    return 0;
}

static lv_obj_t *panel;
static shore_timeline_t *timeline;
static shore_scene_t *scene;
static int changes;
static uint16_t samples[] = {100, 900, 60, 350, 810, 40, 900};

static void on_change(lv_event_t *e)
{
    if (lv_event_get_user_data(e) == timeline)
        changes++;
}

EXPORT(mount_widgets) int mount_widgets(void)
{
    panel = lv_obj_create(lv_screen_active());
    CHECK(panel);
    lv_obj_remove_style_all(panel);
    lv_obj_set_size(panel, 320, 240);
    lv_obj_set_scrollable(panel, false);
    scene = shore_scene_create(panel);
    timeline = shore_timeline_create(panel);
    CHECK(scene && timeline);
    lv_obj_t *art = shore_scene_object(scene);
    lv_obj_t *chart = shore_timeline_object(timeline);
    lv_obj_set_size(art, 320, 140);
    lv_obj_set_pos(chart, 12, 144);
    lv_obj_set_size(chart, 296, 90);
    lv_obj_add_event_cb(chart, on_change, LV_EVENT_VALUE_CHANGED, timeline);
    changes = 0;
    shore_scene_set(scene, 740, 310, 1, 4);
    CHECK(!shore_timeline_data(timeline, NULL, 7));
    CHECK(!shore_timeline_data(timeline, samples, 1));
    CHECK(!shore_timeline_data(timeline, samples, 98));
    CHECK(shore_timeline_data(timeline, samples, 7));
    shore_timeline_ticks(timeline, false);
    shore_timeline_theme(timeline, SHORE_SAND);
    shore_timeline_colors(timeline, 0x007365, 0xbd471d);
    shore_timeline_seek(timeline, 1200);
    CHECK(shore_timeline_cursor(timeline) == 1000);
    shore_timeline_seek(timeline, 500);
    CHECK(!changes);
    lv_obj_update_layout(panel);
    CHECK(lv_obj_get_width(chart) == 296);
    return 0;
}
EXPORT(mutate_source) void mutate_source(void)
{
    for (unsigned i = 0; i < sizeof samples / sizeof *samples; ++i)
        samples[i] = 0;
    lv_obj_invalidate(shore_timeline_object(timeline));
}
EXPORT(widget_cursor) unsigned widget_cursor(void)
{
    return shore_timeline_cursor(timeline);
}
EXPORT(widget_events) int widget_events(void)
{
    return changes;
}
EXPORT(change_art) void change_art(void)
{
    shore_scene_set(scene, 1320, 900, 2, 8);
}
/* Exercise the standalone API with a nonzero origin, odd sizes and a
 * partly cropped parent. No internal renderer functions are used. */
EXPORT(place_art) void place_art(int w, int h, int full)
{
    lv_obj_set_hidden(shore_timeline_object(timeline), true);
    lv_obj_set_pos(panel, 3, 5);
    lv_obj_set_pos(shore_scene_object(scene), 11, 7);
    lv_obj_set_size(shore_scene_object(scene), w, h);
    shore_scene_set_partial(scene, !full);
    lv_obj_update_layout(panel);
}
EXPORT(animate_art) void animate_art(unsigned minute, unsigned bay, unsigned phase)
{
    shore_scene_set(scene, minute, 531, bay, phase);
}
static int meter_events;
static void meter_changed(lv_event_t *e)
{
    shore_reading_t r;
    if (shore_meter_read(lv_event_get_user_data(e), &r) && r.count == 3)
        ++meter_events;
}
EXPORT(meter_callbacks) int meter_callbacks(void)
{
    return meter_events;
}
EXPORT(meter_pair) int meter_pair(void)
{
    shore_meter_config_t c = SHORE_METER_DEFAULT;
    shore_reading_t r;
    CHECK(!shore_meter_create(NULL, &c));
    c.interval = 0;
    CHECK(!shore_meter_create(lv_screen_active(), &c));
    c.interval = 15;
    c.first_minute = 1435;
    panel = lv_obj_create(lv_screen_active());
    CHECK(panel);
    lv_obj_remove_style_all(panel);
    lv_obj_set_size(panel, 320, 240);
    lv_obj_set_scrollable(panel, false);
    shore_meter_t *a = shore_meter_create(panel, &c);
    shore_meter_t *b = shore_meter_create(panel, NULL);
    CHECK(a && b);
    for (unsigned i = 0; i < 2; i++) {
        lv_obj_t *o = shore_meter_object(i ? b : a);
        lv_obj_set_size(o, 150, 180);
        lv_obj_set_pos(o, 5 + 160 * i, 25);
    }
    CHECK(!shore_meter_read(a, &r) && !shore_meter_read(b, &r));
    shore_meter_set_detail(NULL, true);
    CHECK(!shore_meter_window(NULL).count);
    shore_meter_set_detail(a, true);
    CHECK(shore_meter_window(a).detail && !shore_meter_window(a).count);
    CHECK(!shore_meter_window(b).detail);
    lv_obj_update_layout(panel);
    lv_refr_now(NULL);
    shore_meter_set_detail(a, false);
    lv_obj_add_event_cb(shore_meter_object(a), meter_changed, LV_EVENT_VALUE_CHANGED, a);
    CHECK(!shore_meter_push_gap(NULL));
    CHECK(!shore_meter_fill_at(b, 0, 42) && !shore_meter_push_at(b, 1440, 42));
    CHECK(!shore_meter_read(b, &r));
    CHECK(shore_meter_push_at(b, 1430, 177));
    CHECK(shore_meter_read(b, &r) && r.minute == 1430 && r.count == 1 && r.valid_count == 1);
    CHECK(shore_meter_push_at(b, 5, 178));
    CHECK(shore_meter_read(b, &r) && r.minute == 5 && r.count == 4 && r.valid_count == 2);
    CHECK(shore_meter_fill_at(b, 0, 0) && !shore_meter_fill_at(b, 0, 1));
    CHECK(shore_meter_read(b, &r) && r.latest && r.mean == 118 && r.valid_count == 3);
    CHECK(shore_meter_push_gap(a));
    CHECK(shore_meter_read(a, &r) && r.count == 1 && !r.valid_count && r.minute == 1435 &&
          r.value == SHORE_METER_MISSING && r.mean == SHORE_METER_MISSING);
    CHECK(shore_meter_fill_at(a, 1435, -5) && !shore_meter_fill_at(a, 1435, -10));
    CHECK(shore_meter_read(a, &r) && r.value == -5);
    CHECK(!shore_meter_load(a, 0, NULL, 1));
    CHECK(shore_meter_push(a, 10) && shore_meter_push(a, 31));
    CHECK(shore_meter_read(a, &r) && r.minute == 25 && r.index == 2 && r.mean == 12);
    CHECK(shore_meter_select(a, 1) && shore_meter_read(a, &r) && r.minute == 10);
    shore_meter_latest(a);
    CHECK(shore_meter_read(a, &r) && r.latest);
    CHECK(shore_meter_read(b, &r) && r.count == 4 && r.value == 178);
    shore_meter_set_detail(b, true);
    CHECK(!shore_meter_window(a).detail && shore_meter_window(b).detail);
    lv_obj_set_width(shore_meter_object(b), 128);
    lv_obj_update_layout(panel);
    CHECK(shore_meter_window(b).count == 3 && shore_meter_window(b).first == 1);
    lv_obj_set_width(shore_meter_object(b), 260);
    lv_obj_update_layout(panel);
    CHECK(shore_meter_window(b).count == 4 && shore_meter_window(b).first == 0);
    lv_obj_set_width(shore_meter_object(b), 150);
    lv_obj_update_layout(panel);
    shore_meter_set_detail(b, false);
    shore_meter_theme(b, SHORE_SAND);
    CHECK(!meter_events);
    return 0;
}
EXPORT(destroy_pair) void destroy_pair(void)
{
    lv_obj_delete(panel);
    lv_tick_inc(200);
    lv_timer_handler();
}
static shore_testcard_t *cards[2];
static int notices[2];
static void card_changed(lv_event_t *ev)
{
    int *hits = lv_event_get_user_data(ev);
    ++*hits;
}
EXPORT(test_cards) int test_cards(void)
{
    int x = -7, y = -9;
    CHECK(!shore_testcard_create(NULL, SHORE_RECT));
    CHECK(!shore_testcard_create(lv_screen_active(), (shore_shape_t)2));
    CHECK(!shore_testcard_target(NULL, 0, &x, &y));
    CHECK(!shore_testcard_object(NULL));
    shore_testcard_reset(NULL);
    shore_testcard_cancel_touch(NULL);
    panel = lv_obj_create(lv_screen_active());
    CHECK(panel);
    lv_obj_remove_style_all(panel);
    lv_obj_set_size(panel, 320, 240);
    lv_obj_set_scrollable(panel, false);
    for (int i = 0; i < 2; i++) {
        cards[i] = shore_testcard_create(panel, i ? SHORE_ROUND : SHORE_RECT);
        CHECK(cards[i]);
        lv_obj_t *obj = shore_testcard_object(cards[i]);
        lv_obj_set_size(obj, 128, 128);
        lv_obj_set_pos(obj, 10 + 160 * i, 30);
        lv_obj_add_event_cb(obj, card_changed, LV_EVENT_VALUE_CHANGED, &notices[i]);
    }
    lv_obj_update_layout(panel);
    CHECK(!shore_testcard_target(cards[0], 5, &x, &y));
    CHECK(x == -7 && y == -9);
    CHECK(shore_testcard_target(cards[1], 4, &x, &y) && x == 64 && y == 64);
    return 0;
}
EXPORT(card_check) int card_check(int step)
{
    shore_card_state_t a = shore_testcard_read(cards[0]), b = shore_testcard_read(cards[1]);
    if (step == 0) {
        CHECK(a.hits == 16 && a.x == 64 && a.y == 64 && !a.pressed && notices[0] == 1);
        CHECK(!b.seen && notices[1] == 0);
    } else {
        CHECK(b.hits == 16 && b.x == 64 && b.y == 64 && !b.pressed && notices[1] == 1);
        CHECK(a.hits == 16 && notices[0] == 1);
        lv_obj_set_width(shore_testcard_object(cards[0]), 140);
        lv_obj_update_layout(panel);
        CHECK(!shore_testcard_read(cards[0]).seen);
        CHECK(shore_testcard_read(cards[1]).hits == 16);
        shore_testcard_reset(cards[1]);
        CHECK(!shore_testcard_read(cards[1]).hits && notices[1] == 1);
    }
    return 0;
}
static shore_light_t *lights[2];
static int edits[2];
static shore_desk_t *desks[2];
static int navigation[2];
EXPORT(desk_pair) int desk_pair(void)
{
    CHECK(!shore_desk_create(NULL, NULL) && !shore_desk_show(NULL, SHORE_DESK_HOME));
    CHECK(!shore_desk_object(NULL) && !shore_desk_light(NULL) && !shore_desk_meter(NULL));
    shore_desk_cancel_touch(NULL);
    shore_desk_refresh(NULL);
    panel = lv_obj_create(lv_screen_active());
    CHECK(panel);
    lv_obj_remove_style_all(panel);
    lv_obj_set_scrollable(panel, false);
    lv_obj_set_size(panel, 320, 240);
    shore_desk_config_t cfg = SHORE_DESK_DEFAULT;
    cfg.meter.interval = 0;
    CHECK(!shore_desk_create(panel, &cfg));
    cfg.meter.interval = 5;
    cfg.light.state.kelvin = 1;
    CHECK(!shore_desk_create(panel, &cfg));
    cfg.light.state.kelvin = 3000;
    cfg.coast.playing = false;
    for (int i = 0; i < 2; i++) {
        cfg.coast.shape = i ? SHORE_ROUND : SHORE_RECT;
        desks[i] = shore_desk_create(panel, &cfg);
        CHECK(desks[i]);
        lv_obj_t *o = shore_desk_object(desks[i]);
        lv_obj_set_size(o, 128, 128);
        lv_obj_set_pos(o, 10 + i * 160, 30);
        navigation[i] = 0;
        lv_obj_add_event_cb(o, card_changed, LV_EVENT_VALUE_CHANGED, &navigation[i]);
    }
    lv_obj_update_layout(panel);
    return 0;
}
EXPORT(check_desks) int check_desks(int stage)
{
    shore_desk_t *a = desks[0], *b = desks[1];
    if (stage == 0) {
        CHECK(shore_desk_page(a) == SHORE_DESK_LIGHT && shore_desk_page(b) == SHORE_DESK_HOME);
        CHECK(navigation[0] == 1 && !navigation[1]);
        CHECK(shore_desk_show(a, SHORE_DESK_HOME));
        CHECK(shore_meter_push(shore_desk_meter(a), -311));
        CHECK(shore_meter_push_gap(shore_desk_meter(b)));
        shore_desk_refresh(a);
        shore_desk_refresh(b);
    } else if (stage == 1) {
        lv_obj_set_size(shore_desk_object(b), 144, 144);
        lv_obj_update_layout(panel);
    } else {
        shore_reading_t r;
        CHECK(shore_meter_read(shore_desk_meter(a), &r) && r.value == -311);
        CHECK(shore_meter_read(shore_desk_meter(b), &r) && r.value == SHORE_METER_MISSING);
        CHECK(shore_desk_page(a) == SHORE_DESK_HOME && navigation[0] == 1);
        CHECK(shore_desk_page(b) == SHORE_DESK_METER && navigation[1] == 1);
    }
    return 0;
}
EXPORT(pair_focus) int pair_focus(int stage)
{
    shore_desk_t *a = desks[0], *b = desks[1];
    lv_area_t box;
    shore_countdown_state_t s;
    if (!stage) {
        CHECK(!shore_desk_countdown(NULL) && !shore_desk_add_countdown(NULL, 10));
        CHECK(!shore_desk_countdown_area(a, &box));
        CHECK(shore_desk_add_countdown(a, 1) && shore_desk_add_countdown(b, 3599));
        CHECK(!shore_desk_add_countdown(a, 60));
        CHECK(shore_desk_show(a, SHORE_DESK_HOME) && shore_desk_show(b, SHORE_DESK_HOME));
        CHECK(shore_desk_countdown_area(a, &box) && !shore_desk_countdown_area(b, NULL));
        CHECK(shore_countdown_action(shore_desk_countdown(a), SHORE_CD_TOGGLE));
    } else if (stage == 1) {
        CHECK(shore_desk_page(b) == SHORE_DESK_COUNTDOWN);
        CHECK(shore_desk_page(a) == SHORE_DESK_HOME);
        CHECK(shore_countdown_read(shore_desk_countdown(a), &s) && s.phase == SHORE_CD_DONE);
        CHECK(shore_countdown_read(shore_desk_countdown(b), &s) && s.seconds == 3599 &&
              s.phase == SHORE_CD_IDLE);
        CHECK(shore_countdown_action(shore_desk_countdown(b), SHORE_CD_TOGGLE));
        CHECK(shore_desk_show(b, SHORE_DESK_HOME));
        lv_obj_set_size(shore_desk_object(b), 136, 136);
        lv_obj_update_layout(panel);
    } else {
        CHECK(shore_desk_page(b) == SHORE_DESK_HOME);
        CHECK(shore_countdown_read(shore_desk_countdown(b), &s) && s.remaining_ms == 3598000);
        CHECK(shore_countdown_read(shore_desk_countdown(a), &s) && s.remaining_ms == 0);
    }
    return 0;
}
EXPORT(pair_sensors) int pair_sensors(int stage)
{
    shore_desk_t *a = desks[0], *b = desks[1];
    shore_meter_config_t cfg = SHORE_METER_DEFAULT;
    cfg.quantity = SHORE_HUMIDITY;
    if (!stage) {
        CHECK(!shore_desk_sensor(NULL, SHORE_TEMPERATURE));
        CHECK(!shore_desk_open_sensor(NULL, SHORE_HUMIDITY));
        CHECK(!shore_desk_add_sensor(a, NULL));
        CHECK(!shore_desk_show(a, SHORE_DESK_SENSORS));
        CHECK(!shore_desk_show(a, SHORE_DESK_COMPARE));
        CHECK(!shore_desk_compare_step(a, 1) && !shore_desk_compare_seek(a, 1));
        cfg.interval = 0;
        CHECK(!shore_desk_add_sensor(a, &cfg));
        cfg.interval = 5;
        CHECK(shore_desk_add_sensor(a, &cfg) && shore_desk_add_sensor(b, &cfg));
        CHECK(!shore_desk_add_sensor(b, &cfg));
        cfg.quantity = SHORE_VOLTAGE;
        CHECK(shore_desk_add_sensor(b, &cfg));
        CHECK(!shore_desk_open_sensor(a, SHORE_VOLTAGE));
        shore_comparison_t v;
        CHECK(!shore_desk_compare_read(NULL, &v) && !shore_desk_compare_read(a, NULL));
        CHECK(shore_desk_show(a, SHORE_DESK_COMPARE));
        CHECK(shore_desk_compare_read(a, &v) && v.installed == 3 && v.scheduled == 1);
        CHECK(!shore_desk_compare_step(a, -1));
        CHECK(shore_meter_push(shore_desk_meter(a), 15));
        CHECK(shore_desk_compare_step(a, -1));
        CHECK(shore_desk_compare_read(a, &v) && !v.following && v.time < v.last);
        CHECK(shore_desk_compare_read(b, &v) && v.installed == 7 && v.following);
        shore_desk_compare_latest(a);
        CHECK(shore_desk_compare_read(a, &v) && v.time == v.last);
        CHECK(shore_desk_show(a, SHORE_DESK_SENSORS));
        CHECK(shore_desk_show(b, SHORE_DESK_SENSORS));
        CHECK(shore_desk_sensor(a, SHORE_HUMIDITY) != shore_desk_sensor(b, SHORE_HUMIDITY));
    } else if (stage == 1) {
        CHECK(shore_meter_push(shore_desk_sensor(a, SHORE_HUMIDITY), 622));
        CHECK(shore_meter_push(shore_desk_sensor(b, SHORE_HUMIDITY), 800));
        shore_desk_refresh_sensor(a, SHORE_HUMIDITY);
        shore_desk_refresh_sensor(b, SHORE_HUMIDITY);
        shore_desk_refresh_sensor(a, SHORE_VOLTAGE);
        CHECK(navigation[0] == 1 && navigation[1] == 1);
    } else {
        shore_reading_t r;
        CHECK(shore_desk_quantity(a) == SHORE_HUMIDITY);
        CHECK(shore_desk_quantity(b) == SHORE_HUMIDITY);
        CHECK(shore_meter_read(shore_desk_meter(a), &r) && r.value == 622);
        CHECK(shore_meter_read(shore_desk_meter(b), &r) && r.value == 800);
        CHECK(navigation[0] == 2 && navigation[1] == 2);
        CHECK(shore_desk_open_sensor(b, SHORE_VOLTAGE));
        CHECK(shore_desk_quantity(b) == SHORE_VOLTAGE);
        CHECK(!shore_meter_read(shore_desk_meter(b), &r));
        CHECK(shore_desk_quantity(a) == SHORE_HUMIDITY && navigation[1] == 2);
    }
    return 0;
}
EXPORT(light_pair) int light_pair(void)
{
    shore_light_config_t cfg = SHORE_LIGHT_DEFAULT;
    shore_light_mix_t out = {17, 29};
    CHECK(!shore_light_mix(cfg.state, 0, &out));
    CHECK(!shore_light_mix(cfg.state, 65536, &out));
    CHECK(!shore_light_mix((shore_light_state_t){1, 2730, true}, 1023, &out));
    CHECK(out.warm == 17 && out.cool == 29);
    CHECK(!shore_light_mix(cfg.state, 1023, NULL));
    CHECK(!shore_light_create(NULL, NULL));
    CHECK(!shore_light_object(NULL));
    shore_light_cancel_touch(NULL);
    cfg.state.brightness = 0;
    CHECK(!shore_light_create(lv_screen_active(), &cfg));
    cfg.state.brightness = 68;
    for (unsigned scale = 1; scale <= 65535; scale = scale * 2 + 1) {
        for (int n = 1; n <= 100; n++) {
            unsigned last = 0;
            for (int k = 2700; k <= 6500; k += 100) {
                shore_light_state_t s = {n, k, true};
                CHECK(shore_light_mix(s, scale, &out));
                CHECK(out.warm + out.cool == (scale * n + 50) / 100);
                CHECK(out.cool >= last);
                if (k == 2700)
                    CHECK(!out.cool);
                if (k == 6500)
                    CHECK(!out.warm);
                last = out.cool;
                s.on = false;
                CHECK(shore_light_mix(s, scale, &out));
                CHECK(!out.warm && !out.cool);
            }
        }
    }
    panel = lv_obj_create(lv_screen_active());
    CHECK(panel);
    lv_obj_remove_style_all(panel);
    lv_obj_set_scrollable(panel, false);
    lv_obj_set_size(panel, 320, 240);
    for (int i = 0; i < 2; i++) {
        cfg.shape = SHORE_ROUND;
        lights[i] = shore_light_create(panel, i ? &cfg : NULL);
        CHECK(lights[i]);
        lv_obj_t *o = shore_light_object(lights[i]);
        lv_obj_set_size(o, 128, 128);
        lv_obj_set_pos(o, 10 + 160 * i, 30);
        lv_obj_add_event_cb(o, card_changed, LV_EVENT_VALUE_CHANGED, &edits[i]);
    }
    lv_obj_update_layout(panel);
    return 0;
}
EXPORT(light_pair_check) int light_pair_check(int step)
{
    shore_light_state_t a, b;
    CHECK(shore_light_read(lights[0], &a) && shore_light_read(lights[1], &b));
    CHECK(!a.on && a.brightness == 68 && edits[0] == 1);
    CHECK(b.on && b.kelvin == 4000);
    if (step == 0) {
        CHECK(!shore_light_set_large_touch(NULL, true) && !shore_light_large_touch(NULL));
        CHECK(!shore_light_large_touch(lights[0]) && !shore_light_large_touch(lights[1]));
        CHECK(shore_light_set_large_touch(lights[1], true));
        CHECK(!shore_light_large_touch(lights[0]) && shore_light_large_touch(lights[1]));
        CHECK(!edits[1]);
        CHECK(!shore_light_set(lights[0], (shore_light_state_t){5, 6550, true}));
        CHECK(shore_light_set(lights[1], (shore_light_state_t){72, 4000, true}));
        shore_light_theme(lights[1], SHORE_SAND);
        CHECK(!edits[1]);
    } else if (step == 1) {
        CHECK(b.brightness == 72 && !edits[1]);
        CHECK(shore_light_set_large_touch(lights[1], true));
        CHECK(!shore_light_set_large_touch(lights[1], false));
        lv_obj_set_size(shore_light_object(lights[1]), 132, 132);
        lv_obj_update_layout(panel);
        CHECK(shore_light_large_touch(lights[1]));
    } else {
        CHECK(shore_light_set_large_touch(lights[1], false));
        CHECK(b.brightness >= 49 && b.brightness <= 52 && edits[1] == 1);
    }
    return 0;
}
EXPORT(test_lifetimes) int test_lifetimes(void)
{
    lv_obj_delete(panel);
    shore_config_t cfg = SHORE_DEFAULT;
    cfg.playing = false;
    for (int i = 0; i < 12; i++) {
        panel = lv_obj_create(lv_screen_active());
        CHECK(panel);
        lv_obj_remove_style_all(panel);
        lv_obj_set_size(panel, 320, 240);
        shore_ui_t *a = shore_create(panel, &cfg);
        shore_ui_t *b = shore_create(panel, &cfg);
        CHECK(a && b);
        shore_action(a, SHORE_CHANGE_THEME);
        shore_action(a, SHORE_CHANGE_VIEW);
        shore_action(a, SHORE_BACK_15);
        CHECK(shore_get(a).theme == SHORE_SAND && shore_get(a).panorama);
        CHECK(shore_get(a).minute == cfg.minute - 15);
        CHECK(shore_get(b).theme == SHORE_DEEP && !shore_get(b).panorama);
        CHECK(shore_get(b).minute == cfg.minute);
        lv_obj_set_size(panel, 172, 320);
        lv_obj_update_layout(panel);
        CHECK(lv_obj_get_width(shore_object(a)) == 172);
        CHECK(lv_obj_get_height(shore_object(b)) == 320);
        CHECK(shore_texture_bytes(a) > 0 && shore_texture_bytes(a) <= 84000);
        shore_action(b, SHORE_TOGGLE);
        lv_obj_delete(shore_object(a));
        lv_obj_delete(panel);
        // Step past the removed instance's timer deadline.
        lv_tick_inc(130);
        lv_timer_handler();
    }
    return 0;
}
