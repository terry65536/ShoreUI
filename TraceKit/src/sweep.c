// SPDX-License-Identifier: MIT
#include "shore_sweep.h"
#include "line_crc.h"
#include <stdio.h>
#include <string.h>

static unsigned clamp(unsigned v, unsigned lo, unsigned hi)
{
    return v < lo ? lo : v > hi ? hi : v;
}
static unsigned odd(unsigned length, unsigned unit, unsigned shorter)
{
    return 1 + 2 * ((length * unit) / (2 * shorter));
}
bool shore_sweep_init(shore_sweep_t *s, unsigned w, unsigned h, bool round)
{
    if (!s || w < 128 || h < 128 || w > 1024 || h > 1024 || w * h > 655360 || w * 10 > h * 28 ||
        h * 10 > w * 28 || (round && w != h))
        return false;
    memset(s, 0, sizeof *s);
    s->w = w;
    s->h = h;
    s->round = round;
    s->last = -1;
    unsigned shortest = w < h ? w : h;
    if (round) {
        s->rings = clamp((w + 36) / 72, 2, 5);
        s->total = 1 + 4 * s->rings * (s->rings + 1);
        s->rim_total = 8 * s->rings;
    } else {
        unsigned unit = clamp(1 + 2 * (shortest / 72), 5, 9);
        s->cols = odd(w, unit, shortest);
        s->rows = odd(h, unit, shortest);
        s->total = s->cols * s->rows;
        s->rim_total = 2 * (s->cols + s->rows) - 4;
    }
    return s->total <= SHORE_SWEEP_MAX;
}
static unsigned first(unsigned ring) { return 1 + 4 * ring * (ring - 1); }
int shore_sweep_zone(const shore_sweep_t *s, int x, int y)
{
    if (!s || !s->total || (unsigned)x >= s->w || (unsigned)y >= s->h)
        return -1;
    if (!s->round)
        return y * s->rows / s->h * s->cols + x * s->cols / s->w;
    /* Pixel centres, doubled. Use squared radii and octant slopes instead
     * of atan2. Each ring r has 8r sectors, clockwise from twelve o'clock. */
    int dx = 2 * x + 1 - s->w, dy = 2 * y + 1 - s->h;
    unsigned d = dx * dx + dy * dy, unit = 2 * s->rings + 1;
    if (d > (unsigned)s->w * s->w)
        return -1;
    unsigned r = 0;
    while (r < s->rings) {
        unsigned edge = (2 * r + 1) * s->w;
        if (d * unit * unit <= edge * edge)
            break;
        r++;
    }
    if (!r)
        return 0;
    unsigned a, b, q;
    if (dx >= 0 && dy < 0) {
        q = 0;
        a = -dy;
        b = dx;
    } else if (dx >= 0) {
        q = 1;
        a = dx;
        b = dy;
    } else if (dy >= 0) {
        q = 2;
        a = dy;
        b = -dx;
    } else {
        q = 3;
        a = -dx;
        b = -dy;
    }
    unsigned part = a > b ? b * r / a : 2 * r - 1 - clamp(a * r / b, 0, r - 1);
    return first(r) + 2 * r * q + part;
}
static unsigned isqrt(unsigned n)
{
    unsigned root = 0;
    for (unsigned bit = 1u << 12; bit; bit >>= 1) {
        unsigned test = root | bit;
        if (test * test <= n)
            root = test;
    }
    return root;
}
bool shore_sweep_center(const shore_sweep_t *s, unsigned id, int *x, int *y)
{
    if (!s || id >= s->total || !x || !y)
        return false;
    if (!s->round) {
        *x = (2 * (id % s->cols) + 1) * s->w / (2 * s->cols);
        *y = (2 * (id / s->cols) + 1) * s->h / (2 * s->rows);
        return true;
    }
    if (!id) {
        *x = *y = s->w / 2;
        return true;
    }
    unsigned r = 1;
    while (id >= first(r + 1))
        r++;
    unsigned k = id - first(r), quad = k / (2 * r), part = k % (2 * r);
    int a = part < r ? 2 * r : 2 * (2 * r - part) - 1, b = part < r ? 2 * part + 1 : 2 * r;
    int dx = quad == 0 ? b : quad == 1 ? a : quad == 2 ? -b : -a;
    int dy = quad == 0 ? -a : quad == 1 ? b : quad == 2 ? a : -b;
    int radius = 2 * r * s->w, den = (2 * s->rings + 1) * isqrt((a * a + b * b) * 65536u);
    *x = (s->w + dx * radius * 256 / den) / 2;
    *y = (s->h + dy * radius * 256 / den) / 2;
    return true;
}
bool shore_sweep_rim(const shore_sweep_t *s, unsigned id)
{
    if (!s || id >= s->total)
        return false;
    if (s->round)
        return id >= first(s->rings);
    unsigned x = id % s->cols, y = id / s->cols;
    return !x || !y || x + 1 == s->cols || y + 1 == s->rows;
}
int shore_sweep_status(const shore_sweep_t *s, unsigned id)
{
    if (!s || id >= s->total)
        return -1;
    unsigned mask = 1u << (id & 7);
    return s->hits[id / 8] & mask ? 1 : s->pending[id / 8] & mask ? 2 : 0;
}
static void clear_contact(shore_sweep_t *s)
{
    memset(s->pending, 0, sizeof s->pending);
    s->contact = 0;
    s->last = -1;
    s->central = false;
}
bool shore_sweep_abort(shore_sweep_t *s)
{
    if (!s || s->phase == SHORE_SWEEP_DONE || s->contact == 2)
        return false;
    bool dirty = s->contact == 1;
    clear_contact(s);
    s->contact = 2;
    return dirty;
}
bool shore_sweep_press(shore_sweep_t *s, uint32_t ms, int x, int y)
{
    if (!s || s->phase == SHORE_SWEEP_DONE || s->contact == 2)
        return false;
    int z = shore_sweep_zone(s, x, y);
    if (z < 0)
        return shore_sweep_abort(s);
    bool fresh = !s->contact;
    if (fresh) {
        s->contact = 1;
        s->start = ms;
        s->central = true;
    }
    if (s->phase == SHORE_SWEEP_IDLE)
        return fresh;
    if (z != (s->round ? 0 : s->total / 2))
        s->central = false;
    if (z == s->last)
        return false;
    s->pending[z / 8] |= 1u << (z & 7);
    s->last = z;
    return true;
}
bool shore_sweep_stop(shore_sweep_t *s)
{
    if (!s || s->phase == SHORE_SWEEP_DONE)
        return false;
    clear_contact(s);
    s->phase = SHORE_SWEEP_DONE;
    return true;
}
bool shore_sweep_release(shore_sweep_t *s, uint32_t ms)
{
    if (!s || s->phase == SHORE_SWEEP_DONE || !s->contact)
        return false;
    if (s->contact == 2) {
        clear_contact(s);
        return false;
    }
    if (s->phase == SHORE_SWEEP_IDLE)
        s->phase = SHORE_SWEEP_ACTIVE;
    else {
        if (s->central && ms - s->start >= SHORE_SWEEP_HOLD_MS)
            return shore_sweep_stop(s);
        for (unsigned i = 0; i < s->total; i++) {
            if (shore_sweep_status(s, i) != 2)
                continue;
            s->hits[i / 8] |= 1u << (i & 7);
            s->count++;
            if (shore_sweep_rim(s, i))
                s->rim_count++;
        }
        if (s->count == s->total)
            s->phase = SHORE_SWEEP_DONE;
    }
    clear_contact(s);
    return true;
}
bool shore_sweep_report(const shore_sweep_t *s, char out[SHORE_SWEEP_LINE])
{
    if (!s || !out || !s->total || s->total > SHORE_SWEEP_MAX || s->phase != SHORE_SWEEP_DONE)
        return false;
    static const char hex[] = "0123456789ABCDEF";
    int n = snprintf(out, SHORE_SWEEP_LINE, "SC1,%u,%u,%u,", (unsigned)s->w, (unsigned)s->h,
                     (unsigned)s->round);
    if (n <= 0 || n + 2 * ((s->total + 7) / 8) + 10 > SHORE_SWEEP_LINE)
        return false;
    for (int i = 0; i < (s->total + 7) / 8; i++) {
        unsigned b = s->hits[i];
        out[n++] = hex[b >> 4];
        out[n++] = hex[b & 15];
    }
    out[n] = 0;
    uint32_t crc = ~shore_line_crc(UINT32_MAX, out);
    return snprintf(out + n, SHORE_SWEEP_LINE - n, ",%08lX", (unsigned long)crc) == 9;
}
