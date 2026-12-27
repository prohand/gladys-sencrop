// -----------------------------------------------------------------------------
// Values computed from the Sencrop measures: what each station feature shows.
//
// Pure functions (no Gladys, no network): the station data in, the feature
// values out, so every rule is tested on its own.
// -----------------------------------------------------------------------------

import { dateFormatter } from './dateFormatter.js';

// A station that has not reported for 2 hours is considered offline: its
// measures are no longer published (a Raincrop reports every 15 minutes, a
// Windcrop every 10).
export const STALE_AFTER_MS = 2 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

// Magnus formula coefficients (dew point over water, -45 °C to 60 °C).
const MAGNUS_A = 17.62;
const MAGNUS_B = 243.12;

// Sencrop link quality (`status.lqi`) -> Gladys signal quality (0 to 4).
export const LINK_QUALITY_LEVELS = { excellent: 4, good: 3, average: 2, limit: 1 };

const round1 = (value) => Math.round(value * 10) / 10;

/** Dew point in °C (Magnus formula), or null for a dry-air reading. */
export function dewPoint(temperature, humidity) {
  if (!(humidity > 0)) {
    return null;
  }
  const gamma = Math.log(humidity / 100) + (MAGNUS_A * temperature) / (MAGNUS_B + temperature);
  return round1((MAGNUS_B * gamma) / (MAGNUS_A - gamma));
}

/** Calendar date (`YYYY-MM-DD`) of an instant in a time zone. */
export function localDate(date, timeZone) {
  // en-CA formats dates as YYYY-MM-DD.
  return dateFormatter('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** The `YYYY-MM-DD` date `days` days before `day`. */
export function daysBefore(day, days) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date - days)).toISOString().slice(0, 10);
}

// Daily keys encode the LOCAL date at 00:00 UTC.
const bucketDay = (bucket) => bucket.start.toISOString().slice(0, 10);

function sum(values) {
  return values.length === 0 ? null : round1(values.reduce((total, value) => total + value, 0));
}

/** Most recent valid value of each measure, from the raw measurements. */
export function latestByMeasure(raw) {
  const latest = {};
  for (const measurement of raw) {
    if (
      latest[measurement.type] === undefined ||
      measurement.date > latest[measurement.type].date
    ) {
      latest[measurement.type] = measurement;
    }
  }
  return latest;
}

/** Date of the most recent measurement, or null. */
export function lastMeasurementDate(raw) {
  return raw.reduce((last, m) => (last === null || m.date > last ? m.date : last), null);
}

/**
 * Compute everything the integration shows for one station.
 *
 * @param {object} station a station from `parseStations`
 * @param {{ raw: object[], hourly: object[], daily: object[] }} data
 * @param {Date} now
 * @param {string} timeZone time zone of the station (for "today")
 * @returns {{ lastMeasurement: Date|null, online: boolean, rainLastHour: number|null,
 *   values: Record<string, number> }}
 */
export function computeReadings(station, { raw, hourly, daily }, now, timeZone) {
  const latest = latestByMeasure(raw);
  const lastMeasurement = lastMeasurementDate(raw);
  const online = lastMeasurement !== null && now - lastMeasurement <= STALE_AFTER_MS;
  const has = (measure) => station.measures.includes(measure);
  const values = {};
  const set = (key, value) => {
    if (typeof value === 'number' && Number.isFinite(value)) {
      values[key] = round1(value);
    }
  };

  const quality = LINK_QUALITY_LEVELS[station.linkQuality];
  set('link-quality', quality ?? 0);

  // A station gone silent keeps its last values in Gladys with their date,
  // instead of new ones that would look fresh.
  if (!online) {
    return { lastMeasurement, online, rainLastHour: null, values };
  }

  set('temperature', latest.TEMPERATURE?.value);
  set('humidity', latest.RELATIVE_HUMIDITY?.value);
  set('wet-temperature', latest.WET_TEMPERATURE?.value);
  if (latest.TEMPERATURE && latest.RELATIVE_HUMIDITY) {
    set('dew-point', dewPoint(latest.TEMPERATURE.value, latest.RELATIVE_HUMIDITY.value));
  }
  set('wind-speed', latest.WIND_SPEED?.value);
  set('wind-gust', latest.WIND_GUST?.value);
  set('wind-direction', latest.WIND_DIRECTION?.value);

  const today = localDate(now, timeZone);
  const todayBucket = daily.find((bucket) => bucketDay(bucket) === today);

  if (has('TEMPERATURE')) {
    // The daily aggregate is refreshed less often than the raw values: the
    // latest reading can already be beyond today's min or max.
    const current =
      latest.TEMPERATURE && localDate(latest.TEMPERATURE.date, timeZone) === today
        ? [latest.TEMPERATURE.value]
        : [];
    const mins = [todayBucket?.values.TEMPERATURE_MIN, ...current].filter(Number.isFinite);
    const maxs = [todayBucket?.values.TEMPERATURE_MAX, ...current].filter(Number.isFinite);
    if (mins.length > 0) set('temperature-min-today', Math.min(...mins));
    if (maxs.length > 0) set('temperature-max-today', Math.max(...maxs));
  }

  let rainLastHour = null;
  if (has('RAIN_FALL')) {
    set('rain', latest.RAIN_FALL?.value);
    if (todayBucket) {
      set('rain-today', todayBucket.values.RAIN_FALL ?? 0);
    }
    // 24 hourly buckets: the current (partial) hour and the 23 before.
    const currentHour = Math.floor(now.getTime() / HOUR_MS) * HOUR_MS;
    const since = currentHour - 23 * HOUR_MS;
    set(
      'rain-24h',
      sum(
        hourly
          .filter((bucket) => bucket.start.getTime() >= since)
          .map((bucket) => bucket.values.RAIN_FALL)
          .filter(Number.isFinite),
      ),
    );
    // 7 days = today and the 6 days before.
    const firstDay = daysBefore(today, 6);
    set(
      'rain-7d',
      sum(
        daily
          .filter((bucket) => bucketDay(bucket) >= firstDay && bucketDay(bucket) <= today)
          .map((bucket) => bucket.values.RAIN_FALL)
          .filter(Number.isFinite),
      ),
    );
    rainLastHour =
      sum(
        raw.filter((m) => m.type === 'RAIN_FALL' && now - m.date < HOUR_MS).map((m) => m.value),
      ) ?? 0;
  }

  return { lastMeasurement, online, rainLastHour, values };
}
