# Sencrop

Brings the measures of your [Sencrop](https://sencrop.com) agro-weather stations into Gladys Assistant: the Raincrop rain gauge (rain, temperature, humidity) and the Windcrop anemometer (wind speed, gusts, direction), with rain and frost scene triggers, a refresh scene action and a dashboard widget.

_Les mesures de vos stations agro-météo Sencrop dans Gladys Assistant._

Unofficial: it signs in to the Sencrop cloud like the Sencrop app, as the Home Assistant integration [oallain/ha-sencrop](https://github.com/oallain/ha-sencrop) does. Cloud only: the stations have no local API.

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

## Install

From Gladys: **Integrations** → external integrations store → **Sencrop** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```
index.js               SDK wiring
src/sencrop.js         Sencrop cloud client (Ory sign-in, stations, raw and aggregated data)
src/measures.js        values computed from the measures (rain totals, dew point, min/max)
src/devices/station.js the station device and its features
src/service.js         stations, polling, states and scene events
src/triggers.js        scene trigger detection (rain, frost, offline)
src/scenes.js          scene action `refresh_station`
src/widgets.js         dashboard widget `station`
src/actions.js         Configuration screen button `test_connection`
```

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-sencrop · Open in a codespace: https://codespaces.new/prohand/gladys-sencrop

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-sencrop:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
