# Sencrop

Affiche dans Gladys les mesures de vos stations agro-météo [Sencrop](https://sencrop.com) : le pluviomètre **Raincrop** (pluie, température, humidité) et l'anémomètre **Windcrop** (vitesse du vent, rafales, direction).

> Intégration non officielle. Elle se connecte au cloud Sencrop de la même façon que l'appli Sencrop, ce que Sencrop ne documente pas : un changement de leur côté peut la casser.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Sencrop** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Configuration

Ouvrez l'onglet **Configuration** de l'intégration :

| Champ                              | Description                                                                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| E-mail, Mot de passe               | Ceux que vous utilisez dans l'appli Sencrop.                                                                                    |
| Intervalle de rafraîchissement (s) | Fréquence de lecture de chaque station : de 300 s (5 min) à 3600 s. Les stations envoient leurs mesures toutes les 10 à 15 min. |
| Seuil d'alerte gel (°C)            | Température à partir de laquelle (ou en dessous) le déclencheur **Alerte gel** se déclenche (0 °C par défaut).                  |

Enregistrez, puis cliquez sur **Tester la connexion Sencrop** : l'intégration indique combien de stations votre compte voit. L'état de connexion de l'intégration signale un mot de passe refusé ou un Sencrop injoignable.

Ouvrez ensuite l'onglet **Découverte** et ajoutez les stations voulues. Votre compte peut aussi voir des stations voisines partagées par le réseau Sencrop : elles portent le nom de leur modèle et leur numéro (par exemple _Raincrop 1003_).

## Appareils

Chaque station devient un appareil Gladys. Ses fonctionnalités dépendent de ce qu'elle mesure :

| Fonctionnalité                                          | Stations | Unité | Remarques                                                  |
| ------------------------------------------------------- | -------- | ----- | ---------------------------------------------------------- |
| Température, Température humide                         | Raincrop | °C    |                                                            |
| Point de rosée                                          | Raincrop | °C    | calculé (formule de Magnus)                                |
| Température minimale / maximale du jour                 | Raincrop | °C    | depuis minuit, heure locale                                |
| Humidité                                                | Raincrop | %     |                                                            |
| Pluie (dernière mesure)                                 | Raincrop | mm    | la dernière mesure sur 15 minutes                          |
| Pluie du jour, des dernières 24 h, des 7 derniers jours | Raincrop | mm    | 7 jours = aujourd'hui et les 6 jours précédents            |
| Vitesse du vent, Rafale                                 | Windcrop | km/h  |                                                            |
| Direction du vent                                       | Windcrop | °     | 0 = Nord                                                   |
| Qualité de liaison                                      | toutes   | 0–4   | liaison radio : 4 excellente, 3 bonne, 2 moyenne, 1 faible |

Quand une station n'a rien envoyé depuis **2 heures**, ses mesures ne sont plus mises à jour (elles gardent leur dernière date) et le déclencheur **Station hors ligne** se déclenche.

## Scènes et tableaux de bord

### Déclencheurs de scène

| Déclencheur            | Quand                                                                     | Variables                                                    |
| ---------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **Début de pluie**     | un pluviomètre mesure à nouveau de la pluie après au moins une heure sans | nom de la station, pluie de la dernière heure, pluie du jour |
| **Fin de pluie**       | un pluviomètre n'a mesuré aucune pluie pendant une heure après une averse | nom de la station, pluie du jour, pluie des dernières 24 h   |
| **Alerte gel**         | une station mesure le seuil de gel ou moins (réarmé 1 °C au-dessus)       | nom de la station, température, seuil                        |
| **Station hors ligne** | une station n'a envoyé aucune mesure depuis 2 heures (pile, radio, vol…)  | nom de la station, date de la dernière mesure                |

Chaque déclencheur peut être limité à une station. Redémarrer l'intégration ne rejoue jamais une alerte. Pour un seuil sur une valeur (pluie sur 7 jours, vent au-dessus de 50 km/h…), utilisez le déclencheur standard de Gladys sur la fonctionnalité de la station.

### Action de scène

**Rafraîchir une station Sencrop** lit tout de suite une station, met à jour ses fonctionnalités et passe ses valeurs aux actions suivantes : en ligne, température, humidité, pluie du jour / 24 h / 7 jours, vitesse du vent et rafale, date de la dernière mesure. Exemple : _chaque jour à 6 h, rafraîchir le Raincrop du jardin, puis lancer l'arrosage seulement si « pluie des dernières 24 h » est sous 2 mm_.

### Widget de tableau de bord

Le widget **Station Sencrop** affiche une station (choisie dans les réglages du widget) : les tuiles en direct de ses principales mesures, une courbe sur 24 h (température ou vent), son état, sa dernière mesure et sa liaison radio, et un bouton **Rafraîchir**.

## Limites

- Les données viennent du cloud Sencrop : les stations ne sont pas joignables en local, une connexion Internet est nécessaire.
- Pas de prévisions ni d'alertes Sencrop (gel, modèles de maladies…) : seulement les mesures des stations.
- Le niveau de pile n'est pas exposé : Sencrop ne le donne que sous forme de tension brute.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-sencrop/issues).
