const {
  Client: DiscordClient,
  Events: DiscordEvents,
  GatewayIntentBits,
  Options,
  Partials
} = require("discord.js");
const {
  Client: FluxerClient,
  Events: FluxerEvents
} = require("@fluxerjs/core");
const config = require("./config");
const { buildMapping } = require("./mapping");
const { Mirror } = require("./mirror");
const { QueueManager } = require("./queues");
const { WebhookStore, MessageStore } = require("./state");
const { WebhookManager } = require("./webhooks");

function createDiscordClient() {
  return new DiscordClient({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent
    ],
    partials: [Partials.Message, Partials.Channel],
    makeCache: Options.cacheWithLimits({
      ...Options.DefaultMakeCacheSettings,
      GuildMemberManager: 100
    })
  });
}

function waitForReady(client, readyEvent, timeoutMs = 15000) {
  if (client.user) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const onReady = () => {
      clearTimeout(timer);
      client.off(readyEvent, onReady);
      resolve();
    };

    const timer = setTimeout(() => {
      client.off(readyEvent, onReady);
      reject(new Error("tiempo de espera agotado esperando ready"));
    }, timeoutMs);
    timer.unref?.();

    client.once(readyEvent, onReady);
  });
}

function waitForDiscordReady(client, timeoutMs = 15000) {
  return waitForReady(client, DiscordEvents.ClientReady, timeoutMs);
}

async function startBridge({ fluxerClient, fluxerToken }) {
  if (config.fluxerToken !== fluxerToken) {
    throw new Error(
      "El bridge y el bot principal deben usar el mismo token de Fluxer (TOKEN)."
    );
  }

  const discordClient = createDiscordClient();

  discordClient.on(DiscordEvents.Error, (err) => {
    console.error("⚠️ [discord] error:", err.message);
  });

  try {
    const discordReady = waitForDiscordReady(discordClient);
    await Promise.all([
      waitForReady(fluxerClient, FluxerEvents.Ready),
      discordClient.login(config.discordToken),
      discordReady
    ]);
  } catch (err) {
    console.error("⚠️ no pude conectar:", err.message);
    await Promise.resolve(discordClient.destroy());
    throw err;
  }

  const discordGuild = await discordClient.guilds.fetch(
    config.discordGuildId
  );
  const fluxerGuild = await fluxerClient.guilds.resolve(
    config.fluxerGuildId
  );

  const mapping = await buildMapping({
    discordGuild,
    fluxerGuild,
    config,
    createMissing: true
  });

  console.log(
    `🤖 Discord: ${discordClient.user?.tag ?? "?"} | Fluxer: ${
      fluxerClient.user?.username ?? "?"
    }`
  );
  console.log(
    `🔗 Canales vinculados: ${mapping.matched.length} (${mapping.created.length} creados)`
  );

  if (mapping.created.length) {
    console.log(
      `🆕 Creados en Fluxer: ${mapping.created
        .map(({ fluxerChannel }) => `${fluxerChannel.name} (${fluxerChannel.id})`)
        .join(", ")}`
    );
  }

  if (mapping.missing.length) {
    console.log(
      `⚠️ Sin par en Fluxer: ${mapping.missing
        .map(
          ({ discordChannel, reason }) =>
            `#${discordChannel.name} (${reason})`
        )
        .join(", ")}`
    );
  }

  if (mapping.fluxerOnly.length) {
    console.log(
      `ℹ️ Solo en Fluxer: ${mapping.fluxerOnly
        .map((channel) => `#${channel.name}`)
        .join(", ")}`
    );
  }

  const webhookStore = new WebhookStore(config.webhooksFile);
  const messageStore = new MessageStore(
    config.messagesFile,
    config.messageMaxAgeMs
  );
  const pruneTimer = messageStore.startPruning(config.messageMaxAgeMs);

  const queues = new QueueManager();
  const webhooks = new WebhookManager({
    discordClient,
    fluxerClient,
    store: webhookStore,
    webhookName: config.webhookName,
    debug: config.debug
  });

  const mirror = new Mirror({
    discordClient,
    fluxerClient,
    discordGuild,
    fluxerGuild,
    mapping,
    webhooks,
    queues,
    messageStore,
    config
  });

  mirror.start();
  console.log("✅ Bridge activo. Esperando mensajes nuevos…");

  return {
    destroy: () => {
      clearInterval(pruneTimer);
      return Promise.resolve(discordClient.destroy());
    }
  };
}

async function main() {
  const fluxerClient = await FluxerClient.fromDiscovery("https://fluxer.app");
  let bridge;

  fluxerClient.on(FluxerEvents.Error, (err) => {
    console.error("⚠️ [fluxer] error:", err.message);
  });

  process.on("unhandledRejection", (reason) => {
    console.error(
      "⚠️ [proceso] rechazo de promesa no manejado:",
      reason instanceof Error ? reason.message : reason
    );
  });

  process.on("uncaughtException", (err) => {
    console.error(
      "⚠️ [proceso] excepción no capturada:",
      err.stack ?? err.message
    );
  });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n${signal} recibido, cerrando…`);
    await Promise.allSettled([
      bridge?.destroy(),
      fluxerClient.destroy()
    ]);
    process.exit(0);
  };

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => shutdown(signal));
  }

  try {
    await fluxerClient.login(config.fluxerToken);
    bridge = await startBridge({
      fluxerClient,
      fluxerToken: config.fluxerToken
    });
  } catch (err) {
    console.error("⚠️ no pude iniciar el bridge:", err.stack ?? err.message);
    await Promise.allSettled([
      bridge?.destroy(),
      fluxerClient.destroy()
    ]);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { createDiscordClient, startBridge, waitForDiscordReady };
