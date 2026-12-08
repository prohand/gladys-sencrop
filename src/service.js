// -----------------------------------------------------------------------------
// Runtime of the integration: the Sencrop account, its stations and their
// last readings.
//
// index.js, the scene actions and the widget all go through one instance, so
// the stations are listed once, the aggregates are cached and the event
// tracking stays consistent whatever surface asked for a refresh.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { hasCredentials } from './config.js';
import { computeReadings } from './measures.js';
import { SencropAuthError, SencropClient } from './sencrop.js';
import { DEVICE_TYPE, buildStationDevice, buildStationStates } from './devices/station.js';
import { detectEvents } from './triggers.js';

const logger = createLogger({ name: 'sencrop' });

// The station list (names, link quality, measures) changes rarely: one call
// every 4 minutes serves the polls of all the stations.
const STATIONS_MAX_AGE_MS = 4 * 60 * 1000;
// The hourly and daily aggregates (rain totals, min/max) are read again when
// a new measure arrived, or at least every 30 minutes.
const AGGREGATES_MAX_AGE_MS = 30 * 60 * 1000;
// Re-send an unchanged value every 30 minutes, so a stable value (no rain)
// stays recently dated in Gladys.
const STATES_HEARTBEAT_MS = 30 * 60 * 1000;
const DEFAULT_TIME_ZONE = 'Europe/Paris';

export const MESSAGES = {
  missingCredentials: {
    en: 'Enter the email and password of your Sencrop account.',
    fr: 'Saisissez l’e-mail et le mot de passe de votre compte Sencrop.',
    de: 'Geben Sie die E-Mail-Adresse und das Passwort Ihres Sencrop-Kontos ein.',
    es: 'Introduzca el correo y la contraseña de su cuenta Sencrop.',
  },
  authFailed: {
    en: 'Sencrop refused the email or the password.',
    fr: 'Sencrop a refusé l’e-mail ou le mot de passe.',
    de: 'Sencrop hat die E-Mail-Adresse oder das Passwort abgelehnt.',
    es: 'Sencrop rechazó el correo o la contraseña.',
  },
  unreachable: {
    en: 'Sencrop cannot be reached, retrying at the next refresh.',
    fr: 'Sencrop est injoignable, nouvel essai au prochain rafraîchissement.',
    de: 'Sencrop ist nicht erreichbar, neuer Versuch bei der nächsten Aktualisierung.',
    es: 'Sencrop no responde, se reintentará en la próxima actualización.',
  },
};

export class SencropService {
  /**
   * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
   * @param {{ createClient?: (config: object) => SencropClient, now?: () => Date }} options
   */
  constructor(gladys, { createClient, now = () => new Date() } = {}) {
    this.gladys = gladys;
    this.createClient =
      createClient ??
      ((config) => new SencropClient({ email: config.email, password: config.password }));
    this.now = now;
    this.config = null;
    this.client = null;
    this.reset();
  }

  reset() {
    this.stations = null;
    this.stationsAt = 0;
    // Per station id: { raw, hourly, daily, aggregatesAt, readings }
    this.data = new Map();
    // Per station id: the trigger tracking state (see src/triggers.js).
    this.tracking = new Map();
    this.connected = null;
    this.connectionMessage = undefined;
  }

  /** Apply a (new) configuration; new credentials start a new session. */
  configure(config) {
    const credentialsChanged =
      this.config === null ||
      this.config.email !== config.email ||
      this.config.password !== config.password;
    this.config = config;
    if (credentialsChanged) {
      this.client = hasCredentials(config) ? this.createClient(config) : null;
      this.reset();
    }
  }

  get timeZone() {
    return this.client?.timeZone ?? DEFAULT_TIME_ZONE;
  }

  /** Report the connection status again at the next call. */
  forgetConnectionStatus() {
    this.connected = null;
    this.connectionMessage = undefined;
  }

  /** Report the Sencrop connection in the Configuration screen. */
  async setConnected(connected, message) {
    // Report changes only: every poll of every station goes through here.
    if (this.connected === connected && this.connectionMessage === message) {
      return;
    }
    this.connected = connected;
    this.connectionMessage = message;
    await this.gladys.setConnectionStatus(connected, message);
  }

  // Run a Sencrop call, reflecting its outcome in the connection status.
  async call(fn) {
    if (this.client === null) {
      await this.setConnected(false, MESSAGES.missingCredentials);
      throw new Error('Sencrop credentials missing');
    }
    try {
      const result = await fn(this.client);
      await this.setConnected(true);
      return result;
    } catch (err) {
      await this.setConnected(
        false,
        err instanceof SencropAuthError ? MESSAGES.authFailed : MESSAGES.unreachable,
      ).catch(() => {});
      throw err;
    }
  }

