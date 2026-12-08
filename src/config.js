// -----------------------------------------------------------------------------
// Integration configuration.
//
// The configuration is filled in by the user in Gladys, from the `config_schema`
// declared in `gladys-assistant-integration.json`. The SDK fetches it for you
// (`gladys.getConfig()`) and notifies you of every change through
// `gladys.onConfigUpdated()`.
//
// This module only provides defaults and normalizes the received object, so the
// rest of the code never has to deal with `undefined`.
// -----------------------------------------------------------------------------

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest.
export const DEFAULT_CONFIG = {
  // Sencrop app account (no default: required in the manifest).
  email: '',
  password: '',
  // Seconds between two reads of a station. Gladys polls at most once a
  // minute: slower intervals are applied by skipping polls (see createPoller
  // in src/devices/index.js). Stations report every 10 to 15 minutes, and
  // Sencrop asks to stay well under a hundred calls a minute: 5 minutes min.
  poll_frequency: 300,
  // Temperature (°C) at or below which the `frost_alert` trigger fires.
  frost_threshold: 0,
};

export const MIN_POLL_FREQUENCY = 300;
export const MAX_POLL_FREQUENCY = 3600;

function toNumber(value, fallback) {
  const number = Number(value);
  return value === null || value === undefined || value === '' || !Number.isFinite(number)
    ? fallback
    : number;
}

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const pollFrequency = toNumber(raw.poll_frequency, DEFAULT_CONFIG.poll_frequency);
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    email: typeof raw.email === 'string' ? raw.email.trim() : DEFAULT_CONFIG.email,
    password: typeof raw.password === 'string' ? raw.password : DEFAULT_CONFIG.password,
    // Force the types (a form may send strings) and the bounds.
    poll_frequency: Math.min(MAX_POLL_FREQUENCY, Math.max(MIN_POLL_FREQUENCY, pollFrequency)),
    frost_threshold: toNumber(raw.frost_threshold, DEFAULT_CONFIG.frost_threshold),
  };
}

/** True once the user entered the Sencrop credentials. */
export const hasCredentials = (config) => config.email !== '' && config.password !== '';
