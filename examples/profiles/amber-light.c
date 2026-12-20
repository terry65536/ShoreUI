#include "shore_palette.h"
#include "shore_light.h"

static void output(shore_light_t *lamp)
{
    shore_light_state_t state;
    shore_light_mix_t mix;
    if (shore_light_read(lamp, &state) && shore_light_mix(state, 1023, &mix)) {
        /* Pass mix.warm and mix.cool to your driver here. */
    }
}

static void changed(lv_event_t *event)
{
    output(lv_event_get_user_data(event));
}

shore_light_t *open_light(lv_obj_t *parent)
{
    shore_light_config_t cfg = SHORE_LIGHT_DEFAULT;
    cfg.shape = SHORE_ROUND;
    cfg.theme = SHORE_OLED;
    cfg.state = (shore_light_state_t){68, 4000, true};
    shore_light_t *lamp = shore_light_create(parent, &cfg);
    if (lamp) {
        shore_light_set_large_touch(lamp, true);
        const shore_palette_t palette = { 0x211536, 0xFFF3E9, 0xFFA187, 0x7EEBD9 };
        shore_light_palette(lamp, &palette);
        lv_obj_add_event_cb(shore_light_object(lamp), changed, LV_EVENT_VALUE_CHANGED, lamp);
        output(lamp);
    }
    return lamp;
}