  /** The stations of the account, from a cache at most `maxAgeMs` old. */
  async getStations({ maxAgeMs = STATIONS_MAX_AGE_MS } = {}) {
    const now = this.now().getTime();
    if (this.stations === null || now - this.stationsAt >= maxAgeMs) {
      this.stations = await this.call((client) => client.getStations());
      this.stationsAt = now;
    }
    return this.stations;
  }

  /** Publish the stations in the Discovery screen (fresh list). */
  async discover() {
    if (this.client === null) {
      await this.setConnected(false, MESSAGES.missingCredentials);
      await this.gladys.publishDiscoveredDevices([]);
      return [];
    }
    const stations = await this.getStations({ maxAgeMs: 0 });
    await this.gladys.publishDiscoveredDevices(
      stations.map((station) => buildStationDevice(this.gladys, station)),
    );
    return stations;
  }

  /** Sencrop station id of a device external id, or null. */
  stationIdOf(externalId) {
    const prefix = this.gladys.externalId(`${DEVICE_TYPE}:`);
    if (typeof externalId !== 'string' || !externalId.startsWith(prefix)) {
      return null;
    }
    const id = Number(externalId.slice(prefix.length));
    return Number.isInteger(id) && id > 0 ? id : null;
  }

  /** A station by device external id (null when the account lost it). */
  async findStation(externalId) {
    const id = this.stationIdOf(externalId);
    if (id === null) {
      return null;
    }
    return (await this.getStations()).find((station) => station.id === id) ?? null;
  }

  /** The last readings of a station, without any call (null before the first). */
  lastReadings(stationId) {
    return this.data.get(stationId)?.readings ?? null;
  }

  // Read the measures of a station; the aggregates only when outdated.
  async fetchData(station, now) {
    const previous = this.data.get(station.id);
    const raw = await this.call((client) => client.getRaw(station.id, station.measures, now));
    const newest = raw[0]?.date ?? null;
    const previousNewest = previous?.raw[0]?.date ?? null;
    let { hourly = [], daily = [], aggregatesAt = 0 } = previous ?? {};
    const outdated =
      previous === undefined ||
      now - aggregatesAt >= AGGREGATES_MAX_AGE_MS ||
      (newest !== null && (previousNewest === null || newest > previousNewest));
    if (outdated) {
      const timeZone = station.timeZone ?? this.timeZone;
      const options = { timeZone, now };
      const dailyMeasures = [];
      if (station.measures.includes('RAIN_FALL')) {
        hourly = await this.call((client) =>
          client.getAggregates('hourly', station.id, ['RAIN_FALL'], { ...options, days: 2 }),
        );
        dailyMeasures.push('RAIN_FALL');
      }
      if (station.measures.includes('TEMPERATURE')) {
        dailyMeasures.push('TEMPERATURE_MIN', 'TEMPERATURE_MAX');
      }
      if (dailyMeasures.length > 0) {
        daily = await this.call((client) =>
          client.getAggregates('daily', station.id, dailyMeasures, { ...options, days: 7 }),
        );
      }
      aggregatesAt = now.getTime();
    }
    return { raw, hourly, daily, aggregatesAt };
  }

  /**
   * Read a station, publish its states and, when `fireEvents`, its scene
   * events. Resolves the readings, or null when the account no longer sees
   * the station.
   *
   * The scene action and the widget refresh with `fireEvents: false`: an
   * event must never be the consequence of a received action (a scene bound
   * to it would loop). They leave the event tracking alone, so the next poll
   * still sees the transition.
   */
  async refreshStation(externalId, { fireEvents = true } = {}) {
    const station = await this.findStation(externalId);
    if (station === null) {
      logger.warn(`Station ${externalId} is no longer visible from the Sencrop account`);
      return null;
    }
    const now = this.now();
    const data = await this.fetchData(station, now);
    const readings = computeReadings(station, data, now, station.timeZone ?? this.timeZone);
    this.data.set(station.id, { ...data, readings, station });

    await this.gladys.publishChangedStates(
      buildStationStates(this.gladys, station, readings.values),
      { heartbeat: STATES_HEARTBEAT_MS },
    );

    if (fireEvents) {
      const { state, events } = detectEvents(this.tracking.get(station.id), readings, {
        frostThreshold: this.config.frost_threshold,
      });
      this.tracking.set(station.id, state);
      for (const event of events) {
        logger.info(`Scene event ${event.key} <- ${station.name}`);
        await this.gladys.publishSceneEvent(event.key, {
          device: externalId,
          station: station.name,
          ...event.data,
        });
      }
    }
    return { station, readings };
  }

  /**
   * Connection test of the Configuration screen: sign in, count the
   * stations. Resolves null without credentials.
   */
  async testConnection() {
    if (this.client === null) {
      return null;
    }
    const stations = await this.getStations({ maxAgeMs: 0 });
    return { total: stations.length, named: stations.filter((station) => station.named).length };
  }
}
