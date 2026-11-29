const { Client, Events } = require("@fluxerjs/core");
const config = require("./config");
const { loadCommands } = require("./handlers/loadCommands");
const { loadEvents } = require("./handlers/loadEvents");

async function main() {
  const client = await Client.fromDiscovery("https://fluxer.app");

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

  client.commands = loadCommands();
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
      client.destroy().finally(() => process.exit(0));
    });
  }
}

main().catch((err) => {
  console.error("⚠️ no pude iniciar:", err.stack ?? err.message);
  process.exit(1);
});
