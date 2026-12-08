// -----------------------------------------------------------------------------
// Client of the Sencrop cloud API.
//
// Sencrop stations (Raincrop rain gauge, Windcrop anemometer...) send their
// measures to the Sencrop cloud only: there is no local API, every read goes
// through https://api.sencrop.com.
//
// Authentication mirrors the Sencrop mobile app, like the Home Assistant
// integration this one reproduces (oallain/ha-sencrop): the documented
// developer tokens are handed out by Sencrop on request, while every customer
// has an app account. The app signs in through Ory Kratos (id.sencrop.com):
//   1. GET  /self-service/login/api         -> a login flow id
//   2. POST /self-service/login?flow=<id>   -> an Ory session token (30 days)
//   3. GET  /sessions/whoami?tokenize_as=.. -> a JWT for the API (24 hours)
//   4. GET  /v1/me                          -> the Sencrop user id
// The session token renews the JWT; a refused session logs in again.
//
// Pure module: no Gladys import, so it is tested on its own with a fake fetch.
// Never log the credentials, the session token or the JWT.
// -----------------------------------------------------------------------------

export const API_BASE = 'https://api.sencrop.com/v1';
export const ID_BASE = 'https://id.sencrop.com';
const TOKENIZE_AS = 'jwt_session_dev';
const REQUEST_TIMEOUT_MS = 30_000;
// Renew the JWT a little before it expires, so no request carries a dead one.
const TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000;
// Number of raw values per measure: 10 values cover the last 2.5 hours of a
// Raincrop (one value per 15 minutes), enough for the "rain in the last hour".
export const RAW_SIZE = 10;

// Older stations still report the deprecated measure names.
const LEGACY_MEASURES = {
  RAIN_TIC: 'RAIN_FALL',
  WIND_MEAN: 'WIND_SPEED',
  WIND_MAX: 'WIND_GUST',
  RH_AIR_H1: 'RELATIVE_HUMIDITY',
  TEMP_AIR_H1: 'TEMPERATURE',
};

// Measures `data/raw` accepts: the stations also list derived ones
// (DEW_POINT) that the endpoint refuses with E_NOT_IN_ENUM.
export const RAW_MEASURES = new Set([
  'RELATIVE_HUMIDITY',
  'TEMPERATURE',
  'WET_TEMPERATURE',
  'RAIN_FALL',
  'WIND_SPEED',
  'WIND_GUST',
  'WIND_DIRECTION',
]);

export class SencropError extends Error {
  constructor(message) {
    super(message);
    this.name = this.constructor.name;
  }
}

/** Credentials or session refused by Sencrop. */
export class SencropAuthError extends SencropError {}

/** Network error, timeout or Sencrop server error. */
export class SencropConnectionError extends SencropError {}

/** Unexpected answer from Sencrop. */
export class SencropResponseError extends SencropError {}

export const normalizeMeasure = (measure) => LEGACY_MEASURES[measure] ?? measure;

