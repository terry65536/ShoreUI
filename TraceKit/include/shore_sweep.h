// SPDX-License-Identifier: MIT
#pragma once
#include <stdbool.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif

enum {
    SHORE_SWEEP_MAX = 225,
    SHORE_SWEEP_BYTES = (SHORE_SWEEP_MAX + 7) / 8,
    SHORE_SWEEP_LINE = 96,
    SHORE_SWEEP_HOLD_MS = 1200
};
typedef enum { SHORE_SWEEP_IDLE, SHORE_SWEEP_ACTIVE, SHORE_SWEEP_DONE } shore_sweep_phase_t;
typedef struct {
    uint16_t w, h, cols, rows, rings, total;
    uint16_t count, rim_count, rim_total;
    uint32_t start;
    uint8_t hits[SHORE_SWEEP_BYTES], pending[SHORE_SWEEP_BYTES];
    int16_t last;
    uint8_t contact;
    bool round, central;
    shore_sweep_phase_t phase;
} shore_sweep_t;

/* Standalone, one caller-owned state per panel. Coordinates are logical pixels.
 * The first contact arms the test. Subsequent samples are staged until up. */
bool shore_sweep_init(shore_sweep_t *s, unsigned w, unsigned h, bool round);
int shore_sweep_zone(const shore_sweep_t *s, int x, int y);
bool shore_sweep_center(const shore_sweep_t *s, unsigned id, int *x, int *y);
bool shore_sweep_rim(const shore_sweep_t *s, unsigned id);
/* 0 unobserved, 1 committed, 2 provisional, -1 invalid. */
int shore_sweep_status(const shore_sweep_t *s, unsigned id);
/* The input functions return true if the view needs repainting. After an
 * invalid reading, discard the whole contact and wait for physical release. */
bool shore_sweep_press(shore_sweep_t *s, uint32_t ms, int x, int y);
bool shore_sweep_abort(shore_sweep_t *s);
bool shore_sweep_release(shore_sweep_t *s, uint32_t ms);
/* Manual stop discards an unfinished contact and freezes committed zones. */
bool shore_sweep_stop(shore_sweep_t *s);
bool shore_sweep_report(const shore_sweep_t *s, char out[SHORE_SWEEP_LINE]);
#ifdef __cplusplus
}
#endif
