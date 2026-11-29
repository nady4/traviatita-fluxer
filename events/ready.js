const { Events } = require("@fluxerjs/core");
const config = require("../config");
const otokonoko = require("../services/otokonoko");
const astrovials = require("../services/astrovials");
const resumenes = require("../services/resumenes");
const hormonas = require("../services/hormonas");
const miembros = require("../services/miembros");
const travestir = require("../services/travestir");
const verificar = require("../services/verificar");
const verificaciones = require("../services/verificaciones");
const tweets = require("../services/tweets");
const autoroles = require("../services/autoroles");
const logs = require("../services/logs");
const spam = require("../services/spam");

module.exports = {
  name: Events.Ready,
  once: true,

  async execute(client) {
    console.log(
      `${client.user?.username ?? "traviatita"} conectada 🫪 (prefijo ${config.prefix})`
    );

    await config.resolveGuildConfig(client);

    otokonoko.start(client);
    astrovials.start(client);
    resumenes.start(client);
    hormonas.start(client);
    miembros.start(client);
    travestir.start(client);
    if (config.verificationEnabled) {
      verificar.start(client);
      verificaciones.start(client);
    }
    tweets.start(client);
    autoroles.start(client);
    logs.start(client);
    spam.start(client);
  }
};
