import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { SencropService } from '../src/service.js';
import { normalizeConfig } from '../src/config.js';
import { SCENE_TRIGGER_KEYS } from '../src/triggers.js';
import { parseRaw } from '../src/sencrop.js';
import { NOW, RAINCROP_ID, WINDCROP_ID, raincropRawPayload, stubClient } from './helpers.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const declarationOf = (list, key) => manifest[list].find((entry) => entry.key === key);
const keysOf = (list) => (list ?? []).map((entry) => entry.key);

function setup() {
  const gladys = createFakeGladys();
  const client = stubClient();
  const service = new SencropService(gladys, { createClient: () => client, now: () => NOW });
  service.configure(normalizeConfig({ email: 'user@example.com', password: 'secret' }));
  // Register the handlers like index.js, to run them through the fake core.
  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(key, (fields) => handler(service, { fields }));
  }
  const ids = (id) => gladys.externalIds('station', String(id));
  return { gladys, service, client, ids };
}

test('refresh_station resolves the declared outputs of a Raincrop', async () => {
  const { gladys, ids } = setup();
  const ack = await gladys.fake.sceneAction('refresh_station', {
    device: ids(RAINCROP_ID).device,
  });
  assert.equal(ack.success, true);
  assert.deepEqual(ack.data.outputs, {
    online: true,
    last_measurement: new Date(NOW - 5 * 60_000).toISOString(),
    temperature: 11.2,
    humidity: 72.6,
    rain_today: 1.7,
    rain_24h: 1.7,
    rain_7d: 10.7,
    wind_speed: null,
    wind_gust: null,
  });
  assert.equal(gladys.fake.lastState(ids(RAINCROP_ID).feature('rain-today')), 1.7);
});

test('refresh_station only resolves outputs the manifest declares', async () => {
  const { gladys, ids } = setup();
  const {
    data: { outputs: data },
  } = await gladys.fake.sceneAction('refresh_station', {
    device: ids(WINDCROP_ID).device,
  });
  const declared = keysOf(declarationOf('scene_actions', 'refresh_station').outputs);
  assert.deepEqual(Object.keys(data).sort(), [...declared].sort());
  for (const value of Object.values(data)) {
    assert.ok(value === null || typeof value !== 'object', 'outputs are scalars');
  }
});

test('refresh_station never fires a scene event (no loop through a scene)', async () => {
  const { gladys, service, client, ids } = setup();
  const device = ids(RAINCROP_ID).device;
  await service.refreshStation(device); // a poll: tracking starts dry
  client.raw[RAINCROP_ID] = parseRaw(raincropRawPayload({ rain: [2] }));
  await gladys.fake.sceneAction('refresh_station', { device });
  assert.deepEqual(gladys.fake.sceneEvents, []);
});

test('refresh_station fails on a station the account no longer sees', async () => {
  const { gladys, ids } = setup();
  const ack = await gladys.fake.sceneAction('refresh_station', { device: ids(42).device });
  assert.equal(ack.success, false);
  assert.match(ack.error, /no longer visible/);
});

test('scene event data only carries keys the triggers declare', async () => {
  // The core keeps the `fields` keys (filters) and the `variables` keys;
  // anything else would be silently dropped.
  const { gladys, service, client, ids } = setup();
  const device = ids(RAINCROP_ID).device;
  await service.refreshStation(device);
  client.raw[RAINCROP_ID] = parseRaw(raincropRawPayload({ rain: [0.4], temperature: -1 }));
  await service.refreshStation(device);
  assert.deepEqual(gladys.fake.sceneEvents.map((e) => e.key).sort(), [
    'frost_alert',
    'rain_started',
  ]);
  for (const { key, data } of gladys.fake.sceneEvents) {
    assert.ok(SCENE_TRIGGER_KEYS.includes(key));
    const trigger = declarationOf('scene_triggers', key);
    const declared = [...keysOf(trigger.fields), ...keysOf(trigger.variables)];
    for (const [dataKey, value] of Object.entries(data)) {
      assert.ok(declared.includes(dataKey), `${key}: data.${dataKey} is not declared`);
      assert.ok(value === null || typeof value !== 'object', `${key}: data.${dataKey}`);
    }
    for (const variable of keysOf(trigger.variables)) {
      assert.ok(variable in data, `${key}: variable ${variable} is never sent`);
    }
  }
});
