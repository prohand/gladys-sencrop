// -----------------------------------------------------------------------------
// Entry point of the Sencrop integration for Gladys.
//
// SDK wiring only: the Sencrop logic lives in src/ (client, readings, events,
// scene actions, widgets). This file:
//   1. instantiates the SDK (connection, auth, reconnection: handled for you);
//   2. registers the event handlers BEFORE connect();
//   3. connects and publishes the stations of the account.
//
// Environment variables provided by the Gladys supervisor to the container
// (read by the SDK): GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN,
// GLADYS_INTEGRATION_SELECTOR.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './src/config.js';
import { createPoller } from './src/devices/index.js';
import { SencropService } from './src/service.js';
import { MANIFEST_ACTIONS } from './src/actions.js';
import { SCENE_ACTIONS } from './src/scenes.js';
import { WIDGETS, refreshWidgets } from './src/widgets.js';

const gladys = new GladysIntegration();
const service = new SencropService(gladys);
service.configure(normalizeConfig());

// --- Discovery: Gladys asks for the list of stations -------------------------
gladys.onScanRequest(async () => {
  logger.info('onScanRequest -> publishing the Sencrop stations');
  await service.discover();
});

// --- Polling: Gladys asks to refresh a station --------------------------------
// Gladys polls the stations once a minute; the poller reads them at the
// interval the user chose in the config.
const pollStation = createPoller((device) => service.refreshStation(device.external_id));
gladys.onPoll(async (device) => {
  if (!(await pollStation(device, service.config))) {
    logger.debug(`onPoll skipped (not due) for ${device.external_id}`);
  }
});

// --- Manifest actions: buttons in the Configuration screen -------------------
for (const [actionKey, handler] of Object.entries(MANIFEST_ACTIONS)) {
  gladys.onAction(actionKey, (fields) => handler(service, { fields }));
}

// --- Scene actions ------------------------------------------------------------
for (const [actionKey, handler] of Object.entries(SCENE_ACTIONS)) {
  gladys.onSceneAction(actionKey, (fields) => handler(service, { fields }));
}

// --- Dashboard widgets ----------------------------------------------------------
for (const [widgetKey, widget] of Object.entries(WIDGETS)) {
  gladys.onWidgetGet(widgetKey, (request) => widget.get(service, request));
  gladys.onWidgetAction(widgetKey, (actionKey, params, { settings }) =>
    widget.action(service, { actionKey, params, settings }),
  );
}

// Sign in and publish the stations; a Sencrop failure is reported in the
// Configuration screen by the service, and retried at the next poll or scan.
async function syncStations() {
  try {
    await service.discover();
  } catch (err) {
    logger.error(`Cannot list the Sencrop stations: ${err.message}`);
  }
  refreshWidgets(gladys);
}

// --- Configuration updated by the user ------------------------------------------
gladys.onConfigUpdated(async (newConfig) => {
  logger.info('onConfigUpdated -> new configuration received');
  service.configure(normalizeConfig(newConfig));
  await syncStations();
});

// --- Connection lifecycle -------------------------------------------------------
gladys.on('connected', async () => {
  try {
    // Gladys may have restarted: report the Sencrop status again.
    service.forgetConnectionStatus();
    service.configure(normalizeConfig(await gladys.getConfig()));
    await syncStations();
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
  }
});

// --- Graceful shutdown ------------------------------------------------------------
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
});

// --- Startup -----------------------------------------------------------------------
logger.info('Starting the Sencrop integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
