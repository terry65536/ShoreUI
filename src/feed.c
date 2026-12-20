// SPDX-License-Identifier: MIT
#include "internal.h"
#include "shore_feed.h"

void shore_feed_init(shore_feed_t *feed, shore_desk_t *desk)
{
    if (feed)
        *feed = (shore_feed_t){.desk = desk};
}
uint32_t shore_feed_last(const shore_feed_t *feed, shore_quantity_t k)
{
    return feed && (unsigned)k <= SHORE_VOLTAGE ? feed->last[k] : 0;
}
shore_feed_result_t shore_feed_apply(shore_feed_t *feed, shore_sample_t packet)
{
    shore_quantity_t k = packet.quantity;
    if (!feed || !feed->desk || !packet.slot || (unsigned)k > SHORE_VOLTAGE)
        return SHORE_FEED_INVALID;
    shore_meter_t *m = shore_desk_sensor(feed->desk, k);
    if (!m)
        return SHORE_FEED_INVALID;
    shore_feed_result_t result = shore_meter_ingest(m, feed->last[k], packet.slot, packet.value);
    if (result == SHORE_FEED_APPENDED)
        feed->last[k] = packet.slot;
    if (result == SHORE_FEED_APPENDED || result == SHORE_FEED_FILLED)
        shore_desk_refresh_sensor(feed->desk, k);
    return result;
}
