// -----------------------------------------------------------------------------
// Dashboard widgets (manifest `widgets`, Gladys 5.1+).
//
// `station`: the essentials of one station, chosen per widget instance in a
// `"source": "devices"` select. Live tiles bound to the station features (the
// core keeps them up to date from the published states, no nudge needed), a
// 24-hour chart, a status block (online, last measure, radio link) and a
// "Refresh" button.
//
// Texts are multi-language objects, picked by the core from the language of
// the user viewing the dashboard.
// -----------------------------------------------------------------------------

import {
  createLogger,
  WIDGET_BUTTON_STYLES,
  WIDGET_CHART_INTERVALS,
  WIDGET_CHART_TYPES,
  WIDGET_COLORS,
  WIDGET_TEXT_VARIANTS,
} from '@gladysassistant/integration-sdk';
import { featuresOf, stationIds } from './devices/station.js';
import { dateFormatter } from './dateFormatter.js';

const logger = createLogger({ name: 'widgets' });

export const STATION_WIDGET = 'station';
export const STATION_WIDGET_ACTIONS = { REFRESH: 'refresh' };

// Tiles in priority order: the first 5 the station has are shown (content
// budget: 8 components, so 5 tiles + chart + status + button). Labels are 24
// characters at most.
const TILES = [
  {
    key: 'temperature',
    icon: 'thermometer',
    label: { en: 'Temperature', fr: 'Température', de: 'Temperatur', es: 'Temperatura' },
  },
  {
    key: 'humidity',
    icon: 'droplet',
    label: { en: 'Humidity', fr: 'Humidité', de: 'Luftfeuchtigkeit', es: 'Humedad' },
  },
  {
    key: 'rain-today',
    icon: 'cloud-rain',
    label: { en: 'Rain today', fr: 'Pluie du jour', de: 'Regen heute', es: 'Lluvia hoy' },
  },
  {
    key: 'rain-24h',
    icon: 'cloud-rain',
    label: { en: 'Rain 24 h', fr: 'Pluie 24 h', de: 'Regen 24 h', es: 'Lluvia 24 h' },
  },
  {
    key: 'rain-7d',
    icon: 'cloud-drizzle',
    label: { en: 'Rain 7 days', fr: 'Pluie 7 jours', de: 'Regen 7 Tage', es: 'Lluvia 7 días' },
  },
  { key: 'wind-speed', icon: 'wind', label: { en: 'Wind', fr: 'Vent', de: 'Wind', es: 'Viento' } },
  {
    key: 'wind-gust',
    icon: 'wind',
    label: { en: 'Gusts', fr: 'Rafales', de: 'Böen', es: 'Ráfagas' },
  },
  {
    key: 'wind-direction',
    icon: 'navigation',
    label: { en: 'Direction', fr: 'Direction', de: 'Richtung', es: 'Dirección' },
  },
  {
    key: 'dew-point',
    icon: 'thermometer',
    label: { en: 'Dew point', fr: 'Point de rosée', de: 'Taupunkt', es: 'Punto de rocío' },
  },
];
const MAX_TILES = 5;

// Charted feature: the temperature of a Raincrop, the wind of a Windcrop.
const CHART_FEATURES = ['temperature', 'wind-speed'];

const LINK_QUALITY_LABELS = {
  excellent: { en: 'Excellent', fr: 'Excellente', de: 'Ausgezeichnet', es: 'Excelente' },
  good: { en: 'Good', fr: 'Bonne', de: 'Gut', es: 'Buena' },
  average: { en: 'Average', fr: 'Moyenne', de: 'Mittel', es: 'Media' },
  limit: { en: 'Weak', fr: 'Faible', de: 'Schwach', es: 'Débil' },
};
const UNKNOWN = { en: 'Unknown', fr: 'Inconnue', de: 'Unbekannt', es: 'Desconocida' };

const TEXTS = {
  unavailable: {
    en: 'This station is not available: check the Sencrop account in the integration settings.',
    fr: 'Cette station n’est pas disponible : vérifiez le compte Sencrop dans la configuration de l’intégration.',
    de: 'Diese Station ist nicht verfügbar: Prüfen Sie das Sencrop-Konto in den Einstellungen der Integration.',
    es: 'Esta estación no está disponible: compruebe la cuenta Sencrop en la configuración de la integración.',
  },
  state: { en: 'State', fr: 'État', de: 'Zustand', es: 'Estado' },
  online: { en: 'Online', fr: 'En ligne', de: 'Online', es: 'En línea' },
  offline: {
    en: 'No data for 2 h',
    fr: 'Aucune donnée depuis 2 h',
    de: 'Keine Daten seit 2 Std.',
    es: 'Sin datos desde hace 2 h',
  },
  lastMeasure: {
    en: 'Last measure',
    fr: 'Dernière mesure',
    de: 'Letzte Messung',
    es: 'Última medida',
  },
  link: { en: 'Radio link', fr: 'Liaison radio', de: 'Funkverbindung', es: 'Enlace radio' },
  never: { en: 'Never', fr: 'Jamais', de: 'Nie', es: 'Nunca' },
  refresh: { en: 'Refresh', fr: 'Rafraîchir', de: 'Aktualisieren', es: 'Actualizar' },
  last24h: {
    en: 'Last 24 hours',
    fr: 'Dernières 24 heures',
    de: 'Letzte 24 Stunden',
    es: 'Últimas 24 horas',
  },
  refreshed: {
    en: 'Station refreshed.',
    fr: 'Station rafraîchie.',
    de: 'Station aktualisiert.',
    es: 'Estación actualizada.',
  },
};

