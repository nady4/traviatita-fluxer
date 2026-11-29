const { Events } = require("@fluxerjs/core");
const config = require("../config");
const miembros = require("../services/miembros");
const travestir = require("../services/travestir");
const autoroles = require("../services/autoroles");
const logs = require("../services/logs");
const spam = require("../services/spam");

module.exports = {
  name: Events.Ready,
  once: true,

  async execute(client) {
    console.log(`${client.user?.username ?? "traviatita"} conectada 🫪`);

    await config.resolveGuildConfig(client);

    miembros.start(client);
    travestir.start(client);
    autoroles.start(client);
    logs.start(client);
    spam.start(client);
  }
};
