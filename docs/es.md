# Sencrop

Lleva a Gladys las medidas de sus estaciones agrometeorológicas [Sencrop](https://sencrop.com): el pluviómetro **Raincrop** (lluvia, temperatura, humedad) y el anemómetro **Windcrop** (velocidad del viento, ráfagas, dirección).

> Integración no oficial. Se conecta a la nube de Sencrop igual que la app de Sencrop, algo que Sencrop no documenta: un cambio por su parte puede romperla.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **Sencrop** y haga clic en **Instalar**.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

Abra la pestaña **Configuración** de la integración:

| Campo                           | Descripción                                                                                                     |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Correo electrónico, Contraseña  | Los que usa en la app Sencrop.                                                                                  |
| Intervalo de actualización (s)  | Frecuencia de lectura de cada estación: de 300 s (5 min) a 3600 s. Las estaciones envían datos cada 10–15 min.  |
| Umbral de alerta de helada (°C) | Temperatura a partir de la cual (o por debajo) se activa el disparador **Alerta de helada** (0 °C por defecto). |

Guarde y haga clic en **Probar la conexión con Sencrop**: la integración indica cuántas estaciones ve su cuenta. El estado de conexión de la integración señala una contraseña rechazada o un Sencrop inaccesible.

Abra luego la pestaña **Descubrimiento** y añada las estaciones que quiera. Su cuenta también puede ver estaciones vecinas compartidas por la red Sencrop: llevan el nombre de su modelo y su número (por ejemplo _Raincrop 1003_).

## Dispositivos

Cada estación se convierte en un dispositivo de Gladys. Sus funciones dependen de lo que mide:

| Función                                                   | Estaciones | Unidad | Notas                                         |
| --------------------------------------------------------- | ---------- | ------ | --------------------------------------------- |
| Temperatura, Temperatura de bulbo húmedo                  | Raincrop   | °C     |                                               |
| Punto de rocío                                            | Raincrop   | °C     | calculado (fórmula de Magnus)                 |
| Temperatura mínima / máxima de hoy                        | Raincrop   | °C     | desde la medianoche local                     |
| Humedad                                                   | Raincrop   | %      |                                               |
| Lluvia (última medida)                                    | Raincrop   | mm     | la última medida de 15 minutos                |
| Lluvia de hoy, de las últimas 24 h, de los últimos 7 días | Raincrop   | mm     | 7 días = hoy y los 6 días anteriores          |
| Velocidad del viento, Ráfaga                              | Windcrop   | km/h   |                                               |
| Dirección del viento                                      | Windcrop   | °      | 0 = Norte                                     |
| Calidad del enlace                                        | todas      | 0–4    | radio: 4 excelente, 3 buena, 2 media, 1 débil |

Cuando una estación no ha enviado nada desde hace **2 horas**, sus medidas dejan de actualizarse (conservan su última fecha) y se activa el disparador **Estación desconectada**.

## Escenas y paneles

### Disparadores de escena

| Disparador                | Cuándo                                                                            | Variables                                                        |
| ------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **Empieza a llover**      | un pluviómetro vuelve a medir lluvia tras al menos una hora sin ella              | nombre de la estación, lluvia de la última hora, lluvia de hoy   |
| **Deja de llover**        | un pluviómetro no ha medido lluvia durante una hora tras un chaparrón             | nombre de la estación, lluvia de hoy, lluvia de las últimas 24 h |
| **Alerta de helada**      | una estación mide el umbral de helada o menos (se rearma 1 °C por encima)         | nombre de la estación, temperatura, umbral                       |
| **Estación desconectada** | una estación no ha enviado ninguna medida desde hace 2 horas (pila, radio, robo…) | nombre de la estación, fecha de la última medida                 |

Cada disparador puede limitarse a una estación. Reiniciar la integración nunca repite una alerta. Para un umbral sobre un valor (lluvia en 7 días, viento por encima de 50 km/h…), use el disparador estándar de dispositivo de Gladys sobre la función de la estación.

### Acción de escena

**Actualizar una estación Sencrop** lee una estación ahora mismo, actualiza sus funciones y pasa sus valores a las acciones siguientes: en línea, temperatura, humedad, lluvia de hoy / 24 h / 7 días, velocidad del viento y ráfaga, fecha de la última medida. Ejemplo: _cada día a las 6:00, actualizar el Raincrop del jardín y regar solo si la «lluvia de las últimas 24 h» es inferior a 2 mm_.

### Widget del panel

El widget **Estación Sencrop** muestra una estación (elegida en los ajustes del widget): mosaicos en directo de sus medidas principales, una curva de 24 h (temperatura o viento), su estado, su última medida y su enlace radio, y un botón **Actualizar**.

## Limitaciones

- Los datos vienen de la nube de Sencrop: las estaciones no son accesibles en local y se necesita conexión a Internet.
- Sin previsiones ni alertas de Sencrop (helada, modelos de enfermedades…): solo las medidas de las estaciones.
- El nivel de la pila no se muestra: Sencrop solo lo da como tensión bruta.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-sencrop/issues).
