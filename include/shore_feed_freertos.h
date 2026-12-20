// SPDX-License-Identifier: MIT
#pragma once
#include "shore_feed.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"

#ifdef __cplusplus
extern "C" {
#endif

/* Optional, task context only. Zero-initialize before creating. Producers
 * share the queue handle, never the desktop or the LVGL-owned feed. */
typedef struct {
    QueueHandle_t handle;
} shore_feed_queue_t;

static inline bool shore_feed_queue_create(shore_feed_queue_t *q, unsigned capacity)
{
    if (!q || q->handle || !capacity || capacity > 65535)
        return false;
    q->handle = xQueueCreate(capacity, sizeof(shore_sample_t));
    return q->handle != NULL;
}

/* No blocking, no LVGL calls. A full queue returns false. Preserve slot
 * numbering on loss so the next accepted packet reveals the missing slots. */
static inline bool shore_feed_post(shore_feed_queue_t *q, shore_sample_t sample)
{
    return q && q->handle && xQueueSend(q->handle, &sample, 0) == pdPASS;
}

/* LVGL consumer only. A packet is consumed even if its value is rejected.
 * Optional results must have space for budget entries. */
static inline unsigned shore_feed_drain(shore_feed_queue_t *q, shore_feed_t *feed, unsigned budget,
                                        shore_feed_result_t *results)
{
    if (!q || !q->handle || !feed || !feed->desk)
        return 0;
    unsigned n = 0;
    shore_sample_t packet;
    while (n < budget && xQueueReceive(q->handle, &packet, 0) == pdPASS) {
        shore_feed_result_t r = shore_feed_apply(feed, packet);
        if (results)
            results[n] = r;
        ++n;
    }
    return n;
}

/* Call only after all producers and the consumer have stopped. */
static inline void shore_feed_queue_destroy(shore_feed_queue_t *q)
{
    if (q && q->handle) {
        vQueueDelete(q->handle);
        q->handle = NULL;
    }
}
#ifdef __cplusplus
}
#endif
