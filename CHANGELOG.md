# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.2] - 2026-12-27

### Fixed

- Memory growth: the date formatters are now reused instead of being created again for every date, which could fill the memory of the container over time.

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-12-08

### Added

- First version of the Sencrop integration, created from the Gladys JavaScript template.
- Sign-in to the Sencrop cloud with the email and password of the Sencrop app, and a "Test the Sencrop connection" button.
- One device per Sencrop station: temperature, humidity, wet-bulb temperature, dew point, today's minimum and maximum, rain (last measure, today, 24 hours, 7 days) for the Raincrop; wind speed, gust and direction for the Windcrop; radio link quality for every station.
- Scene triggers: rain started, rain stopped, frost alert (threshold set in the configuration) and station offline (no measure for 2 hours).
- Scene action "Refresh a Sencrop station", which hands the latest values to the next actions of the scene.
- Dashboard widget "Sencrop station": live tiles, 24-hour chart, state, last measure, radio link and a refresh button.
- Documentation in English, French, German and Spanish, and a cover image.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version (0.16.1, already the one of the template).

### Removed

- The demonstration devices, the Open-Meteo example and their manifest entries, tests and documentation.

[Unreleased]: https://github.com/prohand/gladys-sencrop/compare/v1.1.2...HEAD
[1.1.2]: https://github.com/prohand/gladys-sencrop/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/prohand/gladys-sencrop/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-sencrop/releases/tag/v1.1.0
