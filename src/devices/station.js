// -----------------------------------------------------------------------------
// Device type: SENCROP STATION
//
// One Gladys device per Sencrop station the account can see. The features
// depend on what the station measures: a Raincrop (rain gauge) gets rain,
// temperature and humidity, a Windcrop (anemometer) gets the wind. Every
// station gets its radio link quality.
//
// The feature keys below end up in the external ids: they are FOREVER (a
// renamed key is a new feature for Gladys, and the history of the old one is
// orphaned).
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';

export const DEVICE_TYPE = 'station';

const temperature = (key, name, measure, type = DEVICE_FEATURE_TYPES.SENSOR.DECIMAL) => ({
  key,
  name,
  measures: [measure].flat(),
  category: DEVICE_FEATURE_CATEGORIES.TEMPERATURE_SENSOR,
  type,
  unit: DEVICE_FEATURE_UNITS.CELSIUS,
  min: -40,
  max: 60,
});

const rain = (key, name, max) => ({
  key,
  name,
  measures: ['RAIN_FALL'],
  category: DEVICE_FEATURE_CATEGORIES.PRECIPITATION_SENSOR,
  type: DEVICE_FEATURE_TYPES.PRECIPITATION_SENSOR.DECIMAL,
  unit: DEVICE_FEATURE_UNITS.MM,
  min: 0,
  max,
});

const wind = (key, name, measure) => ({
  key,
  name,
  measures: [measure],
  category: DEVICE_FEATURE_CATEGORIES.SPEED_SENSOR,
  type: DEVICE_FEATURE_TYPES.SPEED_SENSOR.DECIMAL,
  unit: DEVICE_FEATURE_UNITS.KILOMETER_PER_HOUR,
  min: 0,
  max: 250,
});

// Every feature a station can have, in display order. `measures` lists the
// Sencrop measures the station must report for the feature to exist.
export const STATION_FEATURES = [
  temperature('temperature', 'Temperature', 'TEMPERATURE'),
  {
    key: 'humidity',
    name: 'Humidity',
    measures: ['RELATIVE_HUMIDITY'],
    category: DEVICE_FEATURE_CATEGORIES.HUMIDITY_SENSOR,
    type: DEVICE_FEATURE_TYPES.SENSOR.DECIMAL,
    unit: DEVICE_FEATURE_UNITS.PERCENT,
    min: 0,
    max: 100,
  },
  temperature('wet-temperature', 'Wet-bulb temperature', 'WET_TEMPERATURE'),
  temperature('dew-point', 'Dew point', ['TEMPERATURE', 'RELATIVE_HUMIDITY']),
  temperature(
    'temperature-min-today',
    'Minimum temperature today',
    'TEMPERATURE',
    DEVICE_FEATURE_TYPES.TEMPERATURE_SENSOR.MIN,
  ),
  temperature(
    'temperature-max-today',
    'Maximum temperature today',
    'TEMPERATURE',
    DEVICE_FEATURE_TYPES.TEMPERATURE_SENSOR.MAX,
  ),
  rain('rain', 'Rain (last measure)', 100),
  rain('rain-today', 'Rain today', 500),
  rain('rain-24h', 'Rain last 24 hours', 500),
  rain('rain-7d', 'Rain last 7 days', 1000),
  wind('wind-speed', 'Wind speed', 'WIND_SPEED'),
  wind('wind-gust', 'Wind gust', 'WIND_GUST'),
  {
    key: 'wind-direction',
    name: 'Wind direction',
    measures: ['WIND_DIRECTION'],
    category: DEVICE_FEATURE_CATEGORIES.ANGLE_SENSOR,
    type: DEVICE_FEATURE_TYPES.SENSOR.DECIMAL,
    unit: DEVICE_FEATURE_UNITS.DEGREE,
    min: 0,
    max: 360,
  },
  {
    key: 'link-quality',
    name: 'Link quality',
    measures: [],
    category: DEVICE_FEATURE_CATEGORIES.SIGNAL,
    type: DEVICE_FEATURE_TYPES.SIGNAL.QUALITY,
    min: 0,
    max: 4,
  },
];

/** The features a station has, from the measures it reports. */
export function featuresOf(station) {
  return STATION_FEATURES.filter((feature) =>
    feature.measures.every((measure) => station.measures.includes(measure)),
  );
}

/** External ids of a station: `platformId` is the Sencrop station id. */
export const stationIds = (gladys, stationId) => gladys.externalIds(DEVICE_TYPE, String(stationId));

/** Discovery payload of a station. */
export function buildStationDevice(gladys, station) {
  const ids = stationIds(gladys, station.id);
  return {
    name: station.name,
    external_id: ids.device,
    // Gladys polls once a minute at most; the refresh interval of the config
    // is applied by skipping polls (createPoller in ./index.js).
    should_poll: true,
    poll_frequency: DEVICE_POLL_FREQUENCIES.EVERY_MINUTES,
    params: [
      { name: 'sencrop_id', value: String(station.id) },
      { name: 'model', value: station.model ?? 'Sencrop' },
    ],
    features: featuresOf(station).map((feature) => ({
      name: feature.name,
      external_id: ids.feature(feature.key),
      category: feature.category,
      type: feature.type,
      ...(feature.unit ? { unit: feature.unit } : {}),
      min: feature.min,
      max: feature.max,
      read_only: true,
      has_feedback: false,
      keep_history: true,
    })),
  };
}

/** The states to publish for a station, from `computeReadings` values. */
export function buildStationStates(gladys, station, values) {
  const ids = stationIds(gladys, station.id);
  return featuresOf(station)
    .filter((feature) => values[feature.key] !== undefined)
    .map((feature) => ({
      device_feature_external_id: ids.feature(feature.key),
      state: values[feature.key],
    }));
}
