// SPDX-License-Identifier: MIT
// Original pixel landscape. The terrain is deterministic and the palette
// interpolates between keyframes. No filesystem, sprite sheets or network.
#include "internal.h"
#include <stdlib.h>
#include <math.h>
typedef uint32_t rgb;
typedef struct {
    uint16_t *px;
    int w, h;
} surface;
typedef struct {
    int time;
    rgb zenith, sky, haze, light, far, near, sea, deep, foam, grass, edge, rock, shade;
} key;
static const key keys[] = {{0, 0x0c1237, 0x233575, 0x708ada, 0xe4fbff, 0x3e508f, 0x252f62, 0x3166a0,
                            0x0a1d3a, 0x76deee, 0x245577, 0x5883ac, 0x242947, 0x101830},
                           {270, 0x111538, 0x324982, 0xab89bd, 0xffe8d2, 0x695c95, 0x373566,
                            0x3a6295, 0x12243d, 0xc7d9ff, 0x315371, 0x775d77, 0x313256, 0x0b142b},
                           {365, 0x553f82, 0xe38591, 0xffcc86, 0xfff3bd, 0xbc6f81, 0x674d76,
                            0xc88187, 0x1b3c60, 0xffdea2, 0x49776a, 0xd68a69, 0x59415b, 0x232840},
                           {490, 0x215da3, 0x50b6d6, 0xffe4bf, 0xfff6cf, 0x86b3ba, 0x3c7086,
                            0x3cbdcb, 0x0a435e, 0xa8f4ec, 0x579a62, 0xe3b072, 0x665976, 0x20364b},
                           {740, 0x17458c, 0x409fde, 0xaaf6f9, 0xfff1ae, 0x70bbcf, 0x3282a2,
                            0x24b7d2, 0x09426b, 0xc3fff1, 0x55ab65, 0xd3b17c, 0x5d6180, 0x13375b},
                           {940, 0x325599, 0x79ade3, 0xffdfa4, 0xfff6ba, 0x9f97ba, 0x416d92,
                            0x43b4c3, 0x133d61, 0xfff0be, 0x689753, 0xf3b36c, 0x7b5770, 0x253049},
                           {1060, 0x37336f, 0xef7786, 0xffc078, 0xffefab, 0xbe6775, 0x754666,
                            0xe58670, 0x1b3156, 0xffdc86, 0x676d49, 0xf69959, 0x774259, 0x291e3c},
                           {1125, 0x171943, 0x994584, 0xff7962, 0xffc082, 0x984163, 0x492f5b,
                            0xa65077, 0x161f49, 0xffb393, 0x3a5364, 0xbc6967, 0x493153, 0x171731},
                           {1205, 0x101638, 0x373777, 0x977cbb, 0xffeddf, 0x665994, 0x39305e,
                            0x595490, 0x0e203c, 0xc1a6e9, 0x244463, 0x676990, 0x292949, 0x11162e},
                           {1440, 0x0c1237, 0x233575, 0x708ada, 0xe4fbff, 0x3e508f, 0x252f62,
                            0x3166a0, 0x0a1d3a, 0x76deee, 0x245577, 0x5883ac, 0x242947, 0x101830}};
