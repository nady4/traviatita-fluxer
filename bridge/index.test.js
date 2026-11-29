const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const test = require("node:test");
process.env.DISCORD_TOKEN ||= "test-discord-token";
process.env.DISCORD_GUILD_ID ||= "test-discord-guild";
process.env.FLUXER_GUILD_ID ||= "test-fluxer-guild";
process.env.TOKEN ||= "test-fluxer-token";
const { ChannelType, Events, GatewayIntentBits } = require("discord.js");
const { ChannelType: FluxerChannelType } = require("@fluxerjs/core");
const { createDiscordClient, waitForDiscordReady } = require("./index");
const config = require("./config");
const { buildMapping, isExcluded } = require("./mapping");

test("bridge readiness resolves on discord.js clientReady", async () => {
  const client = new EventEmitter();
  const ready = waitForDiscordReady(client, 1000);

  client.emit(Events.ClientReady);

  await ready;
});

test("Discord member cache is bounded while member intent stays enabled", () => {
  const client = createDiscordClient();
  const makeCache = client.options.makeCache;
  const memberCache = makeCache(
    class GuildMemberManager {},
    null,
    { name: "GuildMemberManager" }
  );
  const messageCache = makeCache(
    class MessageManager {},
    null,
    { name: "MessageManager" }
  );

  assert.equal(memberCache.maxSize, 100);
  assert.equal(messageCache.maxSize, 200);
  assert.equal(client.options.intents.has(GatewayIntentBits.GuildMembers), true);
});

test("verification, generated tickets, and role channels are excluded from the bridge", async () => {
  assert.equal(
    isExcluded(
      { id: "verify", name: "verificacion" },
      config.exclude,
      config.excludePrefixes
    ),
    true
  );
  assert.equal(
    isExcluded(
      { id: "ticket", name: "verificacion-lucia" },
      config.exclude,
      config.excludePrefixes
    ),
    true
  );
  assert.equal(
    isExcluded(
      { id: "discord-roles", name: "roles" },
      config.exclude,
      config.excludePrefixes
    ),
    true
  );
  assert.equal(
    isExcluded(
      { id: "1527109102310916219", name: "roles-renamed" },
      config.exclude,
      config.excludePrefixes
    ),
    true
  );
  assert.equal(
    isExcluded(
      { id: "general", name: "general" },
      config.exclude,
      config.excludePrefixes
    ),
    false
  );

  const discordChannels = new Map([
    ["d-verify", { id: "d-verify", name: "verificacion", type: ChannelType.GuildText }],
    ["d-ticket", { id: "d-ticket", name: "verificacion-lucia", type: ChannelType.GuildText }],
    ["d-roles", { id: "d-roles", name: "roles", type: ChannelType.GuildText }],
    ["d-general", { id: "d-general", name: "general", type: ChannelType.GuildText }]
  ]);
  const fluxerChannels = [
    { id: "f-verify", name: "verificacion", type: FluxerChannelType.GuildText },
    { id: "f-ticket", name: "verificacion-lucia", type: FluxerChannelType.GuildText },
    { id: "f-roles", name: "roles", type: FluxerChannelType.GuildText },
    { id: "f-general", name: "general", type: FluxerChannelType.GuildText }
  ];
  const mapping = await buildMapping({
    discordGuild: { channels: { fetch: async () => discordChannels } },
    fluxerGuild: { fetchChannels: async () => fluxerChannels },
    config: { ...config, createChannels: [] }
  });

  assert.deepEqual([...mapping.discordToFluxer.entries()], [
    ["d-general", "f-general"]
  ]);
  assert.equal(mapping.missing.length, 0);
});

test("requested Discord channels are created in Fluxer and mapped", async () => {
  const requestedNames = [
    "💀．shit．armanda．says",
    "🕹️．juegos",
    "🔔．alertas﹒diy",
    "travinga"
  ];
  const discordCategory = {
    id: "discord-category",
    name: "community",
    type: ChannelType.GuildCategory
  };
  const fluxerCategory = {
    id: config.createCategoryId,
    name: config.createCategoryName,
    type: FluxerChannelType.GuildCategory
  };
  const discordChannels = new Map([
    [discordCategory.id, discordCategory],
    ...requestedNames.map((name, index) => [
      String(index),
      {
        id: String(index),
        name,
        type: ChannelType.GuildText,
        parentId: discordCategory.id
      }
    ])
  ]);
  const createdChannels = [];
  const mapping = await buildMapping({
    discordGuild: { channels: { fetch: async () => discordChannels } },
    fluxerGuild: {
      fetchChannels: async () => [fluxerCategory],
      createChannel: async (options) => {
        const channel = {
          id: `fluxer-${createdChannels.length}`,
          ...options
        };
        createdChannels.push(channel);
        return channel;
      }
    },
    config,
    createMissing: true
  });

  assert.deepEqual(
    createdChannels.map((channel) => channel.name),
    requestedNames
  );
  assert.equal(mapping.matched.length, requestedNames.length);
  assert.equal(mapping.missing.length, 0);
  assert.equal(mapping.discordToFluxer.size, requestedNames.length);
});

test("Discord and Fluxer voice channel chats are mapped bidirectionally", async () => {
  const discordCategory = {
    id: "discord-category",
    name: "voice rooms",
    type: ChannelType.GuildCategory
  };
  const fluxerCategory = {
    id: "fluxer-category",
    name: "voice rooms",
    type: FluxerChannelType.GuildCategory
  };
  const discordChannels = new Map([
    [discordCategory.id, discordCategory],
    ["discord-voice", {
      id: "discord-voice",
      name: "hangout",
      type: ChannelType.GuildVoice,
      parentId: discordCategory.id
    }],
    ["discord-stage", {
      id: "discord-stage",
      name: "stage",
      type: ChannelType.GuildStageVoice,
      parentId: discordCategory.id
    }]
  ]);
  const fluxerChannels = [
    fluxerCategory,
    {
      id: "fluxer-voice",
      name: "hangout",
      type: FluxerChannelType.GuildVoice,
      parentId: fluxerCategory.id
    },
    {
      id: "fluxer-stage",
      name: "stage",
      type: FluxerChannelType.GuildVoice,
      parentId: fluxerCategory.id
    }
  ];
  const mapping = await buildMapping({
    discordGuild: { channels: { fetch: async () => discordChannels } },
    fluxerGuild: { fetchChannels: async () => fluxerChannels },
    config: { ...config, exclude: [], createChannels: [] }
  });

  assert.equal(mapping.discordToFluxer.get("discord-voice"), "fluxer-voice");
  assert.equal(mapping.discordToFluxer.get("discord-stage"), "fluxer-stage");
  assert.equal(mapping.fluxerToDiscord.get("fluxer-voice"), "discord-voice");
  assert.equal(mapping.fluxerToDiscord.get("fluxer-stage"), "discord-stage");
  assert.equal(mapping.matched.length, 2);
  assert.equal(mapping.missing.length, 0);
});