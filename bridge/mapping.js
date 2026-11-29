const { ChannelType: DiscordChannelType } = require("discord.js");
const { ChannelType: FluxerChannelType } = require("@fluxerjs/core");
const { normalizeName } = require("./util");

const DISCORD_TEXT_TYPES = new Set([
  DiscordChannelType.GuildText,
  DiscordChannelType.GuildAnnouncement
]);
const FLUXER_TEXT_TYPES = new Set([
  FluxerChannelType.GuildText,
  FluxerChannelType.GuildAnnouncement
]);

function channelKey(parentName, channelName) {
  return `${normalizeName(parentName)}/${normalizeName(channelName)}`;
}

function categoryName(channel, categories) {
  return categories.get(channel.parentId)?.name ?? "";
}

function isExcluded(channel, exclude) {
  if (!exclude?.length) return false;
  const name = normalizeName(channel.name);
  return exclude.some((item) => {
    const normalized = normalizeName(item);
    return normalized === name || String(item) === String(channel.id);
  });
}

async function buildMapping({
  discordGuild,
  fluxerGuild,
  config,
  createMissing = false
}) {
  const discordChannels = [
    ...(await discordGuild.channels.fetch()).values()
  ].filter(Boolean);
  const fluxerChannels = (await fluxerGuild.fetchChannels()).filter(Boolean);

  const discordCategories = new Map(
    discordChannels
      .filter((channel) => channel.type === DiscordChannelType.GuildCategory)
      .map((channel) => [channel.id, channel])
  );
  const fluxerCategories = new Map(
    fluxerChannels
      .filter((channel) => channel.type === FluxerChannelType.GuildCategory)
      .map((channel) => [channel.id, channel])
  );

  const discordText = discordChannels.filter(
    (channel) =>
      DISCORD_TEXT_TYPES.has(channel.type) &&
      !isExcluded(channel, config.exclude)
  );
  const fluxerText = fluxerChannels.filter(
    (channel) =>
      FLUXER_TEXT_TYPES.has(channel.type) &&
      !isExcluded(channel, config.exclude)
  );

  const fluxerByKey = new Map(
    fluxerText.map((channel) => [
      channelKey(categoryName(channel, fluxerCategories), channel.name),
      channel
    ])
  );

  const discordToFluxer = new Map();
  const fluxerToDiscord = new Map();
  const matched = [];
  const missing = [];
  const created = [];

  for (const discordChannel of discordText) {
    const key = channelKey(
      categoryName(discordChannel, discordCategories),
      discordChannel.name
    );
    let fluxerChannel = fluxerByKey.get(key);

    if (fluxerChannel) {
      discordToFluxer.set(discordChannel.id, fluxerChannel.id);
      fluxerToDiscord.set(fluxerChannel.id, discordChannel.id);
      matched.push({ discordChannel, fluxerChannel });
      fluxerByKey.delete(key);
      continue;
    }

    const shouldCreate =
      createMissing &&
      config.createChannels.some(
        (name) => normalizeName(name) === normalizeName(discordChannel.name)
      );

    if (shouldCreate) {
      const parentKey = normalizeName(
        categoryName(discordChannel, discordCategories)
      );
      const fluxerParent = [...fluxerCategories.values()].find(
        (channel) => normalizeName(channel.name) === parentKey
      );

      if (!fluxerParent) {
        missing.push({
          discordChannel,
          reason: "categoría equivalente no encontrada en Fluxer"
        });
        continue;
      }

      try {
        fluxerChannel = await fluxerGuild.createChannel({
          name: discordChannel.name,
          type: FluxerChannelType.GuildText,
          parentId: fluxerParent.id,
          nsfw: !!discordChannel.nsfw,
          topic: discordChannel.topic ?? null
        });
        fluxerText.push(fluxerChannel);
        discordToFluxer.set(discordChannel.id, fluxerChannel.id);
        fluxerToDiscord.set(fluxerChannel.id, discordChannel.id);
        matched.push({ discordChannel, fluxerChannel });
        created.push({ discordChannel, fluxerChannel });
        continue;
      } catch (err) {
        missing.push({
          discordChannel,
          reason: `error creando en Fluxer: ${err.message}`
        });
        continue;
      }
    }

    missing.push({
      discordChannel,
      reason: "no existe en Fluxer"
    });
  }

  return {
    discordToFluxer,
    fluxerToDiscord,
    matched,
    missing,
    created,
    fluxerOnly: [...fluxerByKey.values()]
  };
}

module.exports = { buildMapping, channelKey, isExcluded };
