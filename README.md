# 🏳️‍⚧️ Traviatita para Fluxer

Bot de Fluxer para la comunidad Traviata, con autoasignación de roles, seguimiento de actividad, antispam y puente con Discord. [Abrir la invitación de Fluxer](https://fluxer.gg/D8c6SGkH).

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

El proyecto usa el `Dockerfile` de Discloud con Node.js 22 y arranca el bot principal junto con el bridge desde una sola aplicación. El bridge reutiliza la conexión Fluxer del bot principal.

1. Desde la raíz del proyecto, ejecutá `npm run package`.
2. Subí `traviatita-fluxer.zip` desde **Applications → Upload** en el panel de Discloud.
3. En las variables de entorno de la aplicación, configurá `TOKEN`, `DISCORD_TOKEN`, `DISCORD_GUILD_ID` y `FLUXER_GUILD_ID`. No subas el archivo `.env` ni pegues los tokens en el repositorio. Usa el mismo bot de Fluxer para las funciones del bot y el bridge; deja `FLUXER_TOKEN` vacío.
4. Revisá los logs y confirma que aparezcan el inicio del bot y `✅ Bridge activo. Esperando mensajes nuevos…`.

La configuración solicita 100 MB, el límite anunciado para Free. Compartir la conexión de Fluxer reduce el consumo, pero no garantiza que ambos clientes quepan en esa RAM: si Discloud termina el proceso por memoria, hará falta más RAM o ejecutar el bridge en otro alojamiento.

El empaquetador omite `.git`, `node_modules`, archivos `.env` y los JSON de estado generados; conserva `data/autoroles.json`, que contiene los identificadores de los mensajes de roles. No incluyas información privada en otros archivos del proyecto.

## ☁️ Despliegue en Render

En un web service de Render, el proceso expone `GET /health` en el puerto `PORT` y se consulta a sí mismo cada 30 segundos usando `RENDER_EXTERNAL_URL`. Render Free puede suspender servicios web inactivos; el keep-alive depende de que Render entregue esas solicitudes entrantes y no aplica a background workers. Si el servicio usa otro dominio público propio, se puede definir `SELF_PING_URL`.

## 🔐 Variables de entorno

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `TOKEN` | Sí | Token del bot de Fluxer, compartido por el bot principal y el bridge. |
| `GUILD_ID` | No | ID del servidor; si se omite, se usa el primer servidor disponible. |
| `DISCORD_TOKEN` | Para el bridge | Token del bot de Discord. Al configurarlo, `npm start` inicia también el bridge. |
| `DISCORD_GUILD_ID` | Para el bridge | ID del servidor de Discord que se espeja. |
| `FLUXER_GUILD_ID` | Para el bridge | ID del servidor de Fluxer que se espeja. |
| `SELF_PING_URL` | No | URL pública propia que reemplaza `RENDER_EXTERNAL_URL` para el keep-alive de Render. |

`GUILD_ID` y `FLUXER_GUILD_ID` normalmente tendrán el mismo ID si el bot principal y el bridge usan el mismo servidor de Fluxer.

## 🧩 Funciones y comandos

El proyecto incluye roles por reacción, asignación automática de rol al ingresar, avisos de entrada/salida, logs de actividad y antispam. No implementa comandos de Discord en Fluxer: el bridge solo replica mensajes, ediciones y borrados; los mensajes replicados no ejecutan comandos.

No hay comandos de texto disponibles en Fluxer actualmente. La verificación por tickets y los chequeos/resúmenes de stock no forman parte de este bot. Los identificadores de roles, canales y grupos de autoasignación se configuran en `config/ids.json`.

El bridge excluye `roles`, `verificacion` y los canales `verificacion-*` por defecto. El canal de roles mantiene sus mensajes de autoasignación de forma independiente en cada plataforma, por lo que no se replica entre Discord y Fluxer.

El puente Discord ↔ Fluxer se inicia junto con el bot principal cuando existe `DISCORD_TOKEN`. Requiere también `DISCORD_GUILD_ID` y `FLUXER_GUILD_ID`; ambos componentes comparten la conexión autenticada con `TOKEN`. `npm run bridge` sigue disponible para ejecutar el bridge de forma independiente en desarrollo.

## 💾 Estado y persistencia

El proyecto guarda los IDs de los mensajes de autoasignación en `data/autoroles.json`. Ese archivo se incluye en el ZIP; al iniciar, el bot busca los menús ya publicados y reconcilia los IDs, aunque el hosting restaure una copia antigua, para no crear mensajes duplicados.

## 🗂️ Estructura

```text
index.js          Inicio del bot Fluxer
bridge/           Puente Discord ↔ Fluxer
config/           Configuración de roles y canales
data/             Identificadores de mensajes y estado local
events/           Eventos de Fluxer
services/         Funcionalidades del bot
scripts/package.js Generador del ZIP de Discloud
```