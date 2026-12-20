// SPDX-License-Identifier: MIT
// Example only. Review the pins, panel orientation and backlight circuit first.
#include "sdkconfig.h"
#include "esp_lcd_panel_io.h"
#include "esp_lcd_panel_ops.h"
#include "esp_lcd_panel_vendor.h"
#include "esp_log.h"
#include "esp_system.h"
#include "esp_lvgl_port.h"
#include "driver/spi_master.h"
#include "driver/gpio.h"
#include "driver/i2c_master.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "shore_ui.h"
#ifdef CONFIG_SHORE_CALIBRATE
#include "shore_calibration.h"
#include "shore_panel.h"
#endif

#include "shore_display.h"
#if defined(CONFIG_SHORE_PALETTE_LOCAL) && !SHORE_LCD_TEST
#include "shore_palette_local.h"
#endif
#define FACE (SHORE_LCD_ROUND ? SHORE_ROUND : SHORE_RECT)
static const char *TAG = "ShoreUI";

#if SHORE_LCD_TEST
#include "shore_testcard.h"
typedef shore_testcard_t app_view_t;
#elif defined(CONFIG_SHORE_DESK_DEMO)
#include "shore_desk.h"
typedef shore_desk_t app_view_t;
#ifdef CONFIG_SHORE_FEED_DEMO
#include "shore_feed_freertos.h"
static shore_feed_queue_t pending;
static shore_feed_t feed;
static void apply_on_return(lv_event_t *e)
{
    shore_desk_t *desk = lv_event_get_user_data(e);
    if (shore_desk_page(desk) != SHORE_DESK_SENSORS || !pending.handle)
        return;
    shore_feed_result_t result[3];
    unsigned n = shore_feed_drain(&pending, &feed, 3, result);
    for (unsigned i = 0; i < n; i++)
        ESP_LOGI(TAG, "Sample result %d", (int)result[i]);
    if (!uxQueueMessagesWaiting(pending.handle)) {
        // In this finite demo the single producer finished before unlock.
        shore_feed_queue_destroy(&pending);
        ESP_LOGI(TAG, "All sample groups delivered");
    }
}
static void prepare_samples(shore_desk_t *desk)
{
    static const shore_sample_t packets[] = {{SHORE_TEMPERATURE, 1, 246},
                                             {SHORE_HUMIDITY, 1, 578},
                                             {SHORE_VOLTAGE, 1, 331},
                                             {SHORE_TEMPERATURE, 3, 254},
                                             {SHORE_HUMIDITY, 2, SHORE_METER_MISSING},
                                             {SHORE_VOLTAGE, 2, 330},
                                             {SHORE_TEMPERATURE, 2, 250},
                                             {SHORE_HUMIDITY, 2, 565},
                                             {SHORE_VOLTAGE, 2, 330},
                                             {SHORE_TEMPERATURE, 4, 257},
                                             {SHORE_HUMIDITY, 3, 572},
                                             {SHORE_VOLTAGE, 3, 329}};
    const unsigned count = sizeof packets / sizeof packets[0];
    shore_feed_init(&feed, desk);
    ESP_ERROR_CHECK(shore_feed_queue_create(&pending, count) ? ESP_OK : ESP_ERR_NO_MEM);
    for (unsigned i = 0; i < count; i++)
        ESP_ERROR_CHECK(shore_feed_post(&pending, packets[i]) ? ESP_OK : ESP_FAIL);
    lv_obj_add_event_cb(shore_desk_object(desk), apply_on_return, LV_EVENT_VALUE_CHANGED, desk);
}
#endif
#ifdef CONFIG_SHORE_DESK_LOCAL
#include "shore_desk_local.h"
#else
static shore_desk_t *default_desk(lv_obj_t *parent)
{
    shore_desk_config_t cfg = SHORE_DESK_DEFAULT;
    cfg.coast.shape = FACE;
    cfg.coast.theme = cfg.meter.theme = cfg.light.theme = (shore_theme_t)CONFIG_SHORE_THEME;
    cfg.coast.bay = CONFIG_SHORE_BAY;
    cfg.coast.speed = CONFIG_SHORE_SPEED;
#ifdef CONFIG_SHORE_STILL
    cfg.coast.still = true;
#endif
#ifdef CONFIG_SHORE_PANORAMA
    cfg.coast.panorama = true;
#endif
    shore_desk_t *desk = shore_desk_create(parent, &cfg);
    if (!desk)
        return NULL;
#ifdef CONFIG_SHORE_DESK_COUNTDOWN
    if (!shore_desk_add_countdown(desk, CONFIG_SHORE_DESK_SECONDS)) {
        lv_obj_delete(shore_desk_object(desk));
        return NULL;
    }
#endif
    static const int16_t demo[] = {210, 211, 213, 210, 220, 225, 219, 215,
                                   216, 219, 211, 231, 228, 230, 235, 237};
    if (!shore_meter_load(shore_desk_meter(desk), 480, demo, sizeof demo / sizeof demo[0])) {
        lv_obj_delete(shore_desk_object(desk));
        return NULL;
    }
#ifdef CONFIG_SHORE_DESK_SENSORS
    static const int16_t humidity[] = {622, 625, 617, 613, 595, 580, 602, 621,
                                       659, 662, 661, 647, 646, 638, 622, 631};
    static const int16_t voltage[] = {396, 387, 383, 375, 369, 367, 366, 358,
                                      352, 349, 345, 334, 337, 340, 334, 329};
    cfg.meter.quantity = SHORE_HUMIDITY;
    shore_meter_t *rh = shore_desk_add_sensor(desk, &cfg.meter);
    cfg.meter.quantity = SHORE_VOLTAGE;
    shore_meter_t *v = shore_desk_add_sensor(desk, &cfg.meter);
    if (!rh || !v || !shore_meter_load(rh, 480, humidity, sizeof humidity / sizeof humidity[0]) ||
        !shore_meter_load(v, 480, voltage, sizeof voltage / sizeof voltage[0]) ||
        !shore_desk_show(desk, SHORE_DESK_SENSORS)) {
        lv_obj_delete(shore_desk_object(desk));
        return NULL;
    }
#endif
    shore_desk_refresh(desk);
    return desk;
}
#endif
#elif defined(CONFIG_SHORE_COUNTDOWN_DEMO)
#include "shore_countdown.h"
#ifdef CONFIG_SHORE_COUNTDOWN_LOCAL
#include "shore_countdown_local.h"
#endif
typedef shore_countdown_t app_view_t;
static void countdown_finished(lv_event_t *e)
{
    (void)e;
    ESP_LOGI(TAG, "Countdown finished");
}
#elif defined(CONFIG_SHORE_PICKER_DEMO)
#include "shore_picker.h"
#ifdef CONFIG_SHORE_PICKER_LOCAL
#include "shore_picker_local.h"
#endif
typedef shore_picker_t app_view_t;
static void picker_changed(lv_event_t *e)
{
    shore_picker_config_t cfg;
    shore_swatch_t c;
    if (shore_picker_read(lv_event_get_user_data(e), &cfg) && shore_hsv_color(cfg.hsv, &c)) {
        if (lv_event_get_code(e) == LV_EVENT_READY)
            ESP_LOGI(TAG, "Saved swatch %u in RAM", 1 + *(const unsigned *)lv_event_get_param(e));
        ESP_LOGI(TAG, "Color #%06X, RGB565 0x%04X", (unsigned)c.rgb, (unsigned)c.rgb565);
    }
}
#elif defined(CONFIG_SHORE_RULER_DEMO)
#include "shore_ruler.h"
#ifdef CONFIG_SHORE_RULER_LOCAL
#include "shore_ruler_local.h"
#endif
typedef shore_ruler_t app_view_t;
static void ruler_changed(lv_event_t *e)
{
    shore_ruler_config_t c;
    if (shore_ruler_read(lv_event_get_user_data(e), &c))
        ESP_LOGI(TAG, "Ruler raw value %ld, decimals %u", (long)c.value, (unsigned)c.decimals);
}
#elif defined(CONFIG_SHORE_LIGHT_DEMO)
#include "shore_light.h"
typedef shore_light_t app_view_t;
static void show_output(shore_light_t *lamp)
{
    shore_light_state_t v;
    shore_light_mix_t mix;
    if (shore_light_read(lamp, &v) && shore_light_mix(v, 1023, &mix))
        ESP_LOGI(TAG, "Light demo %s %u%% %u K  warm %u  cool %u", v.on ? "on" : "off",
                 (unsigned)v.brightness, (unsigned)v.kelvin, (unsigned)mix.warm,
                 (unsigned)mix.cool);
}
static void light_changed(lv_event_t *e)
{
    show_output(lv_event_get_user_data(e));
}
#elif defined(CONFIG_SHORE_METER_DEMO)
#include "shore_meter.h"
typedef shore_meter_t app_view_t;
// Synthetic data only. The timer runs on LVGL's own FreeRTOS task.
static const int16_t temperatures[] = {
    183, 185, 188, 191, 190, 189, 191, 195, 201, 206, 208, 205, 201, 199, 198, 199, 202, 207,
    210, 214, 215, 219, 225, 233, 242, 246, 247, 245, 241, 240, 239, 241, 243, 242, 238, 234,
    232, 234, 237, 240, 241, 239, 236, 232, 231, 233, 236, 238, 236, 235, 231, 227, 224, 219,
    216, 211, 209, 206, 204, 203, 200, 197, 194, 193, 191, 189, 188, 186, 183, 181, 180, 182};
