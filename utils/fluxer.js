const { EmbedBuilder } = require("@fluxerjs/core");

const SYSTEM_MESSAGE_TYPES = new Set([1, 2, 3, 4, 5, 6, 7, 18, 21, 99]);

function timestamp(value, style = "R") {
  return `<t:${Math.floor(new Date(value).getTime() / 1000)}:${style}>`;
}

function stableDayTimestamp(date) {
  const noon = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    12
  );
  return `<t:${Math.floor(noon / 1000)}:D>`;
}

function displayName(userOrMember) {
  if (!userOrMember) return "Desconocidx";
  const user = userOrMember.user ?? userOrMember;
  return (
    userOrMember.displayName ||
    user.globalName ||
    user.username ||
    "Desconocidx"
  );
}

function userTag(user) {
  if (!user) return "Desconocidx";
  return user.globalName || user.username || user.id;
}

function userLabel(user, member) {
  const id = user?.id;
  if (!id) return "Desconocidx";
  const name = member?.displayName || user.globalName || user.username;
  return name ? `<@${id}> (${name})` : `<@${id}>`;
}

function channelLabel(channelId) {
  return channelId ? `<#${channelId}>` : "Desconocido";
}

function avatarUrl(user) {
  if (typeof user?.displayAvatarURL === "function") {
    return user.displayAvatarURL({ extension: "png", size: 128 });
  }
  return user?.avatar ?? null;
}

function isSystemMessage(message) {
  if (!message) return false;
  return SYSTEM_MESSAGE_TYPES.has(Number(message.type ?? 0));
}

async function getTextChannel(client, channelId) {
  if (!client || !channelId) throw new Error("canal de anuncios inválido");
  const channel = await client.channels.fetch(channelId);
  if (!channel?.isTextBased?.()) throw new Error("canal de anuncios inválido");
  return channel;
}

async function sendToChannel(client, channelId, payload) {
  const channel = await getTextChannel(client, channelId);
  return channel.send(payload);
}

function resolveRoleId(roleId) {
  return typeof roleId === "function" ? roleId() : roleId;
}

async function announceStockChange({
  client,
  channelId,
  roleId,
  title,
  url,
  label,
  wasInStock,
  inStock,
  tag = ""
}) {
  if (!channelId || !client) return;
  const id = resolveRoleId(roleId);
  try {
    const channel = await getTextChannel(client, channelId);
    const embed = new EmbedBuilder()
      .setColor(inStock ? 0x2ecc71 : 0xe74c3c)
      .setTitle(title)
      .setURL(url)
      .setDescription(
        `**${label}**: ${wasInStock ? "🟢 en stock" : "🔴 agotado"} → ${
          inStock ? "🟢 **en stock**" : "🔴 **agotado**"
        }`
      );

    const payload = { embeds: [embed] };
    if (id) {
      payload.content = `<@&${id}>`;
      payload.allowedMentions = { roles: [id] };
    }

    await channel.send(payload);
  } catch (err) {
    console.error(`${tag} ⚠️ no pude anunciar:`, err.message);
  }
}

function highestPosition(member) {
  if (!member?.roles?.cache) return 0;
  let max = 0;
  for (const role of member.roles.cache.values()) {
    const position = Number(role.position ?? 0);
    if (position > max) max = position;
  }
  return max;
}

async function fetchAllMembers(guild) {
  if (!guild) return [];
  const all = new Map();
  let after;

  for (let page = 0; page < 100; page += 1) {
    const options = { limit: 1000 };
    if (after) options.after = after;
    const batch = await guild.members.fetch(options);
    if (!batch || batch.length === 0) break;

    for (const member of batch) all.set(member.id, member);
    if (batch.length < 1000) break;
    after = batch[batch.length - 1].id;
  }

  return [...all.values()];
}

function isSnowflake(value) {
  return /^\d{17,20}$/.test(String(value ?? ""));
}

module.exports = {
  timestamp,
  stableDayTimestamp,
  displayName,
  userTag,
  userLabel,
  channelLabel,
  avatarUrl,
  isSystemMessage,
  getTextChannel,
  sendToChannel,
  announceStockChange,
  highestPosition,
  fetchAllMembers,
  isSnowflake,
  SYSTEM_MESSAGE_TYPES
};
