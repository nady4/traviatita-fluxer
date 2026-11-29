const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const test = require("node:test");
const { ChannelType, Events } = require("discord.js");
const { waitForDiscordReady } = require("./index");
const config = require("./config");
const { buildMapping } = require("./mapping");

test("bridge readiness resolves on discord.js clientReady", async () => {
  const client = new EventEmitter();
  const ready = waitForDiscordReady(client, 1000);

  client.emit(Events.ClientReady);

  await ready;
});

test("channels without Fluxer counterparts are excluded from mapping", async () => {
  const excludedNames = [
    "💀．shit．armanda．says",
    "🕹️．juegos",
    "🔔．alertas﹒diy"
  ];
  const channels = new Map(
    excludedNames.map((name, index) => [
      String(index),
      {
        id: String(index),
        name,
        type: ChannelType.GuildText,
        parentId: null
      }
    ])
  );
  const mapping = await buildMapping({
    discordGuild: { channels: { fetch: async () => channels } },
    fluxerGuild: { fetchChannels: async () => [] },
    config,
    createMissing: true
  });

  assert.deepEqual(mapping.missing, []);
  assert.deepEqual(mapping.matched, []);
});