static void next_reading(lv_timer_t *timer)
{
    static unsigned index = 48;
    shore_meter_t *meter = lv_timer_get_user_data(timer);
#ifdef CONFIG_SHORE_METER_GAPS
    if (index % 24 == 6 || index % 24 == 7)
        shore_meter_push_gap(meter);
    else
#endif
        shore_meter_push(meter, temperatures[index]);
    index = (index + 1) % (sizeof temperatures / sizeof temperatures[0]);
}
#else
typedef shore_ui_t app_view_t;
#endif

#ifdef CONFIG_SHORE_TOUCH
#ifdef CONFIG_SHORE_PRESS_LOCAL
#include "shore_press_local.h"
_Static_assert(SHORE_PRESS_MS >= 150 && SHORE_PRESS_MS <= 1500,
               "TraceKit long press threshold must be 150..1500 ms");
#endif
#if defined(CONFIG_SHORE_TRACE_ONCE) || defined(CONFIG_SHORE_GUIDE) || defined(CONFIG_SHORE_SWEEP)
#include "shore_trace.h"
#include "esp_timer.h"
#include "freertos/semphr.h"
#include <stdio.h>
#ifdef CONFIG_SHORE_SWEEP
#if SHORE_LCD_TEST || defined(CONFIG_SHORE_TRACE_ONCE) || defined(CONFIG_SHORE_GUIDE)
#error "Coverage test requires the normal coast view with other recorders off"
#endif
#include "shore_sweep_view.h"
static shore_sweep_t sweep;
static lv_obj_t *sweep_layer;
#elif defined(CONFIG_SHORE_GUIDE)
#if SHORE_LCD_TEST || defined(CONFIG_SHORE_TRACE_ONCE)
#error "Guided sampling requires the normal coast view and single-trace mode off"
#endif
#include "shore_guide_view.h"
static shore_guide_t guide;
static lv_obj_t *guide_layer;
#else
static shore_trace_t trace;
#endif
static SemaphoreHandle_t trace_ready;
static uint32_t trace_ms(void)
{
    return (uint32_t)(esp_timer_get_time() / 1000);
}
static bool trace_print(void *ctx, const char *line)
{
    (void)ctx;
    return puts(line) >= 0;
}
#endif
#ifdef CONFIG_SHORE_TOUCH_FILTER
#include "shore_touch_filter.h"
#ifdef CONFIG_SHORE_FILTER_LOCAL
#include "shore_filter_local.h"
#endif
static shore_touch_filter_t touch_filter;
#endif
static void cancel_view(lv_indev_t *dev)
{
#ifdef CONFIG_SHORE_SWEEP
    if (shore_sweep_abort(&sweep))
        shore_sweep_refresh(sweep_layer, &sweep);
#endif
#ifdef CONFIG_SHORE_GUIDE
    unsigned contact = guide.contact;
    shore_guide_abort(&guide);
    if (contact != guide.contact)
        lv_obj_invalidate(guide_layer);
#endif
#ifdef CONFIG_SHORE_TOUCH_FILTER
    shore_touch_filter_reset(&touch_filter);
#endif
#if SHORE_LCD_TEST
    shore_testcard_cancel_touch(lv_indev_get_user_data(dev));
#elif defined(CONFIG_SHORE_DESK_DEMO)
    shore_desk_cancel_touch(lv_indev_get_user_data(dev));
#elif defined(CONFIG_SHORE_COUNTDOWN_DEMO)
    shore_countdown_cancel_touch(lv_indev_get_user_data(dev));
#elif defined(CONFIG_SHORE_PICKER_DEMO)
    shore_picker_cancel_touch(lv_indev_get_user_data(dev));
#elif defined(CONFIG_SHORE_RULER_DEMO)
    shore_ruler_cancel_touch(lv_indev_get_user_data(dev));
#elif defined(CONFIG_SHORE_LIGHT_DEMO)
    shore_light_cancel_touch(lv_indev_get_user_data(dev));
#elif defined(CONFIG_SHORE_METER_DEMO)
    shore_meter_cancel_touch(lv_indev_get_user_data(dev));
#else
    shore_cancel_touch(lv_indev_get_user_data(dev));
#endif
}
static i2c_master_dev_handle_t ft;
#ifdef CONFIG_SHORE_CALIBRATE
static shore_calibration_t *wizard;
static shore_touch_map_t map;
#if !SHORE_LCD_TEST && !defined(CONFIG_SHORE_METER_DEMO) && !defined(CONFIG_SHORE_LIGHT_DEMO) &&   \
    !defined(CONFIG_SHORE_RULER_DEMO) && !defined(CONFIG_SHORE_PICKER_DEMO) && !defined(CONFIG_SHORE_COUNTDOWN_DEMO)
