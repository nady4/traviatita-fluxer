const { ChannelType: DiscordChannelType } = require("discord.js");
const { ChannelType: FluxerChannelType } = require("@fluxerjs/core");
const { normalizeName } = require("./util");

const DISCORD_CHAT_TYPES = new Set([
  DiscordChannelType.GuildText,
  DiscordChannelType.GuildAnnouncement,
  DiscordChannelType.GuildVoice,
  DiscordChannelType.GuildStageVoice
]);
const FLUXER_CHAT_TYPES = new Set([
  FluxerChannelType.GuildText,
  FluxerChannelType.GuildAnnouncement,
  FluxerChannelType.GuildVoice
]);

function channelKey(parentName, channelName) {
  return `${normalizeName(parentName)}/${normalizeName(channelName)}`;
}

function categoryName(channel, categories) {
  return categories.get(channel.parentId)?.name ?? "";
}

function isExcluded(channel, exclude, excludePrefixes = []) {
  if (!exclude?.length && !excludePrefixes?.length) return false;
  const name = normalizeName(channel.name);
  const excludedByName = (exclude ?? []).some((item) => {
    const normalized = normalizeName(item);
    return normalized === name || String(item) === String(channel.id);
  });
  if (excludedByName) return true;

  return excludePrefixes.some((item) => {
    const prefix = normalizeName(item);
    return prefix && (name === prefix || name.startsWith(`${prefix} `));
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

  const discordChatChannels = discordChannels.filter(
    (channel) =>
      DISCORD_CHAT_TYPES.has(channel.type) &&
      !isExcluded(channel, config.exclude, config.excludePrefixes)
  );
  const fluxerChatChannels = fluxerChannels.filter(
    (channel) =>
      FLUXER_CHAT_TYPES.has(channel.type) &&
      !isExcluded(channel, config.exclude, config.excludePrefixes)
  );
  const unmatchedFluxerChannels = [...fluxerChatChannels];

  const discordToFluxer = new Map();
  const fluxerToDiscord = new Map();
  const matched = [];
  const missing = [];
  const created = [];

  for (const discordChannel of discordChatChannels) {
    const key = channelKey(
      categoryName(discordChannel, discordCategories),
      discordChannel.name
    );
    const channelName = normalizeName(discordChannel.name);
    const sameKey = unmatchedFluxerChannels.filter(
      (channel) =>
        channelKey(categoryName(channel, fluxerCategories), channel.name) ===
        key
    );
    const sameName = unmatchedFluxerChannels.filter(
      (channel) => normalizeName(channel.name) === channelName
    );
    const fallbackCategoryName = normalizeName(config.createCategoryName);
    const configuredFallback = sameName.filter(
      (channel) =>
        String(channel.parentId) === String(config.createCategoryId) ||
        normalizeName(categoryName(channel, fluxerCategories)) ===
          fallbackCategoryName
    );
    const candidates = sameKey.length
      ? sameKey
      : configuredFallback.length
        ? configuredFallback
        : sameName.length === 1
          ? sameName
          : [];
    const isDiscordVoice =
      discordChannel.type === DiscordChannelType.GuildVoice ||
      discordChannel.type === DiscordChannelType.GuildStageVoice;
    let fluxerChannel =
      candidates.find(
        (channel) =>
          (channel.type === FluxerChannelType.GuildVoice) === isDiscordVoice
      ) ?? candidates[0];

    if (fluxerChannel) {
      unmatchedFluxerChannels.splice(
        unmatchedFluxerChannels.indexOf(fluxerChannel),
        1
      );
      discordToFluxer.set(discordChannel.id, fluxerChannel.id);
      fluxerToDiscord.set(fluxerChannel.id, discordChannel.id);
      matched.push({ discordChannel, fluxerChannel });
      continue;
    }

    const shouldCreate =
      createMissing &&
      config.createChannels.some(
        (name) => normalizeName(name) === normalizeName(discordChannel.name)
      );

    if (shouldCreate) {
      const sourceParentName = categoryName(discordChannel, discordCategories);
      const parentKey = normalizeName(sourceParentName);
      const matchingParent = [...fluxerCategories.values()].find(
        (channel) => normalizeName(channel.name) === parentKey
      );
      const fallbackParent =
        fluxerCategories.get(String(config.createCategoryId)) ??
        [...fluxerCategories.values()].find(
          (channel) =>
            normalizeName(channel.name) ===
            normalizeName(config.createCategoryName)
        );
      const fluxerParent = matchingParent ?? (parentKey ? fallbackParent : null);

      if (parentKey && !fluxerParent) {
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
          parentId: fluxerParent?.id ?? null,
          nsfw: !!discordChannel.nsfw,
          topic: discordChannel.topic ?? null
        });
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
    fluxerOnly: unmatchedFluxerChannels
  };
}

module.exports = { buildMapping, channelKey, isExcluded };
