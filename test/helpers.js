// Shared fixtures of the tests: Sencrop API payloads shaped like the real
// ones (anonymized, ids and values made up), a fake `fetch` and a stub
// client. No test touches the network.

import { parseAggregates, parseRaw, parseStations } from '../src/sencrop.js';

// 16:00 in Paris: "today" is 2026-10-17 both in UTC and locally.
export const NOW = new Date('2026-10-17T14:00:00.000Z');
export const RAINCROP_ID = 1005;
export const WINDCROP_ID = 1004;
export const NETWORK_ID = 1003;

const minutesAgo = (minutes, now = NOW) => new Date(now - minutes * 60_000).toISOString();

export const DEVICES_PAYLOAD = {
  items: [RAINCROP_ID, WINDCROP_ID, NETWORK_ID, 999],
  total: 4,
  models: {
    900005: { id: 900005, contents: { name: 'Raincrop' } },
    900006: { id: 900006, contents: { name: 'Windcrop' } },
  },
  devices: {
    [RAINCROP_ID]: {
      id: RAINCROP_ID,
      modelId: 900005,
      serial: 'SERIAL-1',
      location: { latitude: 45.1, longitude: 5.1, timeZone: 'Europe/Paris' },
      status: {
        firmware: '0.2.51',
        lqi: 'Good',
        battery: 3500,
        lastStatusUpdateDate: minutesAgo(5),
      },
      measures: {
        list: ['RAIN_FALL', 'TEMPERATURE', 'RELATIVE_HUMIDITY', 'WET_TEMPERATURE', 'DEW_POINT'],
      },
      contents: { name: '  Raincrop orchard ' },
    },
    [WINDCROP_ID]: {
      id: WINDCROP_ID,
      modelId: 900006,
      location: { latitude: 45.2, longitude: 5.2, timeZone: 'Europe/Paris' },
      status: { lqi: 'Limit' },
      // A legacy measure name, normalized by the parser.
      measures: { list: ['WIND_MEAN', 'WIND_GUST', 'WIND_DIRECTION'] },
      contents: { name: 'Windcrop orchard' },
    },
    // A network station shared with the account: no name of its own.
    [NETWORK_ID]: {
      id: NETWORK_ID,
      modelId: 900005,
      status: {},
      measures: { list: ['RAIN_FALL', 'TEMPERATURE', 'RELATIVE_HUMIDITY'] },
      contents: { name: '' },
    },
    // Item 999 has no entry: skipped.
  },
};

export const STATIONS = parseStations(DEVICES_PAYLOAD);
export const stationById = (id) => STATIONS.find((station) => station.id === id);

const rawItem = (type, value, minutes, extra = {}) => ({
  date: minutesAgo(minutes),
  type,
  value,
  calibration: [1],
  discarded: false,
  ...extra,
});

/** `data/raw` of the Raincrop; `rain` lists the RAIN_FALL values, newest first. */
export function raincropRawPayload({ temperature = 11.15, rain = [0, 0, 0, 0, 0, 0] } = {}) {
  return [
    ...rain.map((value, index) => rawItem('RAIN_FALL', value, 5 + index * 15)),
    rawItem('TEMPERATURE', temperature, 10),
    rawItem('TEMPERATURE', 12.4, 25),
    rawItem('RELATIVE_HUMIDITY', 72.55, 10),
    rawItem('WET_TEMPERATURE', 8.72, 10),
    // Flagged as wrong by Sencrop: ignored.
    rawItem('TEMPERATURE', 99, 2, { discarded: true }),
  ];
}

export const WINDCROP_RAW_PAYLOAD = [
  rawItem('WIND_MEAN', 12.3, 3),
  rawItem('WIND_GUST', 25.04, 3),
  rawItem('WIND_DIRECTION', 225, 3),
  rawItem('WIND_MEAN', 10, 13),
];