static shore_config_t before;
static shore_ui_t *clock_view(app_view_t *view)
{
#ifdef CONFIG_SHORE_DESK_DEMO
    return shore_desk_coast(view);
#else
    return view;
#endif
}
#endif
static void read_calibration(lv_indev_t *dev, bool down, shore_xy_t raw)
{
    if (shore_calibration_feed(wizard, down, raw) != SHORE_CAL_DONE)
        return;
    shore_touch_profile_t p;
    if (!shore_calibration_result(wizard, &map, &p))
        return;
    lv_obj_delete(shore_calibration_object(wizard));
    wizard = NULL;
#if !SHORE_LCD_TEST && !defined(CONFIG_SHORE_METER_DEMO) && !defined(CONFIG_SHORE_LIGHT_DEMO) &&   \
    !defined(CONFIG_SHORE_RULER_DEMO) && !defined(CONFIG_SHORE_PICKER_DEMO) && !defined(CONFIG_SHORE_COUNTDOWN_DEMO)
    shore_set(clock_view(lv_indev_get_user_data(dev)), before);
#else
    (void)dev;
#endif
    ESP_LOGI(TAG, "Calibrated %ux%u, check error %u px (RAM only)", (unsigned)p.width,
             (unsigned)p.height, (unsigned)map.error_px);
    ESP_LOGI(TAG,
             "#define SHORE_PANEL_PROFILE {%u, %u, %s, {{%u,%u},{%u,%u},{%u,%u},{%u,%u},{%u,%u}}}",
             (unsigned)p.width, (unsigned)p.height, p.round ? "true" : "false",
             (unsigned)p.raw[0].x, (unsigned)p.raw[0].y, (unsigned)p.raw[1].x, (unsigned)p.raw[1].y,
             (unsigned)p.raw[2].x, (unsigned)p.raw[2].y, (unsigned)p.raw[3].x, (unsigned)p.raw[3].y,
             (unsigned)p.raw[4].x, (unsigned)p.raw[4].y);
}
#endif
static void pointer_read(lv_indev_t *dev, lv_indev_data_t *out)
{
    // Ignore the rest of a contact after a bus fault or an invalid sample.
    // A read error must never activate the previously pressed button.
    static bool reject;
    static lv_point_t last;
    uint8_t reg = 2, data[5];
    out->state = LV_INDEV_STATE_RELEASED;
    out->point = last;
    if (i2c_master_transmit_receive(ft, &reg, 1, data, 5, 10) != ESP_OK || (data[0] & 15) > 1) {
#ifdef CONFIG_SHORE_TRACE_ONCE
        shore_trace_abort(&trace);
#endif
#ifdef CONFIG_SHORE_CALIBRATE
        if (wizard)
            shore_calibration_cancel(wizard);
#endif
        cancel_view(dev);
        reject = true;
        return;
    }
    if (!(data[0] & 15)) {
#ifdef CONFIG_SHORE_SWEEP
        if (sweep.contact && shore_sweep_release(&sweep, trace_ms())) {
            shore_sweep_refresh(sweep_layer, &sweep);
            if (sweep.phase == SHORE_SWEEP_DONE)
                xSemaphoreGive(trace_ready);
        }
#endif
#ifdef CONFIG_SHORE_GUIDE
        if (guide.contact) {
            bool notify = shore_guide_release(&guide, trace_ms());
            lv_obj_invalidate(guide_layer);
            if (notify)
                xSemaphoreGive(trace_ready);
        }
#endif
        bool cancelled = false;
#ifdef CONFIG_SHORE_TOUCH_FILTER
        cancelled = !shore_touch_filter_finish(&touch_filter);
#endif
        if (cancelled)
            cancel_view(dev);
#ifdef CONFIG_SHORE_TRACE_ONCE
        if ((trace.count || trace.discarded) && !trace.sealed &&
            shore_trace_release(&trace, trace_ms(), cancelled))
            xSemaphoreGive(trace_ready);
#endif
#ifdef CONFIG_SHORE_CALIBRATE
        if (wizard && !reject)
            read_calibration(dev, false, (shore_xy_t){0});
#endif
        reject = false;
        return;
    }
    if (reject)
        return;
    int x = ((data[1] & 15) << 8) | data[2], y = ((data[3] & 15) << 8) | data[4];
#ifdef CONFIG_SHORE_CALIBRATE
    shore_xy_t raw = {(uint16_t)x, (uint16_t)y}, mapped;
    if (wizard) {
        read_calibration(dev, true, raw);
        return;
    }
    if (!shore_touch_map(&map, raw, &mapped)) {
#ifdef CONFIG_SHORE_TRACE_ONCE
        shore_trace_abort(&trace);
#endif
        cancel_view(dev);
        reject = true;
        return;
    }
    x = mapped.x;
    y = mapped.y;
#else
#if SHORE_LCD_TOUCH_NATIVE
    shore_display_native_touch(&x, &y);
#else
#ifdef CONFIG_SHORE_SWAP
    int temp = x;
    x = y;
    y = temp;
#endif
#ifdef CONFIG_SHORE_FLIP_X
    x = WIDTH - 1 - x;
#endif
#ifdef CONFIG_SHORE_FLIP_Y
    y = HEIGHT - 1 - y;
#endif
#endif
    if (!shore_display_contains(x, y)) {
#ifdef CONFIG_SHORE_TRACE_ONCE
        shore_trace_abort(&trace);
#endif
        cancel_view(dev);
        reject = true;
        return;
    }
#endif
#ifdef CONFIG_SHORE_SWEEP
    if (shore_sweep_press(&sweep, trace_ms(), x, y))
        shore_sweep_refresh(sweep_layer, &sweep);
    return;
#elif defined(CONFIG_SHORE_GUIDE)
    unsigned contact = guide.contact;
    shore_guide_press(&guide, trace_ms(), x, y);
    if (contact != guide.contact)
        lv_obj_invalidate(guide_layer);
    return; // Keep the underlying coast controls inactive throughout capture.
#elif defined(CONFIG_SHORE_TRACE_ONCE)
    if (!trace.sealed)
        shore_trace_press(&trace, trace_ms(), x, y);
#endif
#ifdef CONFIG_SHORE_TOUCH_FILTER
    shore_xy_t stable;
    shore_touch_filter_push(&touch_filter, (shore_xy_t){(uint16_t)x, (uint16_t)y}, &stable);
    last = (lv_point_t){stable.x, stable.y};
#else
    last = (lv_point_t){x, y};
#endif
    out->point = last;
    out->state = LV_INDEV_STATE_PRESSED;
}
static void add_touch(lv_display_t *display, app_view_t *ui)
{
    i2c_master_bus_handle_t bus;
    i2c_master_bus_config_t cfg = {.i2c_port = I2C_NUM_0,
                                   .sda_io_num = CONFIG_SHORE_SDA,
                                   .scl_io_num = CONFIG_SHORE_SCL,
                                   .clk_source = I2C_CLK_SRC_DEFAULT,
                                   .glitch_ignore_cnt = 7,
                                   .flags.enable_internal_pullup = true};
    ESP_ERROR_CHECK(i2c_new_master_bus(&cfg, &bus));
    if (i2c_master_probe(bus, 0x38, 30) != ESP_OK) {
        ESP_LOGW(TAG, "No touch response at 0x38. Continuing without touch input.");
        ESP_ERROR_CHECK(i2c_del_master_bus(bus));
        return;
    }
    i2c_device_config_t chip = {
        .device_address = 0x38, .dev_addr_length = I2C_ADDR_BIT_LEN_7, .scl_speed_hz = 100000};
    ESP_ERROR_CHECK(i2c_master_bus_add_device(bus, &chip, &ft));
#ifdef CONFIG_SHORE_TOUCH_FILTER
#ifdef CONFIG_SHORE_FILTER_LOCAL
    const shore_filter_config_t cfg_filter = SHORE_FILTER_PROJECT;
#else
    const shore_filter_config_t cfg_filter = SHORE_FILTER_DEFAULT;
#endif
    ESP_ERROR_CHECK(shore_touch_filter_init(&touch_filter, &cfg_filter) ? ESP_OK : ESP_ERR_INVALID_ARG);
#endif
#ifdef CONFIG_SHORE_SWEEP
    sweep_layer = shore_sweep_mount(ui, &sweep);
    ESP_ERROR_CHECK(sweep_layer ? ESP_OK : ESP_ERR_INVALID_ARG);
    trace_ready = xSemaphoreCreateBinary();
    ESP_ERROR_CHECK(trace_ready ? ESP_OK : ESP_ERR_NO_MEM);
#elif defined(CONFIG_SHORE_TRACE_ONCE) || defined(CONFIG_SHORE_GUIDE)
    unsigned dead = 0, jump = 0;
#ifdef CONFIG_SHORE_TOUCH_FILTER
    dead = cfg_filter.dead_px;
    jump = cfg_filter.jump_px;
#endif
#ifdef CONFIG_SHORE_GUIDE
    guide_layer = shore_guide_mount(ui, &guide, dead, jump);
    ESP_ERROR_CHECK(guide_layer ? ESP_OK : ESP_ERR_INVALID_ARG);
#else
    ESP_ERROR_CHECK(shore_trace_init(&trace, WIDTH, HEIGHT, SHORE_LCD_ROUND, dead, jump)
                        ? ESP_OK : ESP_ERR_INVALID_ARG);
#endif
    trace_ready = xSemaphoreCreateBinary();
    ESP_ERROR_CHECK(trace_ready ? ESP_OK : ESP_ERR_NO_MEM);
#endif
    lv_indev_t *pointer = lv_indev_create();
    ESP_ERROR_CHECK(pointer ? ESP_OK : ESP_ERR_NO_MEM);
#ifdef CONFIG_SHORE_CALIBRATE
    bool reuse = false;
#ifdef SHORE_PANEL_PROFILE
    const shore_touch_profile_t preset = SHORE_PANEL_PROFILE;
    reuse = preset.width == WIDTH && preset.height == HEIGHT && preset.round == SHORE_LCD_ROUND &&
            shore_touch_fit(&preset, &map) == SHORE_FIT_OK;
    if (reuse)
        ESP_LOGI(TAG, "Reusing validated touch profile");
    else
        ESP_LOGW(TAG, "Profile does not fit this display, opening calibration");
#endif
    if (!reuse) {
        wizard = shore_calibration_create(lv_display_get_screen_active(display), WIDTH, HEIGHT,
                                          SHORE_LCD_ROUND);
        ESP_ERROR_CHECK(wizard ? ESP_OK : ESP_ERR_NO_MEM);
#if !SHORE_LCD_TEST && !defined(CONFIG_SHORE_METER_DEMO) && !defined(CONFIG_SHORE_LIGHT_DEMO) &&   \
    !defined(CONFIG_SHORE_RULER_DEMO) && !defined(CONFIG_SHORE_PICKER_DEMO) && !defined(CONFIG_SHORE_COUNTDOWN_DEMO)
        before = shore_get(clock_view(ui));
        shore_config_t paused = before;
        paused.playing = false;
        shore_set(clock_view(ui), paused);
#endif
    }
#endif
    lv_indev_set_user_data(pointer, ui);
    lv_indev_set_type(pointer, LV_INDEV_TYPE_POINTER);
#ifdef CONFIG_SHORE_PRESS_LOCAL
    lv_indev_set_long_press_time(pointer, SHORE_PRESS_MS);
#endif
    lv_indev_set_display(pointer, display);
    lv_indev_set_read_cb(pointer, pointer_read);
}
#endif