/** Date and time of a measure, in the viewer's language and the station's zone. */
export function formatDate(date, language, timeZone) {
  try {
    return dateFormatter(language || 'en', {
      timeZone,
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function unavailableContent() {
  return {
    ttl_seconds: 300,
    components: [{ type: 'text', variant: WIDGET_TEXT_VARIANTS.BODY, text: TEXTS.unavailable }],
  };
}

/** Widget content of one station. */
export function buildStationContent(gladys, station, readings, { language, timeZone }) {
  const ids = stationIds(gladys, station.id);
  const available = new Set(featuresOf(station).map((feature) => feature.key));
  const tiles = TILES.filter((tile) => available.has(tile.key))
    .slice(0, MAX_TILES)
    .map((tile) => ({
      type: 'value',
      label: tile.label,
      icon: tile.icon,
      device_feature: ids.feature(tile.key),
    }));
  const charted = CHART_FEATURES.find((key) => available.has(key));
  const online = readings?.online ?? false;
  const lastMeasurement = readings?.lastMeasurement ?? null;
  const components = [
    ...tiles,
    {
      type: 'status',
      items: [
        {
          label: TEXTS.state,
          icon: online ? 'check-circle' : 'alert-triangle',
          value: online ? TEXTS.online : TEXTS.offline,
          color: online ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.WARNING,
        },
        {
          label: TEXTS.lastMeasure,
          icon: 'clock',
          value: lastMeasurement ? formatDate(lastMeasurement, language, timeZone) : TEXTS.never,
          color: WIDGET_COLORS.NEUTRAL,
        },
        {
          label: TEXTS.link,
          icon: 'radio',
          value: LINK_QUALITY_LABELS[station.linkQuality] ?? UNKNOWN,
          color: station.linkQuality === 'limit' ? WIDGET_COLORS.WARNING : WIDGET_COLORS.NEUTRAL,
        },
      ],
    },
    {
      type: 'button',
      label: TEXTS.refresh,
      icon: 'refresh-cw',
      style: WIDGET_BUTTON_STYLES.SECONDARY,
      action: { key: STATION_WIDGET_ACTIONS.REFRESH, params: { device: ids.device } },
    },
  ];
  if (charted) {
    components.splice(tiles.length, 0, {
      type: 'chart',
      title: TEXTS.last24h,
      chart_type: WIDGET_CHART_TYPES.LINE,
      device_features: [ids.feature(charted)],
      interval: WIDGET_CHART_INTERVALS.LAST_DAY,
    });
  }
  return {
    // The tiles and the chart are live; the status rows change with each
    // measure (every 10 to 15 minutes).
    ttl_seconds: 300,
    components,
  };
}

export const WIDGETS = {
  [STATION_WIDGET]: {
    async get(service, { settings, language }) {
      logger.debug(`onWidgetGet <- ${STATION_WIDGET}`);
      let station;
      try {
        station = await service.findStation(settings?.device);
      } catch (err) {
        logger.warn(`Station widget: ${err.message}`);
        return unavailableContent();
      }
      if (!station) {
        return unavailableContent();
      }
      let readings = service.lastReadings(station.id);
      if (readings === null) {
        // Not polled yet (just started): read it now, without events. On a
        // failure the live tiles still show the last states Gladys has.
        try {
          readings = (await service.refreshStation(settings.device, { fireEvents: false }))
            ?.readings;
        } catch (err) {
          logger.warn(`Station widget: ${err.message}`);
        }
      }
      return buildStationContent(service.gladys, station, readings, {
        language,
        timeZone: station.timeZone ?? service.timeZone,
      });
    },

    // `params` were declared in the content (never user input). After a
    // successful action the core drops the cached content and every open
    // dashboard refetches it.
    async action(service, { actionKey, params }) {
      logger.info(`onWidgetAction <- ${STATION_WIDGET}.${actionKey}`);
      if (actionKey !== STATION_WIDGET_ACTIONS.REFRESH) {
        throw new Error(`Unknown widget action: ${actionKey}`);
      }
      const result = await service.refreshStation(params.device, { fireEvents: false });
      if (result === null) {
        throw new Error('This station is no longer visible from the Sencrop account');
      }
      return TEXTS.refreshed;
    },
  },
};

/**
 * Freshness nudge: ask the core to re-pull every widget NOW (after a
 * (re)connection or a config change), instead of waiting for the TTL.
 */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
