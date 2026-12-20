#include "shore_palette.h"
#include "shore_ui.h"

void show_shore(lv_obj_t *parent)
{
    shore_config_t cfg = SHORE_DEFAULT;
    cfg.minute = 1062;
    cfg.speed = 60;
    cfg.playing = false;
    cfg.bay = 0;
    cfg.shape = SHORE_ROUND;
    cfg.theme = SHORE_DEEP;
    cfg.panorama = false;
    cfg.still = false;
    shore_ui_t *ui = shore_create(parent, &cfg);
    if (!ui) return;
    shore_set_large_touch(ui, true);
    const shore_palette_t palette = { 0x211536, 0xFFF3E9, 0xFFA187, 0x7EEBD9 };
    shore_ui_palette(ui, &palette);
}
