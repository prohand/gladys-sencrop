import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeReadings, daysBefore, dewPoint, localDate } from '../src/measures.js';
import { parseAggregates, parseRaw } from '../src/sencrop.js';
import {
  NOW,
  RAINCROP_ID,
  WINDCROP_ID,
  WINDCROP_RAW_PAYLOAD,
  dailyPayload,
  hourlyRainPayload,
  raincropRawPayload,
  stationById,
} from './helpers.js';

const raincropData = (rawOptions) => ({
  raw: parseRaw(raincropRawPayload(rawOptions)),
  hourly: parseAggregates(hourlyRainPayload()),
  daily: parseAggregates(dailyPayload()),
});

test('dewPoint follows the Magnus formula', () => {
  assert.equal(dewPoint(20, 50), 9.3);
  assert.equal(dewPoint(11.15, 72.55), 6.4);
  assert.equal(dewPoint(10, 0), null);
});

test('localDate and daysBefore work on calendar dates', () => {
  const lateEvening = new Date('2026-10-17T23:30:00Z');
  assert.equal(localDate(lateEvening, 'UTC'), '2026-10-17');
  assert.equal(localDate(lateEvening, 'Europe/Paris'), '2026-10-18');
  assert.equal(daysBefore('2026-03-02', 6), '2026-02-24');
});

test('a Raincrop gets its latest values and the computed ones', () => {
  const readings = computeReadings(stationById(RAINCROP_ID), raincropData(), NOW, 'Europe/Paris');
  assert.equal(readings.online, true);
  assert.deepEqual(readings.lastMeasurement, new Date(NOW - 5 * 60_000));
  const { values } = readings;
  assert.equal(values.temperature, 11.2, 'the newest valid temperature, rounded');
  assert.equal(values.humidity, 72.6);
  assert.equal(values['wet-temperature'], 8.7);
  assert.equal(values['dew-point'], 6.4);
  assert.equal(values.rain, 0);
  assert.equal(values['link-quality'], 3);
  // Today's bucket: min 10.5, max 12, and the current 11.15 in between.
  assert.equal(values['temperature-min-today'], 10.5);
  assert.equal(values['temperature-max-today'], 12);
  assert.equal(values['rain-today'], 1.7);
  // Hours 0, 3 and 23 ago are within the 24 h, 24 hours ago is not.
  assert.equal(values['rain-24h'], 1.7);
  // 2026-10-11 to 2026-10-17: 2.54 + 0 + 0.508 + 0 + 1 + 5 + 1.7.
  assert.equal(values['rain-7d'], 10.7);
  assert.equal(values['wind-speed'], undefined, 'a Raincrop has no wind');
  assert.equal(readings.rainLastHour, 0);
});

test('the current temperature extends today’s min and max', () => {
  const cold = computeReadings(
    stationById(RAINCROP_ID),
    raincropData({ temperature: -2 }),
    NOW,
    'Europe/Paris',
  );
  assert.equal(cold.values['temperature-min-today'], -2);
  assert.equal(cold.values['temperature-max-today'], 12);
});

test('the rain of the last hour sums the raw rain values of that hour', () => {
  // Values 5, 20, 35, 50 and 65 minutes old: the last one is out.
  const readings = computeReadings(
    stationById(RAINCROP_ID),
    raincropData({ rain: [0.2, 0.4, 0, 0.2, 3] }),
    NOW,
    'Europe/Paris',
  );
  assert.equal(readings.rainLastHour, 0.8);
  assert.equal(readings.values.rain, 0.2);
});

test('a Windcrop gets the wind, from legacy measure names too', () => {
  const readings = computeReadings(
    stationById(WINDCROP_ID),
    { raw: parseRaw(WINDCROP_RAW_PAYLOAD), hourly: [], daily: [] },
    NOW,
    'Europe/Paris',
  );
  assert.deepEqual(readings.values, {
    'link-quality': 1,
    'wind-speed': 12.3,
    'wind-gust': 25,
    'wind-direction': 225,
  });
  assert.equal(readings.rainLastHour, null, 'no rain gauge');
});

test('a station silent for 2 hours is offline and publishes no measure', () => {
  const later = new Date(NOW.getTime() + 2 * 3_600_000);
  const readings = computeReadings(stationById(RAINCROP_ID), raincropData(), later, 'Europe/Paris');
  assert.equal(readings.online, false);
  assert.deepEqual(readings.values, { 'link-quality': 3 });
  const empty = computeReadings(
    stationById(RAINCROP_ID),
    { raw: [], hourly: [], daily: [] },
    NOW,
    'Europe/Paris',
  );
  assert.equal(empty.online, false);
  assert.equal(empty.lastMeasurement, null);
});
