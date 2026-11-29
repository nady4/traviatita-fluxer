const path = require("path");
const { loadModules } = require("./loadModules");

function loadCommands() {
  const commands = new Map();
  const dir = path.join(__dirname, "..", "commands");
  const loaded = loadModules(
    dir,
    (command) => command.name && typeof command.execute === "function",
    "Comando"
  );

  for (const command of loaded) {
    commands.set(command.name, command);
    for (const alias of command.aliases ?? []) {
      commands.set(alias, command);
    }
  }

  return commands;
}

module.exports = { loadCommands };
