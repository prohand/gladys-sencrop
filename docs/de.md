# Sencrop

Bringt die Messwerte Ihrer [Sencrop](https://sencrop.com)-Agrarwetterstationen in Gladys: den Regenmesser **Raincrop** (Regen, Temperatur, Luftfeuchtigkeit) und das Anemometer **Windcrop** (Windgeschwindigkeit, Böen, Richtung).

> Inoffizielle Integration. Sie meldet sich wie die Sencrop-App bei der Sencrop-Cloud an, was Sencrop nicht dokumentiert: Eine Änderung auf ihrer Seite kann sie unterbrechen.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suchen Sie **Sencrop** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

Öffnen Sie den Tab **Konfiguration** der Integration:

| Feld                         | Beschreibung                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------- |
| E-Mail, Passwort             | Die Zugangsdaten der Sencrop-App.                                                                  |
| Aktualisierungsintervall (s) | Wie oft jede Station gelesen wird: 300 s (5 Min.) bis 3600 s. Die Stationen melden alle 10–15 Min. |
| Frostwarnschwelle (°C)       | Temperatur, bei der (oder darunter) der Szenenauslöser **Frostwarnung** auslöst (Standard 0 °C).   |

Speichern Sie und klicken Sie auf **Sencrop-Verbindung testen**: Die Integration zeigt, wie viele Stationen Ihr Konto sieht. Der Verbindungsstatus der Integration meldet ein abgelehntes Passwort oder ein nicht erreichbares Sencrop.

Öffnen Sie dann den Tab **Erkennung** und fügen Sie die gewünschten Stationen hinzu. Ihr Konto kann auch benachbarte, über das Sencrop-Netz geteilte Stationen sehen: Sie tragen den Namen ihres Modells und ihre Nummer (zum Beispiel _Raincrop 1003_).

## Geräte

Jede Station wird ein Gladys-Gerät. Ihre Funktionen hängen davon ab, was sie misst:

| Funktion                                   | Stationen | Einheit | Hinweise                                          |
| ------------------------------------------ | --------- | ------- | ------------------------------------------------- |
| Temperatur, Feuchttemperatur               | Raincrop  | °C      |                                                   |
| Taupunkt                                   | Raincrop  | °C      | berechnet (Magnus-Formel)                         |
| Minimale / maximale Temperatur heute       | Raincrop  | °C      | seit Mitternacht Ortszeit                         |
| Luftfeuchtigkeit                           | Raincrop  | %       |                                                   |
| Regen (letzte Messung)                     | Raincrop  | mm      | die letzte 15-Minuten-Messung                     |
| Regen heute, letzte 24 Std., letzte 7 Tage | Raincrop  | mm      | 7 Tage = heute und die 6 Tage davor               |
| Windgeschwindigkeit, Windböe               | Windcrop  | km/h    |                                                   |
| Windrichtung                               | Windcrop  | °       | 0 = Norden                                        |
| Verbindungsqualität                        | alle      | 0–4     | Funk: 4 ausgezeichnet, 3 gut, 2 mittel, 1 schwach |

Hat eine Station **2 Stunden** lang nichts gesendet, werden ihre Messwerte nicht mehr aktualisiert (sie behalten ihr letztes Datum) und der Auslöser **Station offline** löst aus.

## Szenen und Dashboards

### Szenenauslöser

| Auslöser                | Wann                                                                                | Variablen                                                |
| ----------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------- |
| **Regen hat begonnen**  | ein Regenmesser misst wieder Regen nach mindestens einer Stunde ohne                | Name der Station, Regen der letzten Stunde, Regen heute  |
| **Regen hat aufgehört** | ein Regenmesser hat nach einem Schauer eine Stunde lang keinen Regen gemessen       | Name der Station, Regen heute, Regen der letzten 24 Std. |
| **Frostwarnung**        | eine Station misst die Frostschwelle oder weniger (1 °C darüber wieder scharf)      | Name der Station, Temperatur, Schwelle                   |
| **Station offline**     | eine Station hat seit 2 Stunden keine Messung gesendet (Batterie, Funk, Diebstahl…) | Name der Station, Datum der letzten Messung              |

Jeder Auslöser kann auf eine Station beschränkt werden. Ein Neustart der Integration wiederholt nie eine Warnung. Für eine Schwelle auf einem Wert (Regen über 7 Tage, Wind über 50 km/h…) nutzen Sie den Standard-Geräteauslöser von Gladys auf der Funktion der Station.

### Szenenaktion

**Sencrop-Station aktualisieren** liest eine Station sofort, aktualisiert ihre Funktionen und gibt ihre Werte an die nächsten Aktionen weiter: online, Temperatur, Luftfeuchtigkeit, Regen heute / 24 Std. / 7 Tage, Windgeschwindigkeit und Böe, Datum der letzten Messung. Beispiel: _jeden Tag um 6:00 den Raincrop im Garten aktualisieren und nur bewässern, wenn „Regen der letzten 24 Std.“ unter 2 mm liegt_.

### Dashboard-Widget

Das Widget **Sencrop-Station** zeigt eine Station (in den Widget-Einstellungen gewählt): Live-Kacheln ihrer wichtigsten Messwerte, eine 24-Stunden-Kurve (Temperatur oder Wind), ihren Zustand, die letzte Messung und die Funkverbindung sowie einen Knopf **Aktualisieren**.

## Einschränkungen

- Die Daten kommen aus der Sencrop-Cloud: Die Stationen sind lokal nicht erreichbar, eine Internetverbindung ist nötig.
- Keine Vorhersagen und keine Sencrop-Warnungen (Frost, Krankheitsmodelle…): nur die Messwerte der Stationen.
- Der Batteriestand wird nicht angezeigt: Sencrop liefert ihn nur als rohe Spannung.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Forum der Gladys-Community](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-sencrop/issues).