static rgb mix(rgb a, rgb b, int m)
{
    unsigned t = bound(m, 0, 256), u = 256 - t;
    return ((((a & 0xff00ff) * u + (b & 0xff00ff) * t) >> 8) & 0xff00ff) |
           ((((a & 0x00ff00) * u + (b & 0x00ff00) * t) >> 8) & 0x00ff00);
}
static key palette(int minute)
{
    int i = 1;
    while (minute > keys[i].time)
        i++;
    key a = keys[i - 1], b = keys[i];
    int k = (minute - a.time) * 256 / (b.time - a.time);
#define LERP(c) a.c = mix(a.c, b.c, k)
    LERP(zenith);
    LERP(sky);
    LERP(haze);
    LERP(light);
    LERP(far);
    LERP(near);
    LERP(sea);
    LERP(deep);
    LERP(foam);
    LERP(grass);
    LERP(edge);
    LERP(rock);
    LERP(shade);
#undef LERP
    return a;
}
static uint16_t pack(rgb c)
{
    return (uint16_t)(((c >> 8) & 0xf800) | ((c >> 5) & 0x7e0) | ((c >> 3) & 31));
}
// Work in the packed texture for the final glow and the contrast mask.
static void tint(surface s, int x, int y, rgb color, int amount)
{
    if (x < 0 || x >= s.w || y < 0 || y >= s.h || amount <= 0)
        return;
    uint16_t *p = &s.px[y * s.w + x];
    rgb raw = ((*p & 0xf800u) << 8) | ((*p & 0x07e0u) << 5) | ((*p & 0x001fu) << 3);
    *p = pack(mix(raw | 0x040204u, color, amount));
}
static unsigned hash(unsigned seed)
{
    seed ^= seed >> 16;
    seed *= 0x7feb352du;
    seed ^= seed >> 15;
    seed *= 0x846ca68bu;
    return seed ^ (seed >> 16);
}
static void fill(surface s, int x, int y, int w, int h, rgb c)
{
    int x1 = smax(0, x), x2 = smin(s.w, x + w), y2 = smin(s.h, y + h);
    if (x1 >= x2)
        return;
    uint16_t v = pack(c);
    for (int j = smax(0, y); j < y2; j++) {
        uint16_t *p = s.px + j * s.w;
        for (int i = x1; i < x2; i++)
            p[i] = v;
    }
}
static void dot(surface s, int x, int y, rgb c)
{
    fill(s, x, y, 1, 1, c);
}
static void orb(surface s, int x, int y, int r, rgb c)
{
    for (int i = -r; i <= r; i++) {
        int dx = (int)sqrtf((float)(r * r - i * i));
        fill(s, x - dx, y + i, dx * 2 + 1, 1, c);
    }
}
static void pine(surface s, int x, int y, int h, key k)
{
    fill(s, x, y - h, 1, h, k.shade);
    for (int i = 1; i < h - 1; i++) {
        int d = (i + (i % 4) * 2) / 5;
        fill(s, x - d, y - h + i, d + 1, 1, mix(k.shade, k.grass, 90));
        fill(s, x, y - h + i, d + 1, 1, k.shade);
        if (i % 3 == 0)
            dot(s, x - d, y - h + i, k.grass);
    }
}
static void house(surface s, int x, int y, int u, key k, bool lit)
{
    fill(s, x - 7 * u, y - 7 * u, 14 * u, 7 * u, k.shade);
    fill(s, x - 6 * u, y - 5 * u, 11 * u, 5 * u, mix(k.haze, k.rock, 120));
    fill(s, x + u, y - 5 * u, 5 * u, 5 * u, k.rock);
    fill(s, x - 4 * u, y - 4 * u, 2 * u, 3 * u, lit ? 0xffcf6c : k.shade);
    fill(s, x + 2 * u, y - 4 * u, 2 * u, 4 * u, k.shade);
    fill(s, x - 5 * u, y - 10 * u, 2 * u, 5 * u, k.shade);
    for (int i = 0; i < 4 * u; i++) {
        fill(s, x - 4 * u - i, y - 9 * u + i, 8 * u + i * 2, 1, k.shade);
        fill(s, x - 4 * u - i, y - 9 * u + i, 7 * u, 1, 0xc54938);
    }
    fill(s, x - 4 * u, y - 9 * u, 7 * u, 1, k.edge);
}
static void tower(surface s, int x, int y, int h, key k, bool lit, unsigned phase)
{
    int u = smax(1, h / 32);
    int top = y - h * 3 / 4;
    rgb red = lit ? 0xb84248 : 0xe34835;
    for (int i = 0; i <= y - top; i++) {
        int d = smax(3, (h * 10 + 12 * i) / 100);
        bool band = (i * 5 / (y - top + 1)) % 2;
        rgb wall = band ? red : (lit ? 0xa99ab3 : 0xffe4c4);
        fill(s, x - d - 1, top + i, 2 * d + 3, 1, k.shade);
        fill(s, x - d, top + i, 2 * d, 1, wall);
        fill(s, x + d / 3, top + i, d - d / 3, 1, mix(wall, k.shade, 130));
        if (!band)
            dot(s, x - d, top + i, k.light);
    }
    fill(s, x - u, y - 5 * u, u * 2 + 1, 5 * u, k.shade);
    fill(s, x - u, top + 2 * u, u + 1, 2 * u, k.shade);
    fill(s, x - u, top + 9 * u, u + 1, 2 * u, k.shade);
    int a = smax(3, h / 9);
    fill(s, x - a, top - a - 2, 2 * a + 1, a + 3, k.shade);
    fill(s, x - a + 1, top - a - 1, a * 2 - 1, a, lit ? 0xffbf42 : k.haze);
    fill(s, x + 1, top - a - 1, u, a, k.shade);
    fill(s, x - a - 2, top, 2 * a + 5, 2, k.shade);
    fill(s, x - a - 2, top - 3 * u, 2 * a + 5, 1, k.shade);
    for (int i = -a - 2; i <= a + 2; i += u * 2)
        fill(s, x + i, top - 3 * u, 1, 3 * u, k.shade);
    for (int i = 0; i <= a + 1; i++) {
        fill(s, x - i, top - 2 * a - 3 + i, 2 * i + 1, 1, k.shade);
        if (i > 1)
            fill(s, x - i + 1, top - 2 * a - 3 + i, i + 1, 1, red);
    }
    fill(s, x, top - 2 * a - 6, 1, 5, k.shade);
    dot(s, x, top - 2 * a - 6, lit ? 0xff844f : k.edge);
    if (lit && phase % 24 < 15) {
        orb(s, x - 1, top - 1 - a / 2, u + 1, 0xffc450);
        orb(s, x - 1, top - 1 - a / 2, u, 0xfff9c1);
    }
}
static int ridge(int x, int scale, unsigned seed)
{
    int i = x / scale, f = x % scale;
    int a = hash(seed + i) % 256, b = hash(seed + i + 1) % 256;
    return (a * (scale - f) + b * f) / scale;
}
void shore_art(uint16_t *buf, int w, int h, int t, int level, int bay, unsigned phase, bool round)
{
    surface s = {buf, w, h};
    key k = palette(t);
    if (w < 32 || h < 24) {
        fill(s, 0, 0, w, h, k.zenith);
        return;
    }
    int seed = bay * 361, unit = smax(1, smin(w / 205, h / 90));
    bool night = t < 330 || t > 1140, lit = t < 390 || t >= 1030;
    int sea = h * (round ? 72 : 65) / 100 - level * h / 12000;
    int tx = w * (round ? 77 : 73) / 100, ty = h * 70 / 100;
    int ht = smin(h * (round ? 34 : 43) / 100, w / 4);
    int sx = w * (round ? 30 : 55) / 100 + (t % 720 - 360) * w / 5000;
    int radius = smax(3, smin(w / 16, h / 7));
    int noon = night ? smin(t, 1440 - t) : abs(720 - t);
    int sy = sea - radius - (410 - bound(noon, 0, 410)) * h / (round ? 2300 : 1280);
    if (round) {
        sy = sea - radius / 2;
        sx = w / 4;
    } else
        sy = smax(sy, radius + 4);
    // Sky, atmospheric scatter and a soft shadow under the clock.
    for (int y = 0; y < sea; y++) {
        int f = y * 256 / sea;
        rgb sky = f < 158 ? mix(k.zenith, k.sky, f * 256 / 158)
                          : mix(k.sky, k.haze, (f - 158) * 256 / 98);
        for (int x = 0; x < w; x++) {
            int dx = abs(x - sx), dy = abs(y - sy);
            int glow = 110 - (dx + dy) * 28 / radius;
            rgb c = mix(sky, k.light, glow);
            int shade = round ? 158 - y * 146 / sea : (w * 50 / 100 - x) * 410 / w;
            s.px[y * w + x] = pack(mix(c, 0x121f43, shade + (int)(hash(y * w + x) % 7) - 3));
        }
    }
    if (night || t > 1080 || t < 360)
        for (int i = 0; i < w / 3; i++) {
            int x = hash(102 + i) % w, y = hash(1700 + i) % (sea * 4 / 5);
            dot(s, x, y, mix(k.sky, k.light, 90 + hash(i + phase / 6) % 160));
            if (i % 17 == 0) {
                fill(s, x - 1, y, 3, 1, k.haze);
                fill(s, x, y - 1, 1, 3, k.light);
            }
        }
    orb(s, sx, sy, radius, k.light);
    if (night)
        orb(s, sx + radius / 2, sy - radius / 3, radius - 1, mix(k.zenith, k.sky, 174));
    // Hand-stepped wind streaks.
    for (int i = 0; i < 16; i++) {
        int x = (hash(242 + i + seed) + phase / 6) % (w + w / 3) - w / 5;
        int y = (30 + hash(i + seed + 73) % 63) * sea / 100;
        if ((x < w * 32 / 100 && !round) || (round && y < sea / 2))
            continue;
        int n = w / 20 + hash(i + 17) % smax(1, w / 7);
        rgb edge = mix(k.sky, k.haze, 155);
        fill(s, x, y, n, 1, edge);
        fill(s, x + n / 4, y - 1, n / 3, 1, edge);
        if (i % 2)
            fill(s, x - n / 3, y + 2, n * 2 / 3, 1, mix(k.haze, k.light, 66));
    }
    for (int x = 0; x < w; x++) {
        int valley = bound(abs(x - sx) * 340 / w, 12, 180);
        int b = seed + 11;
        int z = (ridge(x, w / 8, b) + ridge(x, w / 22, b + 33) / 2 + ridge(x, 3, b + 2) / 5);
        int dh = z * h * valley / 230000;
        fill(s, x, sea - dh, 1, dh, k.far);
        int near = bound((abs(x - sx) * 360 / w - 76), 0, 128);
        dh = (ridge(x, w / 9, b + 51) + ridge(x, 4, b + 67) / 4) * h * near / 196000;
        fill(s, x, sea - dh, 1, dh, k.near);
    }
    // Bands of specular reflections move independently of the terrain.
    for (int y = sea; y < h; y++) {
        int f = (y - sea) * 256 / (h - sea);
        rgb water = mix(k.sea, k.deep, smin(256, f * 5 / 4));
        fill(s, 0, y, w, 1, water);
        for (int i = 0; i < 13; i++) {
            unsigned z = hash(y * 21 + i + seed);
            int x = (z + phase / (1 + i % 4)) % w;
            fill(s, x, y, 1 + (z >> 8) % (w / 14), 1,
                 mix(water, (i % 4) ? k.near : k.foam, (z >> 16) % 95));
        }
        int a = radius + f / 16;
        for (int j = 0; j < (f < 155 ? 4 : 2); j++) {
            unsigned z = hash(y * 15 + j + phase / 2);
            int x = sx - a + (z % (a * 2)), len = 1 + (z >> 12) % a;
            fill(s, x - len / 2, y, len, 1, mix(water, k.light, 242 - f * 4 / 5 - j * 21));
        }
    }
    // Distant sailboat and gulls.
    int bx = w * (round ? 50 : 39) / 100 + (int)(phase / 5 % (w / 10));
    int by = sea + h / 9 + (int)(phase / 3 % 2);
    fill(s, bx - 5 * unit, by, 10 * unit, unit, k.shade);
    fill(s, bx - 4 * unit, by + unit, 7 * unit, unit, k.shade);
    fill(s, bx, by - 11 * unit, 1, 11 * unit, k.shade);
    for (int i = 0; i < 9 * unit; i++) {
        fill(s, bx - i / 2, by - 10 * unit + i, i / 2, 1, night ? k.haze : 0xffedcb);
        fill(s, bx + 1, by - 10 * unit + i, i / 3, 1, k.edge);
    }
    for (int i = 0; i < 3; i++) {
        int x = w * (46 - i * 2) / 100 + (int)(phase / 4 % 11) - 5;
        int y = sea * (i == 0 ? 42 : i == 1 ? 33 : 55) / 100;
        int up = (phase / 3 + i) % 3;
        for (int n = -3; n <= 3; n++)
            dot(s, x + n, y - abs(n) * up / 3 - (abs(n) == 2), k.shade);
    }
    // A sandbar links the foreground and the headland below 1.48 m.
    if (level < 475) {
        int depth = (475 - level) * h / 4000 + 1;
        for (int x = 0; x < tx; x++) {
            int y = h - 2 - (h - ty - 6) * x / tx + ridge(x, w / 7, 36) * h / 3900;
            int d = depth * (110 + ridge(x, w / 10, 61 + seed)) / 245;
            fill(s, x, y - d, 1, d * 2 + 1, k.foam);
            fill(s, x, y - d + 1, 1, d * 2, mix(k.edge, k.haze, 92));
            if (hash(x) % 4 == 1)
                fill(s, x, y + 1, 3, 1, k.rock);
        }
    }
    int base = w / 5;
    for (int x = tx - base; x < w; x++) {
        int a = x - tx + base;
        int noise = ridge(a, 5, 90 + seed) / 30 + ridge(a, 13, 31) / 23;
        int lip =
            ty + (x < tx ? (tx - x) * (tx - x) * h / (base * base * 6) : 0) + (noise - 8) * h / 300;
        int foot = ty + h / 9 + noise * h / 300;
        int grass = (x > tx - base / 2) ? h / 22 : 1;
        fill(s, x, lip, 1, foot - lip, k.shade);
        fill(s, x, lip, 1, grass, k.grass);
        fill(s, x, lip, 1, 1, k.edge);
        if (hash(a / 3) % 5 < 3)
            fill(s, x, lip + grass, 1, (foot - lip - grass) * 2 / 3, k.rock);
        if (hash(a) % 3 == 1)
            fill(s, x, foot, 3, 1, k.foam);
    }
    for (int i = 0; i < 9; i++) {
        int x = tx + ht * 2 / 3 + (hash(i + seed + 49) % (w / 4));
        pine(s, x, ty + 2, ht / 4 + hash(i + seed + 4) % smax(1, ht / 2), k);
    }
    house(s, tx + ht / 3, ty + 1, unit, k, lit);
    if (bay == 1)
        house(s, tx - ht / 3, ty + 2, unit, k, lit);
    if (bay == 2)
        pine(s, tx - ht / 3, ty + 2, ht / 2, k);
    if (night) {
        int glow = abs(24 - (int)(phase % 48));
        int lamp = ty - ht * 3 / 4 - smax(3, ht / 9) / 2;
        for (int dx = 0; dx < w - tx; dx++) {
            int opening = 1 + dx / 9, cy = lamp - dx / 11;
            for (int j = -opening; j <= opening; j++) {
                tint(s, tx + dx, cy + j, 0xffde94, (glow * 4 + 16) * (w - tx - dx) / (w - tx));
            }
        }
    }
    tower(s, tx, ty + 1, ht, k, lit, phase);
    // Foreground rocks, rim light and foam.
    for (int i = 0; i < 18; i++) {
        unsigned z = hash(i + 81 + seed);
        int x = i % 3 ? z % (w / 4) : w - z % (w / 7);
        int y = h - 1 - (int)(hash(i + 9) % (h / 9)), d = 1 + (z >> 13) % (w / 15);
        for (int j = -d; j <= d; j++) {
            int a = (d - abs(j)) * 2 / 5 + hash(j / 3 + i) % 3;
            fill(s, x + j, y - a, 1, a + 1, k.shade);
            if (j > 0)
                fill(s, x + j, y - a, 1, a / 2, k.rock);
            if (j > 0 && j < d / 2)
                dot(s, x + j, y - a, k.edge);
        }
        fill(s, x - d - 2, y + 1, d + 2, 1, k.foam);
    }
    // Protect the time readout when the mountains or midday haze are bright.
    if (!night)
        for (int y = h / 7; y < h * 2 / 3; y++) {
            int dy = abs(y - h * 42 / 100);
            if (dy > h / 4)
                continue;
            int fade = bound(106 - dy * 455 / h, 0, 80);
            int start = round ? w / 6 : 0, end = round ? w * 5 / 6 : w * 44 / 100;
            for (int x = start; x < end; x++) {
                int weight = round ? bound(258 - abs(x - w / 2) * 900 / w, 0, 100)
                                   : bound((end - x) * 850 / w, 0, 100);
                tint(s, x, y, 0x071636, fade * weight / 100);
            }
        }
}
