// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`, Gladys 5.1+).
//
// `refresh_station` reads a station right now (instead of waiting for the
// next poll), publishes its states and hands its key values to the following
// actions of the scene: "at 6:00, refresh the garden Raincrop, then water
// only if it rained less than 2 mm in 24 hours".
//
// The rules that matter:
//   - `fields` arrive RESOLVED (validated by the core); the `device` field is
//     the external id of a station chosen in a `"source": "devices"` select;
//   - the outputs are scalars, declared in the manifest (other keys dropped);
//     a value the station does not measure is null;
//   - throwing fails THIS action only, the scene continues;
//   - never fire a scene event as a consequence of an action (a scene bound
//     to that event would loop): the refresh runs with `fireEvents: false`.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'scenes' });

// Output key -> station feature key.
export const REFRESH_OUTPUTS = {
  temperature: 'temperature',
  humidity: 'humidity',
  rain_today: 'rain-today',
  rain_24h: 'rain-24h',
  rain_7d: 'rain-7d',
  wind_speed: 'wind-speed',
  wind_gust: 'wind-gust',
};

export const SCENE_ACTIONS = {
  async refresh_station(service, { fields }) {
    logger.info(`Scene action refresh_station <- ${fields.device}`);
    const result = await service.refreshStation(fields.device, { fireEvents: false });
    if (result === null) {
      throw new Error('This station is no longer visible from the Sencrop account');
    }
    const { values, online, lastMeasurement } = result.readings;
    const outputs = { online, last_measurement: lastMeasurement?.toISOString() ?? null };
    for (const [output, feature] of Object.entries(REFRESH_OUTPUTS)) {
      outputs[output] = values[feature] ?? null;
    }
    return outputs;
  },
};
