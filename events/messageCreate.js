const { Events } = require("@fluxerjs/core");
const config = require("../config");
const { parseArgs } = require("../utils/command");
const { isSystemMessage } = require("../utils/fluxer");

module.exports = {
  name: Events.MessageCreate,

  async execute(client, message) {
    if (!message?.author || message.author.bot) return;
    if (isSystemMessage(message)) return;
    if (!message.content?.startsWith(config.prefix)) return;

    const { name, args, raw } = parseArgs(
      message.content,
      config.prefix.length
    );
    if (!name) return;

    const command = client.commands.get(name);
    if (!command) return;

    try {
      await command.execute(message, args, raw);
    } catch (err) {
      console.error(
        `⚠️ [comando] ${name}:`,
        err.stack ?? err.message
      );

      await message
        .reply({
          content: "Ocurrió un error procesando el comando.",
          allowedMentions: { parse: [] }
        })
        .catch(() => {});
    }
  }
};
