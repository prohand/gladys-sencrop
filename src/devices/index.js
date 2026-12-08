// -----------------------------------------------------------------------------
// Device registry.
//
// The integration has a single device type, the Sencrop station
// (./station.js): one Gladys device per station of the account. This module
// holds the poll dispatcher shared by every station.
// -----------------------------------------------------------------------------

import { DEVICE_POLL_FREQUENCIES } from '@gladysassistant/integration-sdk';

export { DEVICE_TYPE, STATION_FEATURES, buildStationDevice, featuresOf } from './station.js';

// Gladys' poll ticks drift by a few milliseconds: a read due within the next
// half-minute runs now, so a 300 s interval does not slip to 360 s.
const POLL_TOLERANCE_MS = DEVICE_POLL_FREQUENCIES.EVERY_MINUTES / 2;

/**
 * Create the `onPoll` dispatcher: read a station at the refresh interval the
 * user chose (`poll_frequency` config, in seconds).
 *
 * Gladys polls a device at a fixed pace, read once when the device is
 * created and at most once a minute (DEVICE_POLL_FREQUENCIES). The stations
 * declare that minute, and the slower interval of the config is applied here
 * by skipping the polls in between: the user can change it at any time,
 * without re-creating the devices.
 *
 * `read(device)` does the work. Resolves `true` when the device was read,
 * `false` when the poll was skipped. A read that throws is retried at the
 * next poll.
 */
export function createPoller(read) {
  const lastReads = new Map();
  return async function pollDevice(device, config, now = Date.now()) {
    const lastRead = lastReads.get(device.external_id);
    if (
      lastRead !== undefined &&
      now - lastRead < config.poll_frequency * 1000 - POLL_TOLERANCE_MS
    ) {
      return false;
    }
    await read(device);
    lastReads.set(device.external_id, now);
    return true;
  };
}
