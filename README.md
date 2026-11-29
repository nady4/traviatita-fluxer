# 🏳️‍⚧️ Traviatita para Fluxer

Bot de Fluxer para la comunidad Traviata, con módulos de autoasignación de roles, registros de actividad, antispam y otras herramientas. Los avisos de stock se publican desde Discord y llegan a Fluxer mediante el bridge, sin sondeos duplicados. [Abrir la invitación de Fluxer](https://fluxer.gg/D8c6SGkH).

## 📋 Requisitos

- Node.js `>=22.13.0`.
- Un bot de Fluxer y su token de aplicación.
- Permisos para leer y enviar mensajes en los canales configurados, gestionar roles y moderar mensajes. El rol del bot debe estar por encima de los roles que administra.
- Para crear el ZIP localmente: el comando `zip` disponible en el sistema.

## 🚀 Instalación local

```bash
npm ci
cp .env.example .env
# Configurá TOKEN y, si querés fijar el servidor, GUILD_ID.
npm start
```

Para desarrollo con recarga automática, ejecutá `npm run dev`. Para correr las pruebas: `npm test`.

## ☁️ Despliegue en Discloud

El proyecto incluye `discloud.config` para ejecutarse como bot con `npm start`.

1. Desde la raíz del proyecto, ejecutá `npm run package`.
2. Subí `traviatita-fluxer.zip` desde **Applications → Upload** en el panel de Discloud.
3. En las variables de entorno de la aplicación, configurá al menos `TOKEN`. No subas el archivo `.env` ni pegues el token en el repositorio.
4. Revisá los logs del despliegue y confirmá que el bot conecte al servidor.

El empaquetador omite `.git`, `node_modules`, archivos `.env` y los JSON de estado generados; conserva `data/autoroles.json`, que contiene los identificadores de los mensajes de roles. No incluyas información privada en otros archivos del proyecto.

## 🔐 Variables de entorno

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `TOKEN` | Sí | Token del bot de Fluxer. |
| `GUILD_ID` | No | ID del servidor; si se omite, se usa el primer servidor disponible. |
| `STATE_DIR` | No | Directorio para los archivos JSON de estado; por defecto se usa `data/`. No cambia la ubicación de `data/autoroles.json`. |
| `TWEET_USER_ID` | No | Usuario que recibe por DM el enlace de publicación en X. |
| `TWEET_CHECK_MINUTES` | No | Frecuencia de comprobación de publicaciones pendientes; por defecto `5`. |
| `PREFIX` | No | Prefijo de los comandos de texto; por defecto `!`. |
| `VERIFICATION_ENABLED` | No | Activa el flujo de verificación por tickets con el valor `true`; por defecto está desactivado. |

Las variables opcionales están documentadas en `.env.example`. Para el bot principal, el punto de entrada es `index.js` (`npm start`).

## 🧩 Funciones y comandos

El proyecto incluye roles por reacción, logs de mensajes/miembros/voz, antispam, recordatorios, seguimiento de miembros y utilidades de comunidad. Fluxer no consulta Otokonoko ni Astrovials ni genera resúmenes locales de stock; esas publicaciones se gestionan en Discord y se replican mediante el bridge.

El prefijo predeterminado es `!`. El comando de verificación es `!verificar`; el sistema de tickets debe activarse con `VERIFICATION_ENABLED=true`. Los identificadores de roles, canales y grupos de autoasignación se configuran en `config/ids.json`.

El puente Discord ↔ Fluxer es opcional y se inicia por separado con `npm run bridge`; no se inicia junto al bot principal. Requiere `DISCORD_TOKEN`, `DISCORD_GUILD_ID` y `FLUXER_GUILD_ID`, además del token de Fluxer (`FLUXER_TOKEN` o `TOKEN`). Consultá `.env.example` para sus opciones.

## 💾 Estado y persistencia

Los módulos guardan estado en archivos JSON. `STATE_DIR` permite ubicar la mayoría de esos archivos en un directorio persistente; `data/autoroles.json` es la excepción. Conservá copias de seguridad y verificá la política de persistencia del hosting antes de depender de los datos locales.

## 🗂️ Estructura

```text
index.js          Inicio del bot Fluxer
bridge/           Puente opcional Discord ↔ Fluxer
commands/         Comandos de texto
config/           Configuración de roles y canales
data/             Identificadores de mensajes y estado local
events/           Eventos de Fluxer
services/         Funcionalidades del bot
scripts/package.js Generador del ZIP de Discloud
```