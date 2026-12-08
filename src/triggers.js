// -----------------------------------------------------------------------------
// Scene triggers: what HAPPENS on a station.
//
// The values themselves (temperature, rain...) are device features, and the
// Gladys scene editor already triggers on them. The events below are the
// transitions that are awkward to express on a raw value: rain starts after a
// dry spell, rain stops, frost arrives (with hysteresis, so a temperature
// hovering around the threshold does not fire every poll), a station goes
// silent. One event per transition, never one per poll.
//
// Every key is declared in the manifest `scene_triggers` (a 404 otherwise)
// and is forever: scenes store it.
// -----------------------------------------------------------------------------

export const RAIN_STARTED = 'rain_started';
export const RAIN_STOPPED = 'rain_stopped';
export const FROST_ALERT = 'frost_alert';
export const STATION_OFFLINE = 'station_offline';

export const SCENE_TRIGGER_KEYS = [RAIN_STARTED, RAIN_STOPPED, FROST_ALERT, STATION_OFFLINE];

// The frost alert re-arms once the temperature is back 1 °C above the
// threshold.
export const FROST_HYSTERESIS = 1;

/**
 * Compare the new readings of a station with its previous tracking state.
 *
 * The first readings of a station (after a start or a restart) only set the
 * state: no event, so restarting the integration never replays alerts.
 *
 * @param {{ raining: boolean|null, frost: boolean|null, online: boolean }|undefined} previous
 * @param {{ online: boolean, rainLastHour: number|null, lastMeasurement: Date|null,
 *   values: Record<string, number> }} readings from computeReadings
 * @param {{ frostThreshold: number }} options
 * @returns {{ state: object, events: { key: string, data: object }[] }}
 */
export function detectEvents(previous, readings, { frostThreshold }) {
  const { online, rainLastHour, values } = readings;
  const state = {
    online,
    // An offline station tells nothing new about rain or frost.
    raining: previous?.raining ?? null,
    frost: previous?.frost ?? null,
  };
  if (online) {
    if (rainLastHour !== null) {
      state.raining = rainLastHour > 0;
    }
    const temperature = values.temperature;
    if (temperature !== undefined) {
      state.frost = previous?.frost
        ? temperature < frostThreshold + FROST_HYSTERESIS
        : temperature <= frostThreshold;
    }
  }

  const events = [];
  if (previous === undefined) {
    return { state, events };
  }
  if (previous.online && !online) {
    events.push({
      key: STATION_OFFLINE,
      data: { last_measurement: readings.lastMeasurement?.toISOString() ?? null },
    });
  }
  if (previous.raining === false && state.raining === true) {
    events.push({
      key: RAIN_STARTED,
      data: { rain_last_hour: rainLastHour, rain_today: values['rain-today'] ?? null },
    });
  }
  if (previous.raining === true && state.raining === false) {
    events.push({
      key: RAIN_STOPPED,
      data: { rain_today: values['rain-today'] ?? null, rain_24h: values['rain-24h'] ?? null },
    });
  }
  if (previous.frost === false && state.frost === true) {
    events.push({
      key: FROST_ALERT,
      data: { temperature: values.temperature, threshold: frostThreshold },
    });
  }
  return { state, events };
}
