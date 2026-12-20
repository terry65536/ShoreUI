// SPDX-License-Identifier: MIT
// Linked into a separate test build. Only public ShoreUI / LVGL APIs are used.
#include "shore_ui.h"
#include <stddef.h>

#define EXPORT(name) __attribute__((export_name(#name)))
#define CHECK(condition)                                                                           \
    do {                                                                                           \
        if (!(condition))                                                                          \
            return __LINE__;                                                                       \
    } while (0)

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
