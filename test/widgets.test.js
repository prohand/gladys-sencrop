import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { STATION_WIDGET, WIDGETS, formatDate, refreshWidgets } from '../src/widgets.js';
import { SencropService } from '../src/service.js';
import { buildStationDevice } from '../src/devices/station.js';
import { normalizeConfig } from '../src/config.js';
import { NOW, RAINCROP_ID, STATIONS, WINDCROP_ID, stubClient } from './helpers.js';

function setup({ config = { email: 'user@example.com', password: 'secret' } } = {}) {
  const gladys = createFakeGladys();
  const client = stubClient();
  const service = new SencropService(gladys, { createClient: () => client, now: () => NOW });
  service.configure(normalizeConfig(config));
  const widget = WIDGETS[STATION_WIDGET];
  gladys.onWidgetGet(STATION_WIDGET, (request) => widget.get(service, request));
  gladys.onWidgetAction(STATION_WIDGET, (actionKey, params, { settings }) =>
    widget.action(service, { actionKey, params, settings }),
  );
  const ids = (id) => gladys.externalIds('station', String(id));
  const getContent = async (device, language = 'en') => {
    const ack = await gladys.fake.widgetGet(STATION_WIDGET, {
      settings: { device },
      language,
      units: 'metric',
    });
    assert.equal(ack.success, true);
    return ack.data.content;
  };
  return { gladys, service, client, ids, getContent };
}

test('the content of every station is rendered exactly as sent', async () => {
  const { ids, getContent } = setup();
  for (const station of STATIONS) {
    // [] = nothing the core would drop, truncate or trim to the budget.
    assert.deepEqual(validateWidgetContent(await getContent(ids(station.id).device)), []);
  }
});

test('the live tiles and the chart reference features the station publishes', async () => {
  const { gladys, ids, getContent } = setup();
  for (const station of STATIONS) {
    const published = new Set(
      buildStationDevice(gladys, station).features.map((feature) => feature.external_id),
    );
    const content = await getContent(ids(station.id).device);
    const bound = content.components.flatMap((c) => [
      ...(c.device_feature ? [c.device_feature] : []),
      ...(c.device_features ?? []),
    ]);
    assert.ok(bound.length > 0);
    for (const feature of bound) {
      assert.ok(published.has(feature), `${station.name}: unknown feature ${feature}`);
    }
  }
});

test('a Raincrop shows rain tiles, a Windcrop wind tiles', async () => {
  const { ids, getContent } = setup();
  const tilesOf = async (id) =>
    (await getContent(ids(id).device)).components
      .filter((c) => c.type === 'value')
      .map((c) => c.device_feature.split(':').at(-1));
  assert.deepEqual(await tilesOf(RAINCROP_ID), [
    'temperature',
    'humidity',
    'rain-today',
    'rain-24h',
    'rain-7d',
  ]);
  assert.deepEqual(await tilesOf(WINDCROP_ID), ['wind-speed', 'wind-gust', 'wind-direction']);
});

test('the status block tells whether the station reports', async () => {
  const { ids, getContent } = setup();
  const status = (await getContent(ids(WINDCROP_ID).device)).components.find(
    (c) => c.type === 'status',
  );
  assert.equal(status.items[0].color, 'success');
  assert.equal(status.items[2].color, 'warning', 'a weak radio link is a warning');
});

test('the refresh button reads the station again and answers a short toast', async () => {
  const { gladys, client, ids, getContent } = setup();
  const button = (await getContent(ids(RAINCROP_ID).device)).components.find(
    (c) => c.type === 'button',
  );
  const before = client.calls.length;
  const ack = await gladys.fake.widgetAction(
    STATION_WIDGET,
    button.action.key,
    button.action.params,
    { settings: { device: ids(RAINCROP_ID).device } },
  );
  assert.equal(ack.success, true);
  assert.ok(ack.data.message.en.length <= 200);
  assert.ok(client.calls.length > before, 'Sencrop was read again');
  assert.deepEqual(gladys.fake.sceneEvents, [], 'a tap never fires an event');
});

test('an unknown widget action fails, so the user sees the error', async () => {
  const { gladys } = setup();
  const ack = await gladys.fake.widgetAction(STATION_WIDGET, 'unknown', {}, { settings: {} });
  assert.equal(ack.success, false);
  assert.match(ack.error, /Unknown widget action/);
});

test('an unknown station or missing credentials show an explanation', async () => {
  const { ids, getContent } = setup();
  for (const content of [
    await getContent(ids(42).device),
    await setup({ config: {} }).getContent(ids(RAINCROP_ID).device),
  ]) {
    assert.deepEqual(validateWidgetContent(content), []);
    assert.equal(content.components[0].type, 'text');
  }
});

test('formatDate follows the language and the time zone', () => {
  assert.match(formatDate(NOW, 'fr', 'Europe/Paris'), /16:00/);
  assert.match(formatDate(NOW, 'not a language!', 'Europe/Paris'), /2026-10-17 14:00/);
});

test('refreshWidgets nudges every widget', () => {
  const fresh = createFakeGladys();
  refreshWidgets(fresh);
  assert.deepEqual(fresh.fake.widgetRefreshes, Object.keys(WIDGETS));
});
