import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_POLL_FREQUENCIES } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  STATION_FEATURES,
  buildStationDevice,
  createPoller,
  featuresOf,
} from '../src/devices/index.js';
import { buildStationStates } from '../src/devices/station.js';
import { normalizeConfig } from '../src/config.js';
import { NETWORK_ID, RAINCROP_ID, STATIONS, WINDCROP_ID, stationById } from './helpers.js';

const gladys = createFakeGladys();
const devices = STATIONS.map((station) => buildStationDevice(gladys, station));
const featureKeys = (station) => featuresOf(station).map((feature) => feature.key);

test('Gladys accepts the discovery payload', async () => {
  // The SDK fake checks the payload like the host API does: external_id
  // prefix, known category/type/unit, poll_frequency, and the columns every
  // feature needs. A refusal is a 400 for the WHOLE list.
  const fresh = createFakeGladys();
  await fresh.publishDiscoveredDevices(devices);
  assert.equal(fresh.fake.discoveredDevices.length, STATIONS.length);
});

test('every feature carries the columns Gladys needs to create it', () => {
  // Gladys stores these columns NOT NULL, without a default: a missing one
  // fails when the user clicks "Add" (HTTP 422 on some cores).
  for (const device of devices) {
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name ?? feature.external_id}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min must be a finite number`);
      assert.ok(Number.isFinite(feature.max), `${where}: max must be a finite number`);
      assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
      assert.equal(feature.read_only, true, `${where}: a sensor is read-only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
    }
  }
});

test('a station is polled once a minute by Gladys', () => {
  for (const device of devices) {
    assert.equal(device.poll_frequency, DEVICE_POLL_FREQUENCIES.EVERY_MINUTES);
    assert.equal(device.should_poll, true, 'the older cores poll only with should_poll');
  }
});

test('the external ids are built from the Sencrop station id', () => {
  const raincrop = devices.find((d) => d.name === 'Raincrop orchard');
  assert.equal(raincrop.external_id, gladys.externalIds('station', String(RAINCROP_ID)).device);
  assert.equal(
    raincrop.features[0].external_id,
    gladys.externalIds('station', String(RAINCROP_ID)).feature('temperature'),
  );
  const ids = devices.flatMap((d) => [d.external_id, ...d.features.map((f) => f.external_id)]);
  assert.equal(new Set(ids).size, ids.length, 'no two devices or features share an id');
});

test('the features follow what the station measures', () => {
  assert.deepEqual(featureKeys(stationById(RAINCROP_ID)), [
    'temperature',
    'humidity',
    'wet-temperature',
    'dew-point',
    'temperature-min-today',
    'temperature-max-today',
    'rain',
    'rain-today',
    'rain-24h',
    'rain-7d',
    'link-quality',
  ]);
  assert.deepEqual(featureKeys(stationById(WINDCROP_ID)), [
    'wind-speed',
    'wind-gust',
    'wind-direction',
    'link-quality',
  ]);
  assert.ok(!featureKeys(stationById(NETWORK_ID)).includes('wet-temperature'));
});

test('the feature keys are unique and never change', () => {
  // They are part of the external ids: renaming one orphans its history.
  const keys = STATION_FEATURES.map((feature) => feature.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(keys, [
    'temperature',
    'humidity',
    'wet-temperature',
    'dew-point',
    'temperature-min-today',
    'temperature-max-today',
    'rain',
    'rain-today',
    'rain-24h',
    'rain-7d',
    'wind-speed',
    'wind-gust',
    'wind-direction',
    'link-quality',
  ]);
});

test('buildStationStates only publishes the features the station has', () => {
  const states = buildStationStates(gladys, stationById(WINDCROP_ID), {
    'wind-speed': 12,
    temperature: 20, // not a Windcrop feature
  });
  assert.deepEqual(states, [
    {
      device_feature_external_id: gladys
        .externalIds('station', String(WINDCROP_ID))
        .feature('wind-speed'),
      state: 12,
    },
  ]);
});

test('the poller reads a station at the refresh interval of the config', async () => {
  const reads = [];
  const pollDevice = createPoller(async (device) => reads.push(device.external_id));
  const device = { external_id: devices[0].external_id };
  const everyFiveMinutes = normalizeConfig({ poll_frequency: 300 });
  let now = 1_000_000;

  assert.equal(await pollDevice(device, everyFiveMinutes, now), true, 'the first poll reads');
  for (let minute = 1; minute < 5; minute += 1) {
    now += DEVICE_POLL_FREQUENCIES.EVERY_MINUTES;
    assert.equal(await pollDevice(device, everyFiveMinutes, now), false, `skipped at ${minute}`);
  }
  // Gladys' tick may land a little early: the read is still due.
  now += DEVICE_POLL_FREQUENCIES.EVERY_MINUTES - 50;
  assert.equal(await pollDevice(device, everyFiveMinutes, now), true, 'read again at 5 min');
  assert.equal(reads.length, 2);
});

test('the poller retries a failed read at the next poll', async () => {
  let fail = true;
  const pollDevice = createPoller(async () => {
    if (fail) throw new Error('network down');
  });
  const device = { external_id: devices[0].external_id };
  const config = normalizeConfig();
  await assert.rejects(pollDevice(device, config, 0), /network down/);
  fail = false;
  assert.equal(await pollDevice(device, config, 60_000), true, 'not delayed by the failure');
});
