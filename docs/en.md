# Sencrop

Brings the measures of your [Sencrop](https://sencrop.com) agro-weather stations into Gladys: the **Raincrop** rain gauge (rain, temperature, humidity) and the **Windcrop** anemometer (wind speed, gusts, direction).

> Unofficial integration. It signs in to the Sencrop cloud the same way as the Sencrop app, which Sencrop does not document: a change on their side may break it.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **Sencrop** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

Open the **Configuration** tab of the integration:

| Field                      | Description                                                                               |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| Email, Password            | The ones you use in the Sencrop app.                                                      |
| Refresh interval (s)       | How often each station is read: 300 s (5 min) to 3600 s. Stations report every 10–15 min. |
| Frost alert threshold (°C) | Temperature at or below which the **Frost alert** scene trigger fires (default 0 °C).     |

Save, then click **Test the Sencrop connection**: the integration tells how many stations your account sees. The connection status of the integration shows a refused password or an unreachable Sencrop.

Then open the **Discovery** tab and add the stations you want. Your account may also see neighbouring stations shared through the Sencrop network: they are named after their model and number (for example _Raincrop 1003_).

## Devices

Each station becomes a Gladys device. Its features depend on what it measures:

| Feature                                | Stations | Unit | Notes                                              |
| -------------------------------------- | -------- | ---- | -------------------------------------------------- |
| Temperature, Wet-bulb temperature      | Raincrop | °C   |                                                    |
| Dew point                              | Raincrop | °C   | computed (Magnus formula)                          |
| Minimum / Maximum temperature today    | Raincrop | °C   | since local midnight                               |
| Humidity                               | Raincrop | %    |                                                    |
| Rain (last measure)                    | Raincrop | mm   | the last 15-minute measure                         |
| Rain today, last 24 hours, last 7 days | Raincrop | mm   | 7 days = today and the 6 days before               |
| Wind speed, Wind gust                  | Windcrop | km/h |                                                    |
| Wind direction                         | Windcrop | °    | 0 = North                                          |
| Link quality                           | all      | 0–4  | radio link: 4 excellent, 3 good, 2 average, 1 weak |

When a station has sent nothing for **2 hours**, its measures are no longer updated (they keep their last date) and the **Station offline** trigger fires.

## Scenes and dashboards

### Scene triggers

| Trigger             | When                                                                    | Variables                                       |
| ------------------- | ----------------------------------------------------------------------- | ----------------------------------------------- |
| **Rain started**    | a rain gauge measures rain again after at least an hour without any     | station name, rain in the last hour, rain today |
| **Rain stopped**    | a rain gauge measured no rain for an hour after a shower                | station name, rain today, rain last 24 hours    |
| **Frost alert**     | a station measures the frost threshold or less (re-armed 1 °C above it) | station name, temperature, threshold            |
| **Station offline** | a station has sent no measure for 2 hours (battery, radio link, theft…) | station name, date of the last measure          |

Each trigger can be limited to one station. Restarting the integration never replays an alert. For a threshold on a value (rain over 7 days, wind over 50 km/h…), use the standard device trigger of Gladys on the station feature.

### Scene action

**Refresh a Sencrop station** reads a station right now, updates its features and hands its values to the next actions: online, temperature, humidity, rain today / 24 hours / 7 days, wind speed and gust, date of the last measure. Example: _every day at 6:00, refresh the garden Raincrop, then start watering only if "rain last 24 hours" is under 2 mm_.

### Dashboard widget

The **Sencrop station** widget shows one station (chosen in the widget settings): live tiles of its main measures, a 24-hour chart (temperature or wind), its state, last measure and radio link, and a **Refresh** button.

## Limitations

- Data comes from the Sencrop cloud: stations cannot be reached locally, and an Internet connection is required.
- No forecasts and no Sencrop alerts (frost, disease models…): only the measures of the stations.
- The battery level is not exposed: Sencrop gives it as a raw voltage only.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-sencrop/issues).
