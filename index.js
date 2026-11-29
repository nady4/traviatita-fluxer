const { Client, Events } = require("@fluxerjs/core");
const config = require("./config");
const { loadEvents } = require("./handlers/loadEvents");
const { startRenderKeepAlive } = require("./utils/renderKeepAlive");

async function main() {
  const keepAlive = startRenderKeepAlive();
  const client = await Client.fromDiscovery("https://fluxer.app");
  let bridge;

  client.on(Events.Error, (err) => {
    console.error("⚠️ [gateway] error:", err.message);
  });

  client.on(Events.ShardError, (_shardId, err) => {
    console.error("⚠️ [gateway] error de shard:", err.message);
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

  loadEvents(client);

  try {
    await client.login(config.token);
  } catch (err) {
    console.error("⚠️ no pude conectar:", err.message);
    process.exit(1);
  }

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      console.log(`\n${signal} recibido, cerrando...`);
      Promise.allSettled([
        bridge?.destroy(),
        Promise.resolve(client.destroy()),
        keepAlive?.close()
      ]).finally(() => process.exit(0));
    });
  }

  try {
    if (process.env.DISCORD_TOKEN) {
      const { startBridge } = require("./bridge");
      bridge = await startBridge({
        fluxerClient: client,
        fluxerToken: config.token
      });
    } else {
      console.warn(
        "⚠️ [bridge] no iniciado: define DISCORD_TOKEN para activar el bridge."
      );
    }
  } catch (err) {
    console.error("⚠️ no pude iniciar:", err.stack ?? err.message);
    await Promise.allSettled([
      bridge?.destroy(),
      Promise.resolve(client.destroy())
    ]);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("⚠️ no pude iniciar:", err.stack ?? err.message);
  process.exit(1);
});
