import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { SencropService, MESSAGES } from '../src/service.js';
import { SencropAuthError, parseRaw } from '../src/sencrop.js';
import { normalizeConfig } from '../src/config.js';
import { RAIN_STARTED, FROST_ALERT, STATION_OFFLINE } from '../src/triggers.js';
import { NOW, RAINCROP_ID, WINDCROP_ID, raincropRawPayload, stubClient } from './helpers.js';

const CREDENTIALS = { email: 'user@example.com', password: 'secret' };

function setup({ client = stubClient(), config = CREDENTIALS } = {}) {
  const gladys = createFakeGladys();
  const clock = { now: new Date(NOW) };
  const service = new SencropService(gladys, { createClient: () => client, now: () => clock.now });
  service.configure(normalizeConfig(config));
  const ids = (id) => gladys.externalIds('station', String(id));
  return { gladys, service, client, clock, ids };
}

test('discover publishes every station of the account', async () => {
  const { gladys, service } = setup();
  await service.discover();
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((device) => device.name),
    ['Raincrop orchard', 'Windcrop orchard', 'Raincrop 1003'],
  );
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('without credentials, nothing is published and the user is told why', async () => {
  const { gladys, service } = setup({ config: {} });
  await service.discover();
  assert.deepEqual(gladys.fake.discoveredDevices, []);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.deepEqual(gladys.fake.connectionStatus.message, MESSAGES.missingCredentials);
});

test('refused credentials are reported in the Configuration screen', async () => {
  const client = stubClient();
  client.getStations = async () => {
    throw new SencropAuthError('refused');
  };
  const { gladys, service } = setup({ client });
  await assert.rejects(service.discover(), SencropAuthError);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.deepEqual(gladys.fake.connectionStatus.message, MESSAGES.authFailed);
});

test('refreshStation publishes the states of a Raincrop', async () => {
  const { gladys, service, ids } = setup();
  const result = await service.refreshStation(ids(RAINCROP_ID).device);
  assert.equal(result.readings.online, true);
  assert.equal(gladys.fake.lastState(ids(RAINCROP_ID).feature('temperature')), 11.2);
  assert.equal(gladys.fake.lastState(ids(RAINCROP_ID).feature('rain-7d')), 10.7);
  assert.equal(gladys.fake.lastState(ids(RAINCROP_ID).feature('link-quality')), 3);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'the first read fires nothing');
});

test('refreshStation publishes the wind of a Windcrop, without asking aggregates', async () => {
  const { gladys, service, client, ids } = setup();
  await service.refreshStation(ids(WINDCROP_ID).device);
  assert.equal(gladys.fake.lastState(ids(WINDCROP_ID).feature('wind-gust')), 25);
  assert.deepEqual(client.calls, ['stations', `raw:${WINDCROP_ID}`]);
});

test('the station list and the aggregates are cached between polls', async () => {
  const { service, client, clock, ids } = setup();
  const station = ids(RAINCROP_ID).device;
  await service.refreshStation(station);
  clock.now = new Date(NOW.getTime() + 60_000);
  await service.refreshStation(station);
  assert.deepEqual(client.calls, [
    'stations',
    `raw:${RAINCROP_ID}`,
    `hourly:${RAINCROP_ID}`,
    `daily:${RAINCROP_ID}`,
    `raw:${RAINCROP_ID}`, // no new measure: aggregates and list reused
  ]);
  // A new measure arrives: the aggregates are read again.
  client.raw[RAINCROP_ID] = parseRaw(raincropRawPayload()).map((m) => ({
    ...m,
    date: new Date(m.date.getTime() + 15 * 60_000),
  }));
  clock.now = new Date(NOW.getTime() + 5 * 60_000);
  await service.refreshStation(station);
  assert.deepEqual(client.calls.slice(5), [
    'stations',
    `raw:${RAINCROP_ID}`,
    `hourly:${RAINCROP_ID}`,
    `daily:${RAINCROP_ID}`,
  ]);
});

