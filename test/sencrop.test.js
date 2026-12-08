import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  API_BASE,
  ID_BASE,
  RAW_SIZE,
  SencropAuthError,
  SencropClient,
  SencropConnectionError,
  SencropResponseError,
  parseAggregates,
  parseMe,
  parseRaw,
  parseStations,
  parseWhoami,
} from '../src/sencrop.js';
import {
  DEVICES_PAYLOAD,
  NETWORK_ID,
  NOW,
  RAINCROP_ID,
  WINDCROP_ID,
  dailyPayload,
  fakeFetch,
  fakeJwt,
  hourlyRainPayload,
  raincropRawPayload,
} from './helpers.js';

test('parseStations keeps the API order, names, measures and status', () => {
  const stations = parseStations(DEVICES_PAYLOAD);
  assert.deepEqual(
    stations.map((s) => s.id),
    [RAINCROP_ID, WINDCROP_ID, NETWORK_ID],
    'the entry without details is skipped',
  );
  const [raincrop, windcrop, network] = stations;
  assert.equal(raincrop.name, 'Raincrop orchard', 'the name is trimmed');
  assert.equal(raincrop.named, true);
  assert.equal(raincrop.model, 'Raincrop');
  assert.equal(raincrop.linkQuality, 'good');
  assert.equal(raincrop.timeZone, 'Europe/Paris');
  assert.ok(raincrop.lastStatusUpdate instanceof Date);
  assert.deepEqual(windcrop.measures, ['WIND_SPEED', 'WIND_GUST', 'WIND_DIRECTION']);
  assert.equal(network.name, 'Raincrop 1003', 'an unnamed station gets its model and id');
  assert.equal(network.named, false);
  assert.equal(network.timeZone, null);
});

test('parseStations refuses a payload that is not a station list', () => {
  assert.throws(() => parseStations({ error: 'x' }), SencropResponseError);
  assert.throws(() => parseStations(null), SencropResponseError);
});

test('parseMe reads the user id and the time zone', () => {
  assert.deepEqual(
    parseMe({ item: 12345, users: { 12345: { id: 12345, timeZone: 'Europe/Paris' } } }),
    { userId: 12345, timeZone: 'Europe/Paris' },
  );
  assert.deepEqual(parseMe({ item: 7 }), { userId: 7, timeZone: null });
  assert.throws(() => parseMe({}), SencropResponseError);
});

test('parseWhoami reads the JWT and its expiry', () => {
  const token = fakeJwt(1_800_000_000);
  assert.deepEqual(parseWhoami({ tokenized: token }), { token, expiresAt: 1_800_000_000_000 });
  assert.throws(() => parseWhoami({ tokenized: 'not-a-jwt' }), SencropResponseError);
  assert.throws(() => parseWhoami({}), SencropResponseError);
});

test('parseRaw drops the discarded values and sorts newest first', () => {
  const raw = parseRaw(raincropRawPayload());
  assert.ok(
    raw.every((m) => m.value !== 99),
    'the discarded value is dropped',
  );
  for (let i = 1; i < raw.length; i += 1) {
    assert.ok(raw[i - 1].date >= raw[i].date);
  }
  assert.throws(() => parseRaw({}), SencropResponseError);
});

test('parseAggregates reads the buckets, empty ones included', () => {
  const hourly = parseAggregates(hourlyRainPayload());
  assert.equal(hourly.length, 49);
  assert.deepEqual(hourly.at(-1).values, {}, 'an empty bucket has no value');
  const daily = parseAggregates(dailyPayload());
  assert.equal(daily.at(-1).values.TEMPERATURE_MAX, 12);
  assert.throws(() => parseAggregates({ measures: {} }), SencropResponseError);
});

// --- The client, against a fake Sencrop ------------------------------------

function fakeSencrop({ loginStatus = 200, apiStatus = () => 200, exp } = {}) {
  let whoamiCount = 0;
  const { fetch, requests } = fakeFetch({
    [`GET ${ID_BASE}/self-service/login/api`]: () => ({ body: { id: 'flow-1' } }),
    [`POST ${ID_BASE}/self-service/login`]: () =>
      loginStatus === 200
        ? { body: { session_token: 'session-secret' } }
        : { status: loginStatus, body: { error: { id: 'invalid' } } },
    [`GET ${ID_BASE}/sessions/whoami`]: () => {
      whoamiCount += 1;
      return { body: { tokenized: fakeJwt(exp ?? NOW.getTime() / 1000 + 86400) } };
    },
    [`GET ${API_BASE}/me`]: () => ({
      body: { item: 12345, users: { 12345: { timeZone: 'Europe/Paris' } } },
    }),
    [`GET ${API_BASE}/users/12345/devices`]: (request) => ({
      status: apiStatus(request),
      body: DEVICES_PAYLOAD,
    }),
    [`GET ${API_BASE}/users/12345/devices/${RAINCROP_ID}/data/raw`]: () => ({
      body: raincropRawPayload(),
    }),
    [`GET ${API_BASE}/users/12345/devices/${RAINCROP_ID}/data/daily`]: () => ({
      body: dailyPayload(),
    }),
  });
  return { fetch, requests, whoamiCount: () => whoamiCount };
}

