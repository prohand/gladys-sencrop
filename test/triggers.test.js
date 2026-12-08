import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FROST_ALERT,
  RAIN_STARTED,
  RAIN_STOPPED,
  STATION_OFFLINE,
  detectEvents,
} from '../src/triggers.js';

const options = { frostThreshold: 0 };
const readings = ({ online = true, rain = 0, temperature = 5, lastMeasurement } = {}) => ({
  online,
  rainLastHour: rain,
  lastMeasurement: lastMeasurement ?? new Date('2026-10-17T12:00:00Z'),
  values: { temperature, 'rain-today': 3, 'rain-24h': 4 },
});

// Run a sequence of readings, collecting the event keys.
function run(sequence) {
  let state;
  const keys = [];
  for (const entry of sequence) {
    const result = detectEvents(state, readings(entry), options);
    state = result.state;
    keys.push(...result.events.map((event) => event.key));
  }
  return keys;
}

test('the first readings only set the state: a restart replays nothing', () => {
  assert.deepEqual(run([{ rain: 2, temperature: -3, online: false }]), []);
});

test('rain_started then rain_stopped, once per transition', () => {
  assert.deepEqual(run([{ rain: 0 }, { rain: 0.2 }, { rain: 1 }, { rain: 0 }, { rain: 0 }]), [
    RAIN_STARTED,
    RAIN_STOPPED,
  ]);
});

test('rain_started carries the rain values', () => {
  const { state } = detectEvents(undefined, readings({ rain: 0 }), options);
  const { events } = detectEvents(state, readings({ rain: 0.4 }), options);
  assert.deepEqual(events, [{ key: RAIN_STARTED, data: { rain_last_hour: 0.4, rain_today: 3 } }]);
});

test('frost_alert fires at the threshold and re-arms 1 °C above', () => {
  assert.deepEqual(
    run([
      { temperature: 2 },
      { temperature: 0 }, // alert
      { temperature: 0.5 }, // still frost (hysteresis)
      { temperature: -1 },
      { temperature: 0.8 },
      { temperature: 1.2 }, // re-armed
      { temperature: -0.5 }, // alert again
    ]),
    [FROST_ALERT, FROST_ALERT],
  );
});

test('station_offline fires once, and an offline station changes no rain or frost state', () => {
  assert.deepEqual(
    run([
      { rain: 0, temperature: 5 },
      { online: false, rain: null, temperature: -5 },
      { online: false, rain: null, temperature: -5 },
      { rain: 0, temperature: 5 },
      { online: false, rain: null },
    ]),
    [STATION_OFFLINE, STATION_OFFLINE],
  );
});

test('station_offline carries the date of the last measure', () => {
  const { state } = detectEvents(undefined, readings(), options);
  const { events } = detectEvents(state, readings({ online: false }), options);
  assert.deepEqual(events, [
    { key: STATION_OFFLINE, data: { last_measurement: '2026-10-17T12:00:00.000Z' } },
  ]);
});