test('a poll that sees rain starting fires rain_started with the station', async () => {
  const { gladys, service, client, ids } = setup();
  const device = ids(RAINCROP_ID).device;
  await service.refreshStation(device);
  client.raw[RAINCROP_ID] = parseRaw(raincropRawPayload({ rain: [0.4, 0, 0, 0, 0] }));
  await service.refreshStation(device);
  assert.equal(gladys.fake.sceneEvents.length, 1);
  const [{ key, data }] = gladys.fake.sceneEvents;
  assert.equal(key, RAIN_STARTED);
  assert.equal(data.device, device, 'the scene filter matches the device external id');
  assert.equal(data.station, 'Raincrop orchard');
  assert.equal(data.rain_last_hour, 0.4);
});

test('frost_alert uses the threshold of the configuration', async () => {
  const { gladys, service, client, ids } = setup({
    config: { ...CREDENTIALS, frost_threshold: 2 },
  });
  const device = ids(RAINCROP_ID).device;
  await service.refreshStation(device);
  client.raw[RAINCROP_ID] = parseRaw(raincropRawPayload({ temperature: 1.5 }));
  await service.refreshStation(device);
  assert.deepEqual(
    gladys.fake.sceneEvents.map((event) => [event.key, event.data.threshold]),
    [[FROST_ALERT, 2]],
  );
});

test('a station gone silent fires station_offline once', async () => {
  const { gladys, service, clock, ids } = setup();
  const device = ids(WINDCROP_ID).device;
  await service.refreshStation(device);
  clock.now = new Date(NOW.getTime() + 3 * 3_600_000);
  await service.refreshStation(device);
  clock.now = new Date(NOW.getTime() + 4 * 3_600_000);
  await service.refreshStation(device);
  assert.deepEqual(
    gladys.fake.sceneEvents.map((event) => event.key),
    [STATION_OFFLINE],
  );
});

test('a refresh without events leaves the transition to the next poll', async () => {
  const { gladys, service, client, ids } = setup();
  const device = ids(RAINCROP_ID).device;
  await service.refreshStation(device);
  client.raw[RAINCROP_ID] = parseRaw(raincropRawPayload({ rain: [1] }));
  await service.refreshStation(device, { fireEvents: false });
  assert.equal(gladys.fake.sceneEvents.length, 0, 'an action never fires an event');
  await service.refreshStation(device);
  assert.deepEqual(
    gladys.fake.sceneEvents.map((event) => event.key),
    [RAIN_STARTED],
  );
});

test('a station the account lost resolves null', async () => {
  const { service, ids } = setup();
  assert.equal(await service.refreshStation(ids(42).device), null);
  assert.equal(await service.refreshStation('ext:another-integration:station:1005'), null);
});

test('new credentials start a new session and forget the caches', async () => {
  let created = 0;
  const gladys = createFakeGladys();
  const service = new SencropService(gladys, {
    createClient: () => {
      created += 1;
      return stubClient();
    },
    now: () => NOW,
  });
  service.configure(normalizeConfig(CREDENTIALS));
  await service.discover();
  service.configure(normalizeConfig({ ...CREDENTIALS, poll_frequency: 600 }));
  assert.equal(created, 1, 'another refresh interval keeps the session');
  assert.notEqual(service.stations, null);
  service.configure(normalizeConfig({ ...CREDENTIALS, password: 'new' }));
  assert.equal(created, 2);
  assert.equal(service.stations, null);
});

test('the connection status is only sent when it changes', async () => {
  const { gladys, service, ids } = setup();
  await service.refreshStation(ids(RAINCROP_ID).device);
  await service.refreshStation(ids(WINDCROP_ID).device);
  assert.equal(gladys.fake.connectionStatuses.length, 1);
  service.forgetConnectionStatus();
  await service.discover();
  assert.equal(gladys.fake.connectionStatuses.length, 2, 'sent again after a reconnection');
});