const newClient = (fetch, now = () => NOW.getTime()) =>
  new SencropClient({ email: 'user@example.com', password: 'p4ssw0rd', fetch, now });

test('the client signs in like the app, then lists the stations', async () => {
  const sencrop = fakeSencrop();
  const client = newClient(sencrop.fetch);
  const stations = await client.getStations();
  assert.equal(stations.length, 3);
  assert.equal(client.userId, 12345);
  assert.equal(client.timeZone, 'Europe/Paris');

  const login = sencrop.requests.find((r) => r.method === 'POST');
  assert.equal(login.url.searchParams.get('flow'), 'flow-1');
  assert.deepEqual(login.body, {
    method: 'password',
    identifier: 'user@example.com',
    password: 'p4ssw0rd',
  });
  const whoami = sencrop.requests.find((r) => r.url.pathname === '/sessions/whoami');
  assert.equal(whoami.headers['X-Session-Token'], 'session-secret');
  const devices = sencrop.requests.at(-1);
  assert.match(devices.headers.Authorization, /^Bearer /);
});

test('the JWT is reused while valid, renewed from the session when it expires', async () => {
  let now = NOW.getTime();
  const sencrop = fakeSencrop({ exp: NOW.getTime() / 1000 + 3600 });
  const client = newClient(sencrop.fetch, () => now);
  await client.getStations();
  await client.getStations();
  assert.equal(sencrop.whoamiCount(), 1, 'one JWT for both calls');

  now += 58 * 60 * 1000; // 2 minutes before expiry: under the margin
  await client.getStations();
  assert.equal(sencrop.whoamiCount(), 2, 'renewed from the session');
  assert.equal(
    sencrop.requests.filter((r) => r.method === 'POST').length,
    1,
    'no new login needed',
  );
});

test('a refused JWT is renewed once, then the call succeeds', async () => {
  let refusals = 1;
  const sencrop = fakeSencrop({ apiStatus: () => (refusals-- > 0 ? 401 : 200) });
  const client = newClient(sencrop.fetch);
  assert.equal((await client.getStations()).length, 3);
  assert.equal(sencrop.whoamiCount(), 2);
});

test('refused credentials are an auth error that never carries them', async () => {
  const sencrop = fakeSencrop({ loginStatus: 400 });
  const client = newClient(sencrop.fetch);
  await assert.rejects(client.getStations(), (err) => {
    assert.ok(err instanceof SencropAuthError);
    assert.doesNotMatch(err.message, /p4ssw0rd|user@example\.com/);
    return true;
  });
});

test('a network failure or a server error is a connection error', async () => {
  const down = newClient(async () => {
    throw new TypeError('fetch failed');
  });
  await assert.rejects(down.getStations(), SencropConnectionError);
  const failing = newClient(async () => new Response('oops', { status: 503 }));
  await assert.rejects(failing.getStations(), SencropConnectionError);
});

test('getRaw asks only the measures the endpoint accepts', async () => {
  const sencrop = fakeSencrop();
  const client = newClient(sencrop.fetch);
  const raw = await client.getRaw(
    RAINCROP_ID,
    ['RAIN_FALL', 'TEMPERATURE', 'DEW_POINT'],
    NOW.getTime(),
  );
  assert.ok(raw.length > 0);
  const request = sencrop.requests.at(-1);
  assert.deepEqual(request.url.searchParams.getAll('measures'), ['RAIN_FALL', 'TEMPERATURE']);
  assert.equal(request.url.searchParams.get('size'), String(RAW_SIZE));
  assert.equal(request.url.searchParams.get('beforeDate'), NOW.toISOString());
  assert.deepEqual(await client.getRaw(WINDCROP_ID, ['DEW_POINT']), [], 'nothing to ask');
});

test('getAggregates passes the days, the time zone and the measures', async () => {
  const sencrop = fakeSencrop();
  const client = newClient(sencrop.fetch);
  const daily = await client.getAggregates('daily', RAINCROP_ID, ['RAIN_FALL', 'TEMPERATURE_MIN'], {
    days: 7,
    timeZone: 'Europe/Paris',
    now: NOW,
  });
  assert.equal(daily.length, 8);
  const { searchParams } = sencrop.requests.at(-1).url;
  assert.equal(searchParams.get('days'), '7');
  assert.equal(searchParams.get('timeZone'), 'Europe/Paris');
  assert.deepEqual(searchParams.getAll('measures'), ['RAIN_FALL', 'TEMPERATURE_MIN']);
});
