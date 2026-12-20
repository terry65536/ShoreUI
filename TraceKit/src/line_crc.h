// SPDX-License-Identifier: MIT
#pragma once
#include <stdint.h>
/* Include the canonical LF, even if the serial console translates it to CRLF. */
static inline uint32_t shore_line_crc(uint32_t crc, const char *line)
{
    for (;;) {
        crc ^= *line ? (uint8_t)*line : '\n';
        for (int bit = 0; bit < 8; bit++)
            crc = (crc >> 1) ^ ((crc & 1) ? UINT32_C(0xedb88320) : 0);
        if (!*line++)
            return crc;
    }
}