const HOUR = 3_600_000;
const hourStart = Math.floor(NOW.getTime() / HOUR) * HOUR;

/** `data/hourly` RAIN_FALL of the last 48 hours (one bucket per hour). */
export function hourlyRainPayload(rainByHoursAgo = { 0: 0.2, 3: 1, 23: 0.5, 24: 4 }) {
  const data = [];
  for (let hoursAgo = 47; hoursAgo >= 0; hoursAgo -= 1) {
    const value = rainByHoursAgo[hoursAgo];
    data.push({
      key: hourStart - hoursAgo * HOUR,
      RAIN_FALL: value === undefined ? { value: 0 } : { value },
      docCount: 4,
    });
  }
  // An empty bucket, as Sencrop sends them.
  data.push({ key: hourStart + HOUR, RAIN_FALL: {}, docCount: 0 });
  return { item: RAINCROP_ID, measures: { interval: '1h', data } };
}

/** `data/daily` of the last 8 days (local date at 00:00 UTC). */
export function dailyPayload() {
  const day = (date, rain, min, max) => ({
    key: Date.parse(`${date}T00:00:00.000Z`),
    RAIN_FALL: { value: rain },
    TEMPERATURE_MIN: { value: min },
    TEMPERATURE_MAX: { value: max },
    docCount: 96,
  });
  return {
    item: RAINCROP_ID,
    measures: {
      interval: '1d',
      data: [
        day('2026-10-10', 30, 5, 15), // 7 days ago: out of the 7-day total
        day('2026-10-11', 2.54, 6, 16),
        day('2026-10-12', 0, 7, 17),
        day('2026-10-13', 0.508, 8, 18),
        day('2026-10-14', 0, 9, 19),
        day('2026-10-15', 1, 10, 20),
        day('2026-10-16', 5, 11, 21),
        day('2026-10-17', 1.7, 10.5, 12),
      ],
    },
  };
}

/** A stub of SencropClient, serving the fixtures above. */
export function stubClient({
  stations = STATIONS,
  raw = {
    [RAINCROP_ID]: parseRaw(raincropRawPayload()),
    [WINDCROP_ID]: parseRaw(WINDCROP_RAW_PAYLOAD),
  },
  hourly = { [RAINCROP_ID]: parseAggregates(hourlyRainPayload()) },
  daily = { [RAINCROP_ID]: parseAggregates(dailyPayload()) },
} = {}) {
  const client = {
    timeZone: 'Europe/Paris',
    calls: [],
    stations,
    raw,
    hourly,
    daily,
    async getStations() {
      client.calls.push('stations');
      return client.stations;
    },
    async getRaw(id) {
      client.calls.push(`raw:${id}`);
      return client.raw[id] ?? [];
    },
    async getAggregates(scale, id) {
      client.calls.push(`${scale}:${id}`);
      return (scale === 'hourly' ? client.hourly : client.daily)[id] ?? [];
    },
  };
  return client;
}

/** A JWT whose only meaningful claim is `exp` (seconds). */
export function fakeJwt(exp) {
  const part = (object) => Buffer.from(JSON.stringify(object)).toString('base64url');
  return `${part({ alg: 'none' })}.${part({ exp, sub: 'user' })}.signature`;
}

/**
 * A fake `fetch` answering from `routes`: `(request) => { status, body }`
 * keyed by `METHOD pathname`. Every request is recorded.
 */
export function fakeFetch(routes) {
  const requests = [];
  const fetch = async (url, init) => {
    const target = new URL(url);
    const request = {
      method: init.method,
      url: target,
      headers: init.headers,
      body: init.body ? JSON.parse(init.body) : undefined,
    };
    requests.push(request);
    const route = routes[`${init.method} ${target.origin}${target.pathname}`];
    const { status = 200, body = null } = route ? route(request) : { status: 404 };
    return new Response(body === null ? '' : JSON.stringify(body), { status });
  };
  return { fetch, requests };
}
