// -----------------------------------------------------------------------------
// Manifest actions: the buttons of the Configuration screen (manifest
// `actions`). The resolved message (multi-language object) is shown under the
// button; a thrown error is shown too.
// -----------------------------------------------------------------------------

import { MESSAGES } from './service.js';

export const MANIFEST_ACTIONS = {
  // Sign in to Sencrop with the saved credentials and count the stations.
  async test_connection(service) {
    const result = await service.testConnection();
    if (result === null) {
      return MESSAGES.missingCredentials;
    }
    const { total, named } = result;
    return {
      en: `Connected to Sencrop: ${total} station(s) visible, ${named} named in the app.`,
      fr: `Connecté à Sencrop : ${total} station(s) visible(s), dont ${named} nommée(s) dans l’appli.`,
      de: `Mit Sencrop verbunden: ${total} Station(en) sichtbar, ${named} in der App benannt.`,
      es: `Conectado a Sencrop: ${total} estación(es) visible(s), ${named} con nombre en la app.`,
    };
  },
};
