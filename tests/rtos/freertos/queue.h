// SPDX-License-Identifier: MIT
// A private two-entry FIFO for exercising the non-blocking wrapper in WASM.
// Calls that request a wait are deliberately rejected.
#pragma once
#include <string.h>
typedef struct {
    shore_sample_t items[2];
    unsigned head, count, capacity;
} test_fifo_t;
typedef test_fifo_t *QueueHandle_t;
static test_fifo_t storage;

static inline QueueHandle_t xQueueCreate(unsigned capacity, size_t size)
{
    if (storage.capacity || !capacity || capacity > 2 || size != sizeof(shore_sample_t))
        return NULL;
    storage = (test_fifo_t){.capacity = capacity};
    return &storage;
}
static inline int xQueueSend(QueueHandle_t q, const void *item, unsigned wait)
{
    if (wait || q->count == q->capacity)
        return 0;
    memcpy(&q->items[(q->head + q->count) % q->capacity], item, sizeof(shore_sample_t));
    ++q->count;
    return pdPASS;
}
static inline int xQueueReceive(QueueHandle_t q, void *item, unsigned wait)
{
    if (wait || !q->count)
        return 0;
    memcpy(item, &q->items[q->head], sizeof(shore_sample_t));
    q->head = (q->head + 1) % q->capacity;
    --q->count;
    return pdPASS;
}
static inline void vQueueDelete(QueueHandle_t q)
{
    q->capacity = 0;
}