void app_main(void)
{
    ESP_LOGI(TAG, "ST7789 %dx%d, rotation %d, gap (%d,%d), %d DMA rows, %d buffer bytes", WIDTH,
             HEIGHT, SHORE_LCD_ROT, SHORE_LCD_X, SHORE_LCD_Y, ROWS, WIDTH * ROWS * 4);
    const spi_bus_config_t bus = {.sclk_io_num = CONFIG_SHORE_SCLK,
                                  .mosi_io_num = CONFIG_SHORE_MOSI,
                                  .miso_io_num = -1,
                                  .quadwp_io_num = -1,
                                  .quadhd_io_num = -1,
                                  .max_transfer_sz = WIDTH * ROWS * 2};
    ESP_ERROR_CHECK(spi_bus_initialize(SPI2_HOST, &bus, SPI_DMA_CH_AUTO));
    esp_lcd_panel_io_handle_t io;
    const esp_lcd_panel_io_spi_config_t link = {.dc_gpio_num = CONFIG_SHORE_DC,
                                                .cs_gpio_num = CONFIG_SHORE_CS,
                                                .pclk_hz = 40000000,
                                                .lcd_cmd_bits = 8,
                                                .lcd_param_bits = 8,
                                                .spi_mode = 0,
                                                .trans_queue_depth = 6};
    ESP_ERROR_CHECK(esp_lcd_new_panel_io_spi(SPI2_HOST, &link, &io));
    esp_lcd_panel_handle_t lcd;
    esp_lcd_panel_dev_config_t panel = {.reset_gpio_num = CONFIG_SHORE_RST,
                                        .rgb_ele_order = SHORE_LCD_BGR ? LCD_RGB_ELEMENT_ORDER_BGR
                                                                       : LCD_RGB_ELEMENT_ORDER_RGB,
                                        .bits_per_pixel = 16};
    ESP_ERROR_CHECK(esp_lcd_new_panel_st7789(io, &panel, &lcd));
    ESP_ERROR_CHECK(esp_lcd_panel_reset(lcd));
    ESP_ERROR_CHECK(esp_lcd_panel_init(lcd));
    ESP_ERROR_CHECK(esp_lcd_panel_set_gap(lcd, SHORE_LCD_X, SHORE_LCD_Y));
#if SHORE_LCD_INVERT
    ESP_ERROR_CHECK(esp_lcd_panel_invert_color(lcd, true));
#endif
    ESP_ERROR_CHECK(esp_lcd_panel_disp_on_off(lcd, true));
    lvgl_port_cfg_t port = ESP_LVGL_PORT_INIT_CONFIG();
    port.task_stack = 10240;
    ESP_ERROR_CHECK(lvgl_port_init(&port)); // Starts the FreeRTOS LVGL task.
    const lvgl_port_display_cfg_t cfg = {
        .io_handle = io,
        .panel_handle = lcd,
        .buffer_size = WIDTH * ROWS,
        .double_buffer = true,
        .hres = WIDTH,
        .vres = HEIGHT,
        .color_format = LV_COLOR_FORMAT_RGB565,
        .rotation = {.swap_xy = LCD_SWAP, .mirror_x = LCD_MX, .mirror_y = LCD_MY},
        .flags = {.buff_dma = true, .swap_bytes = true}};
    lv_display_t *display = lvgl_port_add_disp(&cfg);
    ESP_ERROR_CHECK(display ? ESP_OK : ESP_ERR_NO_MEM);
    if (!lvgl_port_lock(0))
        return;
#if SHORE_LCD_TEST
    app_view_t *ui = shore_testcard_create(lv_display_get_screen_active(display), FACE);
    ESP_ERROR_CHECK(ui ? ESP_OK : ESP_ERR_NO_MEM);
#elif defined(CONFIG_SHORE_DESK_DEMO)
#ifdef CONFIG_SHORE_DESK_LOCAL
    app_view_t *ui = shore_desk_from_project(lv_display_get_screen_active(display), FACE);
#else
    app_view_t *ui = default_desk(lv_display_get_screen_active(display));
#endif
    ESP_ERROR_CHECK(ui ? ESP_OK : ESP_ERR_NO_MEM);
#ifdef CONFIG_SHORE_WHOLE_SCENE
    shore_set_partial(shore_desk_coast(ui), false);
#endif
#ifdef CONFIG_SHORE_LARGE_TOUCH
    ESP_ERROR_CHECK(shore_set_large_touch(shore_desk_coast(ui), true) ? ESP_OK : ESP_FAIL);
#endif
#ifdef CONFIG_SHORE_LIGHT_LARGE_TOUCH
    ESP_ERROR_CHECK(shore_light_set_large_touch(shore_desk_light(ui), true) ? ESP_OK : ESP_FAIL);
#endif
#ifdef CONFIG_SHORE_FEED_DEMO
    prepare_samples(ui);
#endif
#elif defined(CONFIG_SHORE_COUNTDOWN_DEMO)
#ifdef CONFIG_SHORE_COUNTDOWN_LOCAL
    app_view_t *ui = shore_countdown_from_project(lv_display_get_screen_active(display), FACE);
#else
    shore_countdown_config_t countdown = SHORE_COUNTDOWN_DEFAULT;
    countdown.shape = FACE;
    countdown.theme = (shore_theme_t)CONFIG_SHORE_THEME;
    app_view_t *ui = shore_countdown_create(lv_display_get_screen_active(display), &countdown);
#endif
    ESP_ERROR_CHECK(ui ? ESP_OK : ESP_ERR_NO_MEM);
    lv_obj_add_event_cb(shore_countdown_object(ui), countdown_finished, LV_EVENT_READY, NULL);
#elif defined(CONFIG_SHORE_PICKER_DEMO)
#ifdef CONFIG_SHORE_PICKER_LOCAL
    app_view_t *ui = shore_picker_from_project(lv_display_get_screen_active(display), FACE);
#else
    shore_picker_config_t palette = SHORE_PICKER_DEFAULT;
    palette.shape = FACE;
    palette.theme = (shore_theme_t)CONFIG_SHORE_THEME;
    app_view_t *ui = shore_picker_create(lv_display_get_screen_active(display), &palette);
#endif
    ESP_ERROR_CHECK(ui ? ESP_OK : ESP_ERR_NO_MEM);
    lv_obj_add_event_cb(shore_picker_object(ui), picker_changed, LV_EVENT_VALUE_CHANGED, ui);
    lv_obj_add_event_cb(shore_picker_object(ui), picker_changed, LV_EVENT_READY, ui);
#elif defined(CONFIG_SHORE_RULER_DEMO)
#ifdef CONFIG_SHORE_RULER_LOCAL
    app_view_t *ui = shore_ruler_from_project(lv_display_get_screen_active(display), FACE);
#else
    shore_ruler_config_t scale = SHORE_RULER_DEFAULT;
    scale.shape = FACE;
    scale.theme = (shore_theme_t)CONFIG_SHORE_THEME;
    app_view_t *ui = shore_ruler_create(lv_display_get_screen_active(display), &scale);
#endif
    ESP_ERROR_CHECK(ui ? ESP_OK : ESP_ERR_NO_MEM);
    lv_obj_add_event_cb(shore_ruler_object(ui), ruler_changed, LV_EVENT_VALUE_CHANGED, ui);
#ifdef CONFIG_SHORE_KEYPAD_START
    ESP_ERROR_CHECK(shore_ruler_edit(ui) ? ESP_OK : ESP_ERR_NO_MEM);
#endif
#elif defined(CONFIG_SHORE_LIGHT_DEMO)
    shore_light_config_t lamp = SHORE_LIGHT_DEFAULT;
    lamp.shape = FACE;
    lamp.theme = (shore_theme_t)CONFIG_SHORE_THEME;
    app_view_t *ui = shore_light_create(lv_display_get_screen_active(display), &lamp);
    ESP_ERROR_CHECK(ui ? ESP_OK : ESP_ERR_NO_MEM);
#ifdef CONFIG_SHORE_LIGHT_LARGE_TOUCH
    ESP_ERROR_CHECK(shore_light_set_large_touch(ui, true) ? ESP_OK : ESP_FAIL);
#endif
    lv_obj_add_event_cb(shore_light_object(ui), light_changed, LV_EVENT_VALUE_CHANGED, ui);
    show_output(ui);
#elif defined(CONFIG_SHORE_METER_DEMO)
    shore_meter_config_t cfg_meter = SHORE_METER_DEFAULT;
    cfg_meter.shape = FACE;
    cfg_meter.theme = (shore_theme_t)CONFIG_SHORE_THEME;
    app_view_t *ui = shore_meter_create(lv_display_get_screen_active(display), &cfg_meter);
    ESP_ERROR_CHECK(ui ? ESP_OK : ESP_ERR_NO_MEM);
#ifdef CONFIG_SHORE_METER_GAPS
    int16_t initial[48];
    for (unsigned i = 0; i < 48; i++)
        initial[i] =
            (i == 12 || i == 13 || i == 14 || i == 32) ? SHORE_METER_MISSING : temperatures[i];
    ESP_ERROR_CHECK(shore_meter_load_slots(ui, 8 * 60, initial, 48) ? ESP_OK : ESP_ERR_INVALID_ARG);
#else
    ESP_ERROR_CHECK(shore_meter_load(ui, 8 * 60, temperatures, 48) ? ESP_OK : ESP_ERR_INVALID_ARG);
#endif
#ifdef CONFIG_SHORE_METER_DETAIL
    shore_meter_set_detail(ui, true);
#endif
    ESP_ERROR_CHECK(lv_timer_create(next_reading, 3000, ui) ? ESP_OK : ESP_ERR_NO_MEM);
    ESP_LOGI(TAG, "Simulated temperature history. 3 real seconds per 5-minute sample.");
#else
    shore_config_t start = SHORE_DEFAULT;
    start.shape = FACE;
    start.theme = (shore_theme_t)CONFIG_SHORE_THEME;
    start.bay = CONFIG_SHORE_BAY;
    start.speed = CONFIG_SHORE_SPEED;
#ifdef CONFIG_SHORE_STILL
    start.still = true;
#endif
#ifdef CONFIG_SHORE_PANORAMA
    start.panorama = true;
#endif
    shore_ui_t *ui = shore_create(lv_display_get_screen_active(display), &start);
    ESP_ERROR_CHECK(ui ? ESP_OK : ESP_ERR_NO_MEM);
#ifdef CONFIG_SHORE_WHOLE_SCENE
    shore_set_partial(ui, false);
#endif
#ifdef CONFIG_SHORE_LARGE_TOUCH
    ESP_ERROR_CHECK(shore_set_large_touch(ui, true) ? ESP_OK : ESP_FAIL);
#endif
#endif
#if defined(CONFIG_SHORE_PALETTE_LOCAL) && !SHORE_LCD_TEST
#if defined(CONFIG_SHORE_DESK_DEMO)
    bool themed = shore_desk_palette(ui, &shore_project_palette);
#elif defined(CONFIG_SHORE_COUNTDOWN_DEMO)
    bool themed = shore_countdown_palette(ui, &shore_project_palette);
#elif defined(CONFIG_SHORE_PICKER_DEMO)
    bool themed = shore_picker_palette(ui, &shore_project_palette);
#elif defined(CONFIG_SHORE_RULER_DEMO)
    bool themed = shore_ruler_palette(ui, &shore_project_palette);
#elif defined(CONFIG_SHORE_LIGHT_DEMO)
    bool themed = shore_light_palette(ui, &shore_project_palette);
#elif defined(CONFIG_SHORE_METER_DEMO)
    bool themed = shore_meter_palette(ui, &shore_project_palette);
#else
    bool themed = shore_ui_palette(ui, &shore_project_palette);
#endif
    ESP_ERROR_CHECK(themed ? ESP_OK : ESP_ERR_INVALID_ARG);
#endif
#ifdef CONFIG_SHORE_TOUCH
    add_touch(display, ui);
#endif
    lvgl_port_unlock();
#if CONFIG_SHORE_BL >= 0
    ESP_ERROR_CHECK(gpio_set_direction(CONFIG_SHORE_BL, GPIO_MODE_OUTPUT));
    ESP_ERROR_CHECK(gpio_set_level(CONFIG_SHORE_BL, 1));
#endif
    ESP_LOGI(TAG, "Ready: %dx%d, heap free %lu", WIDTH, HEIGHT,
             (unsigned long)esp_get_free_heap_size());
#if defined(CONFIG_SHORE_TOUCH) && defined(CONFIG_SHORE_TRACE_ONCE)
    // The LVGL callback only seals the sample buffer and signals this task.
    // If no controller was found, add_touch never created the semaphore.
    if (trace_ready && xSemaphoreTake(trace_ready, portMAX_DELAY) == pdTRUE) {
        if (!shore_trace_write(&trace, trace_print, NULL))
            ESP_LOGW(TAG, "Trace output incomplete");
        vSemaphoreDelete(trace_ready);
    }
#elif defined(CONFIG_SHORE_TOUCH) && defined(CONFIG_SHORE_SWEEP)
    if (trace_ready && xSemaphoreTake(trace_ready, portMAX_DELAY) == pdTRUE) {
        char line[SHORE_SWEEP_LINE];
        if (!shore_sweep_report(&sweep, line) || !trace_print(NULL, line) || fflush(stdout))
            ESP_LOGW(TAG, "Coverage report incomplete");
        vSemaphoreDelete(trace_ready);
    }
#elif defined(CONFIG_SHORE_TOUCH) && defined(CONFIG_SHORE_GUIDE)
    if (trace_ready) {
        for (unsigned step = 0; step < SHORE_GUIDE_COUNT; ++step) {
            if (xSemaphoreTake(trace_ready, portMAX_DELAY) != pdTRUE ||
                guide.phase != SHORE_GUIDE_WRITING)
                break;
            // No UART writes under the LVGL lock. Only one frame can be in flight.
            bool ok = shore_guide_write(&guide, trace_print, NULL) && fflush(stdout) == 0;
            if (!lvgl_port_lock(0))
                return;
            shore_guide_ack(&guide, ok);
            lv_obj_invalidate(guide_layer);
            lvgl_port_unlock();
            if (!ok)
                break;
        }
        vSemaphoreDelete(trace_ready);
    }
#endif
}
