const config = require("../config");
const verificaciones = require("../services/verificaciones");

module.exports = {
  name: "verificar",
  aliases: ["verificacion", "verificaciones"],

  async execute(message, args = []) {
    if (!config.verificationEnabled) {
      await message
        .reply({
          content: "La verificación está desactivada.",
          allowedMentions: { parse: [] }
        })
        .catch(() => {});
      return;
    }

    const action = String(args[0] ?? "abrir").toLowerCase();
    if (action === "abrir" || action === "iniciar") {
      await verificaciones.openTicket(message);
      return;
    }
    if (action === "aceptar" || action === "aprobar") {
      await verificaciones.acceptTicket(message);
      return;
    }
    if (action === "rechazar") {
      await verificaciones.rejectTicket(message);
      return;
    }
    if (action === "cancelar") {
      await verificaciones.cancelTicket(message);
      return;
    }

    await message
      .reply({
        content:
          `Uso: \`${config.prefix}verificar\` para abrir una solicitud, o ` +
          `\`${config.prefix}verificacion aceptar|rechazar|cancelar\` dentro del ticket.`,
        allowedMentions: { parse: [] }
      })
      .catch(() => {});
  }
};