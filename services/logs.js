const { EmbedBuilder, Events } = require("@fluxerjs/core");
const config = require("../config");
const { isSystemMessage, sendToChannel, timestamp, userLabel } = require("../utils/fluxer");
const verificaciones = require("./verificaciones");

const TAG = "📝 [logs]";
const MAX_CACHE = 2000;
const MAX_ATTACHMENTS = 5;
const FIELD_LIMIT = 1024;

const recent = new Map();
const voiceChannels = new Map();

function cut(text, max = FIELD_LIMIT) {
  const value = String(text ?? "");
  if (!value) return "(vacío)";
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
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

function attachmentsOf(message) {
  return [...(message?.attachments?.values?.() ?? [])]
    .slice(0, MAX_ATTACHMENTS)
    .map((attachment) => ({
      name: attachment.filename || attachment.name || "archivo",
      url: attachment.url
    }));
}

function attachmentsField(list) {
  if (!list?.length) return null;
  return list
    .map((item) => `[${cut(item.name, 80)}](${item.url})`)
    .join("\n");
}

function attachmentUrls(list) {
  return (list ?? []).map((item) => item.url).sort();
}

function sameAttachments(left, right) {
  const a = attachmentUrls(left);
  const b = attachmentUrls(right);
  return a.length === b.length && a.every((url, index) => url === b[index]);
}

function canLogMessage(message) {
  return (
    !!message?.guildId &&
    !isSystemMessage(message) &&
    !verificaciones.isVerificationChannel(message.channelId)
  );
}

function remember(message) {
  if (!canLogMessage(message)) return;

  const author = message.author;
  recent.set(message.id, {
    content: message.content ?? "",
    attachments: attachmentsOf(message),
    createdAt: message.createdAt ?? null,
    author: author
      ? {
          id: author.id,
          username: author.username,
          globalName: author.globalName,
          avatar: avatarUrl(author)
        }
      : null
  });

  if (recent.size > MAX_CACHE) {
    recent.delete(recent.keys().next().value);
  }
}

function logEmbed(title, color, user) {
  const embed = new EmbedBuilder()
    .setTitle(title)
    .setColor(color)
    .setTimestamp();
  const avatar = avatarUrl(user);
  if (avatar) embed.setThumbnail(avatar);
  return embed;
}

async function sendLog(client, embed) {
  try {
    await sendToChannel(client, config.channels.logs, {
      embeds: [embed],
      allowedMentions: { parse: [] }
    });
  } catch (err) {
    console.error(`${TAG} ⚠️ no pude enviar el log:`, err.message);
  }
}

async function onMessageDelete(client, message) {
  if (!canLogMessage(message)) return;

  const snapshot = recent.get(message.id);
  recent.delete(message.id);
  const author = message.author ?? snapshot?.author ?? null;
  if (author?.id === client.user.id) return;

  const content = snapshot
    ? snapshot.content
    : message.partial
      ? null
      : message.content;
  const attachments = snapshot?.attachments ?? attachmentsOf(message);
  const embed = logEmbed("🗑️ Mensaje eliminado", 0xe74c3c, author)
    .addFields(
      { name: "Canal", value: channelLabel(message.channelId) },
      { name: "Autor", value: userLabel(author) },
      { name: "ID del mensaje", value: `\`${message.id}\`` },
      { name: "Contenido", value: content === null ? "No disponible" : cut(content) }
    );

  const attachmentsText = attachmentsField(attachments);
  if (attachmentsText) {
    embed.addFields({ name: "Adjuntos", value: cut(attachmentsText) });
  }
  await sendLog(client, embed);
}

async function onMessageUpdate(client, oldMessage, newMessage) {
  if (!canLogMessage(newMessage)) return;

  let after = newMessage;
  if (after.partial) {
    try {
      after = await after.fetch();
    } catch {
      return;
    }
  }
  if (after.author?.id === client.user.id) {
    remember(after);
    return;
  }

  const snapshot = recent.get(after.id);
  const beforeContent = snapshot
    ? snapshot.content
    : oldMessage && !oldMessage.partial
      ? oldMessage.content
      : null;
  if (beforeContent === null) return;

  const beforeAttachments = snapshot
    ? snapshot.attachments
    : oldMessage && !oldMessage.partial
      ? attachmentsOf(oldMessage)
      : null;
  const afterAttachments = attachmentsOf(after);
  const afterContent = after.content ?? "";
  if (
    beforeContent === afterContent &&
    sameAttachments(beforeAttachments, afterAttachments)
  ) {
    remember(after);
    return;
  }

  const author = after.author ?? snapshot?.author ?? null;
  const embed = logEmbed("✏️ Mensaje editado", 0xf1c40f, author)
    .addFields(
      { name: "Canal", value: channelLabel(after.channelId) },
      { name: "Autor", value: userLabel(author) },
      { name: "ID del mensaje", value: `\`${after.id}\`` },
      { name: "Antes", value: cut(beforeContent) },
      { name: "Después", value: cut(afterContent) }
    );

  const beforeFiles = attachmentsField(beforeAttachments);
  const afterFiles = attachmentsField(afterAttachments);
  if (beforeFiles || afterFiles) {
    embed.addFields({
      name: "Adjuntos",
      value: cut(
        `Antes: ${beforeFiles || "(sin adjuntos)"}\n` +
          `Después: ${afterFiles || "(sin adjuntos)"}`
      )
    });
  }

  remember(after);
  await sendLog(client, embed);
}

function voiceKey(guildId, userId) {
  return `${guildId}:${userId}`;
}

function voiceCount(guildId, channelId) {
  let count = 0;
  for (const [key, id] of voiceChannels) {
    if (key.startsWith(`${guildId}:`) && id === channelId) count += 1;
  }
  return count;
}

function syncVoiceStates(payload) {
  for (const [key] of voiceChannels) {
    if (key.startsWith(`${payload.guildId}:`)) voiceChannels.delete(key);
  }
  for (const state of payload.voiceStates ?? []) {
    if (state.channel_id) {
      voiceChannels.set(voiceKey(payload.guildId, state.user_id), state.channel_id);
    }
  }
}

async function onVoiceStateUpdate(client, state) {
  const guildId = state.guild_id;
  const userId = state.user_id;
  if (!guildId || !userId || guildId !== config.guildId) return;

  const key = voiceKey(guildId, userId);
  const before = voiceChannels.get(key) ?? null;
  const after = state.channel_id ?? null;
  if (before === after) return;

  if (after) voiceChannels.set(key, after);
  else voiceChannels.delete(key);

  const guild = client.guilds.get(guildId);
  const member = guild?.members.get(userId) ?? null;
  const user = member?.user ?? client.users.get(userId) ?? { id: userId };
  let embed;

  if (!before && after) {
    embed = logEmbed("🔊 Se unió a un canal de voz", 0x2ecc71, user).addFields(
      { name: "Usuario", value: userLabel(user, member) },
      { name: "Canal", value: channelLabel(after) },
      { name: "Usuarios", value: String(voiceCount(guildId, after)) }
    );
  } else if (before && !after) {
    embed = logEmbed("🔇 Salió de un canal de voz", 0xe74c3c, user).addFields(
      { name: "Usuario", value: userLabel(user, member) },
      { name: "Canal", value: channelLabel(before) },
      { name: "Usuarios", value: String(voiceCount(guildId, before)) }
    );
  } else {
    embed = logEmbed("🔀 Se movió de canal de voz", 0x3498db, user).addFields(
      { name: "Usuario", value: userLabel(user, member) },
      { name: "Canal anterior", value: channelLabel(before) },
      { name: "Canal nuevo", value: channelLabel(after) },
      { name: "Usuarios", value: String(voiceCount(guildId, after)) }
    );
  }
  await sendLog(client, embed);
}

async function onGuildMemberAdd(member) {
  if (member.guildId !== config.guildId) return;
  const embed = logEmbed("📥 Se unió al servidor", 0x2ecc71, member.user)
    .addFields(
      { name: "Usuario", value: userLabel(member.user, member) },
      { name: "Cuenta creada", value: timestamp(member.user.createdAt, "R") },
      { name: "Miembros", value: String(member.guild.memberCount ?? "?") }
    );
  await sendLog(member.client, embed);
}

async function onGuildMemberRemove(member) {
  if (member.guildId !== config.guildId) return;
  const embed = logEmbed("📤 Salió del servidor", 0xe74c3c, member.user).addFields(
    { name: "Usuario", value: userLabel(member.user, member) },
    { name: "Miembros", value: String(member.guild.memberCount ?? "?") }
  );

  if (member.joinedAt) {
    embed.addFields({ name: "Se unió", value: timestamp(member.joinedAt, "R") });
  }
  const roles = member.roles?.cache
    ?.filter((role) => role.id !== member.guildId)
    .map((role) => `<@&${role.id}>`) ?? [];
  if (roles.length) embed.addFields({ name: "Roles", value: cut(roles.join(", ")) });
  await sendLog(member.client, embed);
}

function start(client) {
  client.on(Events.MessageCreate, remember);
  client.on(Events.MessageDelete, (message) => {
    onMessageDelete(client, message).catch((err) => {
      console.error(`${TAG} ⚠️ error al registrar borrado:`, err.message);
    });
  });
  client.on(Events.MessageUpdate, (oldMessage, newMessage) => {
    onMessageUpdate(client, oldMessage, newMessage).catch((err) => {
      console.error(`${TAG} ⚠️ error al registrar edición:`, err.message);
    });
  });
  client.on(Events.VoiceStatesSync, syncVoiceStates);
  client.on(Events.VoiceStateUpdate, (state) => {
    onVoiceStateUpdate(client, state).catch((err) => {
      console.error(`${TAG} ⚠️ error al registrar voz:`, err.message);
    });
  });
  client.on(Events.GuildMemberAdd, (member) => {
    onGuildMemberAdd(member).catch((err) => {
      console.error(`${TAG} ⚠️ error al registrar entrada:`, err.message);
    });
  });
  client.on(Events.GuildMemberRemove, (member) => {
    onGuildMemberRemove(member).catch((err) => {
      console.error(`${TAG} ⚠️ error al registrar salida:`, err.message);
    });
  });

  console.log(`${TAG} ✅ logs de actividad activos en <#${config.channels.logs}>`);
}

module.exports = { start };