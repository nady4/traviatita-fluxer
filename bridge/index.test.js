const { EventEmitter } = require("node:events");
const test = require("node:test");
const { Events } = require("discord.js");
const { waitForDiscordReady } = require("./index");

test("bridge readiness resolves on discord.js clientReady", async () => {
  const client = new EventEmitter();
  const ready = waitForDiscordReady(client, 1000);

  client.emit(Events.ClientReady);

  await ready;
});