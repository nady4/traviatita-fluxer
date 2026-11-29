const SYSTEM_MESSAGE_TYPES = new Set([1, 2, 3, 4, 5, 6, 7, 18, 21, 99]);

function timestamp(value, style = "R") {
  return `<t:${Math.floor(new Date(value).getTime() / 1000)}:${style}>`;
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

module.exports = {
  timestamp,
  userTag,
  userLabel,
  isSystemMessage,
  getTextChannel,
  sendToChannel,
  highestPosition,
  fetchAllMembers,
  SYSTEM_MESSAGE_TYPES
};