function parseDate(value) {
  if (typeof value !== 'string' || value === '') {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const finiteOrNull = (value) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

function parseStation(item, raw, models) {
  const id = Number(raw.id ?? item);
  if (!Number.isInteger(id) || id <= 0) {
    throw new SencropResponseError('Station without a valid id');
  }
  const modelName = models?.[String(raw.modelId)]?.contents?.name || null;
  const name = String(raw.contents?.name ?? '').trim();
  const status = raw.status ?? {};
  const location = raw.location ?? {};
  const measures = [
    ...new Set(
      (raw.measures?.list ?? [])
        .filter((measure) => typeof measure === 'string')
        .map(normalizeMeasure),
    ),
  ];
  return {
    id,
    // Network stations the account can see have no name of their own.
    name: name || `${modelName ?? 'Sencrop'} ${id}`,
    named: name !== '',
    model: modelName,
    serial: typeof raw.serial === 'string' ? raw.serial : null,
    firmware: typeof status.firmware === 'string' ? status.firmware : null,
    linkQuality: typeof status.lqi === 'string' ? status.lqi.toLowerCase() : null,
    measures,
    lastStatusUpdate: parseDate(status.lastStatusUpdateDate),
    latitude: finiteOrNull(location.latitude),
    longitude: finiteOrNull(location.longitude),
    timeZone: typeof location.timeZone === 'string' ? location.timeZone : null,
  };
}

/**
 * Parse `GET /users/{id}/devices`, in the API order. A malformed station is
 * skipped: the account also sees network stations it does not own, one odd
 * entry must not hide the others.
 */
export function parseStations(payload) {
  const items = payload?.items;
  const devices = payload?.devices;
  if (!Array.isArray(items) || devices === null || typeof devices !== 'object') {
    throw new SencropResponseError('Unexpected stations payload');
  }
  const stations = [];
  for (const item of items) {
    const raw = devices[String(item)];
    if (!raw || typeof raw !== 'object') {
      continue;
    }
    try {
      stations.push(parseStation(item, raw, payload.models));
    } catch {
      // Skipped on purpose, see above.
    }
  }
  return stations;
}

/** Parse `GET /me`: the Sencrop user id and the time zone of the account. */
export function parseMe(payload) {
  const userId = Number(payload?.item);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new SencropResponseError('Unexpected /me payload');
  }
  const user = payload.users?.[String(userId)] ?? {};
  const timeZone = user.timeZone ?? user.contents?.timeZone;
  return { userId, timeZone: typeof timeZone === 'string' ? timeZone : null };
}

/** Parse an Ory `whoami` answer: the JWT and its expiry (ms timestamp). */
export function parseWhoami(payload) {
  const token = payload?.tokenized;
  if (typeof token !== 'string' || token === '') {
    throw new SencropResponseError('No JWT in the whoami answer');
  }
  try {
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    const expiresAt = Number(claims.exp) * 1000;
    if (!Number.isFinite(expiresAt)) {
      throw new Error('no exp');
    }
    return { token, expiresAt };
  } catch {
    throw new SencropResponseError('Malformed JWT in the whoami answer');
  }
}

/**
 * Parse `data/raw`: the valid measurements, newest first. The values Sencrop
 * flags as `discarded` (hardware, installation or network problem) are left
 * out.
 */
export function parseRaw(payload) {
  if (!Array.isArray(payload)) {
    throw new SencropResponseError('Unexpected raw data payload');
  }
  const measurements = [];
  for (const item of payload) {
    if (!item || item.discarded || typeof item.value !== 'number') {
      continue;
    }
    const date = parseDate(item.date);
    if (date === null || typeof item.type !== 'string') {
      continue;
    }
    measurements.push({ type: normalizeMeasure(item.type), value: item.value, date });
  }
  return measurements.sort((a, b) => b.date - a.date);
}

/**
 * Parse an hourly or daily aggregate payload, oldest bucket first. Hourly
 * keys are the real UTC start of the hour; daily keys are the LOCAL date at
 * 00:00 UTC. An empty bucket is `{ "RAIN_FALL": {}, "docCount": 0 }`.
 */
export function parseAggregates(payload) {
  const data = payload?.measures?.data;
  if (!Array.isArray(data)) {
    throw new SencropResponseError('Unexpected aggregates payload');
  }
  return data
    .filter((bucket) => Number.isFinite(bucket?.key))
    .map((bucket) => {
      const values = {};
      for (const [key, value] of Object.entries(bucket)) {
        if (value && typeof value === 'object' && typeof value.value === 'number') {
          values[normalizeMeasure(key)] = value.value;
        }
      }
      return { start: new Date(bucket.key), values, count: Number(bucket.docCount ?? 0) };
    })
    .sort((a, b) => a.start - b.start);
}

// Error code of a Sencrop error body, never its full text (it can echo the
// request).
function errorCode(payload) {
  const error = payload?.error;
  if (error && typeof error === 'object') {
    return String(error.code ?? error.id ?? 'unknown');
  }
  return payload?.code !== undefined ? String(payload.code) : 'unknown';
}

const toIsoDate = (date) => new Date(date).toISOString();

export class SencropClient {
  /**
   * @param {{ email: string, password: string, fetch?: typeof fetch, now?: () => number }} options
   */
  constructor({ email, password, fetch = globalThis.fetch, now = Date.now }) {
    this.email = email;
    this.password = password;
    this.fetch = fetch;
    this.now = now;
    this.sessionToken = null;
    this.jwt = null;
    this.jwtExpiresAt = 0;
    this.userId = null;
    this.timeZone = null;
  }

  /** Sign in, get a JWT and resolve the user id. Resolves the user id. */
  async login() {
    await this.oryLogin();
    await this.tokenize();
    const me = parseMe(await this.api('/me'));
    this.userId = me.userId;
    this.timeZone = me.timeZone;
    return this.userId;
  }

  /** The stations the account can see (its own and the shared ones). */
  async getStations() {
    const userId = await this.ensureUser();
    return parseStations(await this.api(`/users/${userId}/devices`));
  }

  /** The latest raw measurements of a station, newest first. */
  async getRaw(stationId, measures, now = this.now()) {
    const wanted = measures.filter((measure) => RAW_MEASURES.has(measure));
    if (wanted.length === 0) {
      return [];
    }
    const userId = await this.ensureUser();
    const params = [
      ['beforeDate', toIsoDate(now)],
      ['size', String(RAW_SIZE)],
      ...wanted.map((measure) => ['measures', measure]),
    ];
    return parseRaw(await this.api(`/users/${userId}/devices/${stationId}/data/raw`, params));
  }

  /** Hourly (`scale: 'hourly'`) or daily (`'daily'`) aggregates of a station. */
  async getAggregates(scale, stationId, measures, { days, timeZone, now = this.now() }) {
    const userId = await this.ensureUser();
    const params = [
      ['beforeDate', toIsoDate(now)],
      ['days', String(days)],
      ['timeZone', timeZone],
      ...measures.map((measure) => ['measures', measure]),
    ];
    return parseAggregates(
      await this.api(`/users/${userId}/devices/${stationId}/data/${scale}`, params),
    );
  }

  async ensureUser() {
    if (this.userId === null) {
      await this.login();
    }
    return this.userId;
  }

  async oryLogin() {
    const flow = await this.request('GET', `${ID_BASE}/self-service/login/api`, {
      params: [['refresh', 'true']],
    });
    if (flow.status !== 200 || typeof flow.body?.id !== 'string') {
      throw new SencropResponseError(`Cannot open the login flow (HTTP ${flow.status})`);
    }
    const login = await this.request('POST', `${ID_BASE}/self-service/login`, {
      params: [['flow', flow.body.id]],
      json: { method: 'password', identifier: this.email, password: this.password },
    });
    if ([400, 401, 403].includes(login.status)) {
      throw new SencropAuthError('Sencrop refused the email or the password');
    }
    if (login.status !== 200 || typeof login.body?.session_token !== 'string') {
      throw new SencropResponseError(`Unexpected login answer (HTTP ${login.status})`);
    }
    this.sessionToken = login.body.session_token;
  }

  // Exchange the Ory session for an API JWT. Resolves false when the session
  // itself expired (a new login is needed).
  async tokenize() {
    const answer = await this.request('GET', `${ID_BASE}/sessions/whoami`, {
      params: [['tokenize_as', TOKENIZE_AS]],
      headers: { 'X-Session-Token': this.sessionToken ?? '' },
    });
    if (answer.status === 401 || answer.status === 403) {
      this.sessionToken = null;
      return false;
    }
    if (answer.status !== 200) {
      throw new SencropResponseError(`Unexpected whoami answer (HTTP ${answer.status})`);
    }
    const { token, expiresAt } = parseWhoami(answer.body);
    this.jwt = token;
    this.jwtExpiresAt = expiresAt;
    return true;
  }

  async ensureToken() {
    if (this.jwt !== null && this.jwtExpiresAt - this.now() > TOKEN_REFRESH_MARGIN_MS) {
      return this.jwt;
    }
    if (this.sessionToken !== null && (await this.tokenize())) {
      return this.jwt;
    }
    await this.oryLogin();
    if (!(await this.tokenize())) {
      throw new SencropAuthError('Sencrop refused the new session');
    }
    return this.jwt;
  }

  async api(path, params) {
    // A refused JWT (revoked, clock skew) is renewed once before giving up.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const token = await this.ensureToken();
      const answer = await this.request('GET', `${API_BASE}${path}`, {
        params,
        headers: { Authorization: `Bearer ${token}` },
      });
      if (answer.status === 401 || answer.status === 403) {
        this.jwt = null;
        continue;
      }
      if (answer.status >= 400) {
        throw new SencropResponseError(
          `Sencrop API error ${answer.status}: ${errorCode(answer.body)}`,
        );
      }
      return answer.body;
    }
    throw new SencropAuthError('The Sencrop API refused the credentials');
  }

  async request(method, url, { params = [], json, headers = {} } = {}) {
    const target = new URL(url);
    for (const [key, value] of params ?? []) {
      target.searchParams.append(key, value);
    }
    let response;
    try {
      response = await this.fetch(target, {
        method,
        headers: {
          Accept: 'application/json',
          ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...headers,
        },
        body: json !== undefined ? JSON.stringify(json) : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new SencropConnectionError(`Cannot reach Sencrop: ${err.name ?? 'error'}`);
    }
    if (response.status >= 500) {
      throw new SencropConnectionError(`Sencrop server error ${response.status}`);
    }
    let body = null;
    const text = await response.text();
    if (text !== '') {
      try {
        body = JSON.parse(text);
      } catch {
        throw new SencropResponseError(`Invalid JSON from Sencrop (HTTP ${response.status})`);
      }
    }
    return { status: response.status, body };
  }
}
