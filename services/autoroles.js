const { EmbedBuilder, Events } = require("@fluxerjs/core");
const config = require("../config");
const store = require("../lib/store");
const { singleFlight } = require("../utils/async");
const {
  fetchAllMembers,
  getTextChannel,
  userTag
} = require("../utils/fluxer");

const TAG = "🎭 [autoroles]";
const MESSAGE_LAYOUT_VERSION_KEY = "_roleMessageLayoutVersion";
const MESSAGE_LAYOUT_VERSION = 1;

const UNICODE_EMOJI = {
  microphone2: "🎙️",
  video_game: "🎮",
  leaves: "🍃",
  speaking_head: "🗣️",
  bell: "🔔",
  handshake: "🤝",
  light_blue_heart: "🩵",
  pink_heart: "🩷",
  purple_heart: "💜",
  green_heart: "💚",
  yellow_heart: "💛",
  orange_heart: "🧡",
  brown_heart: "🤎",
  white_heart: "🤍",
  heart: "❤️",
  biohazard: "☣️",
  radioactive: "☢️",
  mobile_phone_off: "📴",
  black_heart: "🖤"
};

function unicodeEmoji(shortcode) {
  const name = shortcode.slice(1, -1);
  const code = name.startsWith("flag_") ? name.slice(5) : "";

  if (/^[a-z]{2}$/.test(code)) {
    return [...code.toUpperCase()]
      .map((letter) => String.fromCodePoint(127397 + letter.charCodeAt(0)))
      .join("");
  }

  const emoji = UNICODE_EMOJI[name];
  if (!emoji) throw new Error(`emoji sin equivalencia: ${shortcode}`);
  return emoji;
}

let GROUPS = [];
let TRACKED_ROLE_IDS = new Set();

function validId(value) {
  return /^\d{17,20}$/.test(value ?? "");
}

async function ensureConfiguredRoles(guild) {
  const roles = config.roleGroups.flatMap((group) => group.roles ?? [])
    .filter((role) => role.createIfMissing);
  if (roles.length === 0) return;

  const fetchedRoles = await guild.fetchRoles();
  for (const role of roles) {
    const existing = fetchedRoles.find(
      (candidate) => candidate.name.toLowerCase() === role.name.toLowerCase()
    );
    const resolved = existing ?? await guild.createRole({ name: role.name });
    role.id = resolved.id;
    if (!existing) console.log(`${TAG} ✅ rol "${role.name}" creado`);
  }
}

function buildGroups() {
  GROUPS = config.roleGroups.map((group) => ({
    ...group,
    roles: group.roles.map((role) => {
      let emoji = role.emoji;
      try {
        emoji = unicodeEmoji(role.emoji);
      } catch (err) {
        console.error(`${TAG} ⚠️ ${err.message}; uso ${role.emoji}`);
      }
      if (!validId(role.id)) {
        console.warn(
          `${TAG} ⚠️ rol sin ID resuelto: ${role.name} (${role.id})`
        );
      }
      return { ...role, emoji };
    })
  }));

  TRACKED_ROLE_IDS = new Set(
    GROUPS.flatMap((group) => group.roles.map((role) => role.id))
  );
}

const ID_STORE = store.create("autoroles.json", TAG);
let savedIds = ID_STORE.load({});
if (!savedIds || typeof savedIds !== "object" || Array.isArray(savedIds)) {
  savedIds = {};
}

let storeWritable = true;

function saveIds() {
  if (!storeWritable) return;

  try {
    ID_STORE.save(savedIds);
  } catch (err) {
    storeWritable = false;
    console.error(
      `${TAG} ⚠️ no pude guardar IDs en ${ID_STORE.FILE}; sigo con los de memoria:`,
      err.message
    );
  }
}

function storedMessageId(group) {
  const saved = savedIds[group.id];
  return validId(saved) ? saved : null;
}

function rememberMessageId(group, messageId) {
  savedIds[group.id] = messageId;
  saveIds();
}

function shouldRebuildRoleMessages(ids) {
  return (
    ids[MESSAGE_LAYOUT_VERSION_KEY] !== undefined &&
    ids[MESSAGE_LAYOUT_VERSION_KEY] !== MESSAGE_LAYOUT_VERSION
  );
}

function adoptExistingMessages(groups, existing, ids) {
  let adopted = 0;

  for (const group of groups) {
    const message = existing.get(group.id);
    if (!message || !validId(message.id) || ids[group.id] === message.id) {
      continue;
    }

    ids[group.id] = message.id;
    adopted += 1;
  }

  return adopted;
}

function markRoleMessagesCurrent(ids) {
  ids[MESSAGE_LAYOUT_VERSION_KEY] = MESSAGE_LAYOUT_VERSION;
}

function forgetMessageId(group) {
  delete savedIds[group.id];
  saveIds();
}

function roleCount(guild, roleId) {
  if (!guild?.members) return 0;
  let count = 0;
  for (const member of guild.members.values()) {
    if (member.roles?.has?.(roleId)) count += 1;
  }
  return count;
}

function messagePayload(group, guild) {
  const embed = new EmbedBuilder()
    .setColor(group.color)
    .setTitle(group.title)
    .setDescription(
      group.roles
        .map(
          (role) =>
            `${role.emoji} - <@&${role.id}> (**${roleCount(guild, role.id)}**)`
        )
        .join("\n")
    )
    .setFooter({
      text: "Reaccioná con un emoji para recibir o quitar el rol."
    });

  return { embeds: [embed], allowedMentions: { parse: [] } };
}

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function matchesRoleLine(description, role) {
  const prefix = `${normalizeText(role.emoji)} - `;
  const name = normalizeText(role.name);
  const mention = `<@&${role.id}>`;

  return String(description ?? "")
    .split("\n")
    .map(normalizeText)
    .some(
      (line) =>
        line.startsWith(prefix) &&
        (line.includes(mention) || line.includes(name))
    );
}

function matchesGroup(message, group) {
  return (message.embeds ?? []).some(
    (embed) =>
      normalizeText(embed.title) === normalizeText(group.title) &&
      group.roles.some((role) => matchesRoleLine(embed.description, role))
  );
}

async function findExistingMessages(client, channel) {
  const found = new Map();
  let before;

  for (let page = 0; page < 5 && found.size < GROUPS.length; page += 1) {
    let batch;

    try {
      const options = { limit: 100 };
      if (before) options.before = before;
      batch = await channel.messages.fetch(options);
    } catch (err) {
      console.error(
        `${TAG} ⚠️ no pude buscar los mensajes existentes:`,
        err.message
      );
      break;
    }

    if (batch.size === 0) break;

    for (const message of batch.values()) {
      if (message.author?.id !== client.user.id) continue;

      for (const group of GROUPS) {
        if (found.has(group.id)) continue;
        if (matchesGroup(message, group)) found.set(group.id, message);
      }
    }

    if (batch.size < 100) break;
    before = batch.last()?.id;
  }

  return found;
}

async function ensureMemberCache(guild) {
  if (!guild) return;
  const total = guild.memberCount ?? 0;
  if (total > 0 && guild.members.size >= total) return;
  await fetchAllMembers(guild);
}

async function channelGuild(client, channel) {
  if (!channel?.guildId) return null;
  return (
    client.guilds.get(channel.guildId) ??
    (await client.guilds.resolve(channel.guildId).catch(() => null))
  );
}

function isNotFound(err) {
  return (
    err?.code === "MESSAGE_NOT_FOUND" ||
    err?.code === 10008 ||
    err?.status === 404 ||
    err?.statusCode === 404
  );
}

async function rebuildMessageIfRequested(message, requested, forgetMessage) {
  if (!message || !requested) return message;

  await message.delete();
  forgetMessage();
  return null;
}

async function addRoleReactions(message, group) {
  let allAdded = true;

  for (const role of group.roles) {
    await message.react(role.emoji).catch((err) => {
      allAdded = false;
      console.error(
        `${TAG} ⚠️ no pude reaccionar con ${role.emoji} en "${group.title}":`,
        err.message
      );
    });
  }

  return allAdded;
}

async function ensureMessage(client, channel, group, guild, forceRecreate = false) {
  const storedId = storedMessageId(group);
  let message = null;

  if (storedId) {
    try {
      message = await channel.messages.fetch(storedId);
      if (message.author?.id !== client.user.id) message = null;
    } catch (err) {
      if (!isNotFound(err)) {
        throw new Error(`no pude revisar el mensaje: ${err.message}`);
      }
    }
  }

  message = await rebuildMessageIfRequested(
    message,
    forceRecreate,
    () => forgetMessageId(group)
  );

  if (!message) {
    message = await channel.send(messagePayload(group, guild));
    rememberMessageId(group, message.id);
    console.log(`${TAG} ✅ "${group.title}" publicado en <#${channel.id}>`);
  } else {
    await message.edit(messagePayload(group, guild)).catch((err) => {
      console.error(
        `${TAG} ⚠️ no pude actualizar "${group.title}":`,
        err.message
      );
    });
  }

  return addRoleReactions(message, group);
}

const ensureAll = singleFlight(async (client) => {
  const channel = await getTextChannel(client, config.channels.roles);
  const rebuildRoleMessages = shouldRebuildRoleMessages(savedIds);
  const guild = await channelGuild(client, channel);

  if (!guild) {
    throw new Error("no pude resolver el servidor del canal de roles");
  }

  await ensureConfiguredRoles(guild);
  buildGroups();

  await ensureMemberCache(guild).catch((err) => {
    console.error(
      `${TAG} ⚠️ no pude cargar los miembros para los contadores:`,
      err.message
    );
  });

  const existing = await findExistingMessages(client, channel);
  const adopted = adoptExistingMessages(GROUPS, existing, savedIds);

  if (adopted > 0) {
    saveIds();
    console.log(`${TAG} 🔗 ${adopted} ID(s) reconciliados con mensajes existentes`);
  }

  let allMessagesReady = true;

  for (const group of GROUPS) {
    try {
      const reactionsReady = await ensureMessage(
        client,
        channel,
        group,
        guild,
        rebuildRoleMessages
      );
      if (!reactionsReady) allMessagesReady = false;
    } catch (err) {
      allMessagesReady = false;
      console.error(
        `${TAG} ⚠️ no pude preparar "${group.title}":`,
        err.message
      );
    }
  }

  if (rebuildRoleMessages && allMessagesReady) {
    markRoleMessagesCurrent(savedIds);
    saveIds();
    console.log(`${TAG} 🔁 mensajes recreados con el orden de reacciones configurado`);
  }

  console.log(
    `${TAG} ✅ mensajes de autoasignación listos en <#${config.channels.roles}>`
  );
});

function changedRoleIds(oldMember, newMember) {
  const ids = new Set();
  const oldIds = new Set(oldMember?.roles?.roleIds ?? []);
  const newIds = new Set(newMember?.roles?.roleIds ?? []);

  for (const id of oldIds) {
    if (!newIds.has(id)) ids.add(id);
  }

  for (const id of newIds) {
    if (!oldIds.has(id)) ids.add(id);
  }

  return ids;
}

async function refreshRoleCounts(client, roleIds) {
  const channel = await getTextChannel(client, config.channels.roles);
  const guild = await channelGuild(client, channel);

  if (!guild) return;

  const groups = GROUPS.filter((group) =>
    group.roles.some((role) => roleIds.has(role.id))
  );

  if (groups.length === 0) return;

  for (const group of groups) {
    try {
      const storedId = storedMessageId(group);

      if (!storedId) {
        await ensureMessage(client, channel, group, guild);
        continue;
      }

      const message = await channel.messages.fetch(storedId);

      if (message.author?.id !== client.user.id) {
        forgetMessageId(group);
        await ensureMessage(client, channel, group, guild);
        continue;
      }

      await message.edit(messagePayload(group, guild));
    } catch (err) {
      if (isNotFound(err)) {
        forgetMessageId(group);
        await ensureMessage(client, channel, group, guild).catch((error) => {
          console.error(
            `${TAG} ⚠️ no pude reponer "${group.title}" al actualizar contadores:`,
            error.message
          );
        });
        continue;
      }

      console.error(
        `${TAG} ⚠️ no pude actualizar contadores de "${group.title}":`,
        err.message
      );
    }
  }

  console.log(
    `${TAG} 🔢 contadores actualizados en ${groups.length} mensaje(s)`
  );
}

const pendingRoleIds = new Set();
let refreshTimer = null;
let refreshQueue = Promise.resolve();
let countsReady = false;

function scheduleCountRefresh(client, roleIds) {
  if (!countsReady) return;

  let relevant = false;

  for (const id of roleIds) {
    if (!TRACKED_ROLE_IDS.has(id)) continue;
    pendingRoleIds.add(id);
    relevant = true;
  }

  if (!relevant || refreshTimer) return;

  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    const ids = new Set(pendingRoleIds);
    pendingRoleIds.clear();

    refreshQueue = refreshQueue
      .then(() => refreshRoleCounts(client, ids))
      .catch((err) => {
        console.error(`${TAG} ⚠️ error al actualizar contadores:`, err.message);
      });
  }, 750);
}

function emojiKey(emoji) {
  return String(emoji ?? "").replace(/\uFE0F/g, "");
}

function resolveReaction(payload) {
  if (!payload?.messageId || payload.channelId !== config.channels.roles) {
    return null;
  }

  const group = GROUPS.find(
    (item) => storedMessageId(item) === payload.messageId
  );
  if (!group) return null;

  const key = emojiKey(payload.emoji?.name ?? payload.reaction?.emoji?.name);
  const role = group.roles.find((item) => emojiKey(item.emoji) === key);
  if (!role) return null;

  return { group, role };
}

async function applyReaction(client, payload, add) {
  if (!payload?.user || payload.user.bot) return;

  const resolved = resolveReaction(payload);
  if (!resolved) return;

  const { group, role } = resolved;
  const channel =
    payload.channel ??
    (await client.channels.fetch(payload.channelId).catch(() => null));
  const guild = await channelGuild(client, channel);

  if (!guild) return;

  const member =
    payload.member ??
    (await guild.members.fetch(payload.user.id).catch((err) => {
      console.error(
        `${TAG} ⚠️ no pude obtener a ${userTag(payload.user)}:`,
        err.message
      );
      return null;
    }));

  if (!member) return;

  const user = payload.user;

  try {
    if (!add) {
      if (!member.roles.has(role.id)) return;
      await member.roles.remove(role.id);
      console.log(`${TAG} ➖ ${userTag(user)} perdió "${role.name}"`);
      return;
    }

    if (group.single) {
      const others = group.roles
        .filter((item) => item.id !== role.id && member.roles.has(item.id))
        .map((item) => item.id);

      for (const id of others) {
        await member.roles.remove(id);
      }
    }

    if (member.roles.has(role.id)) return;

    await member.roles.add(role.id);
    console.log(`${TAG} ➕ ${userTag(user)} recibió "${role.name}"`);
  } catch (err) {
    console.error(
      `${TAG} ⚠️ no pude ${add ? "asignar" : "quitar"} "${role.name}" a ${userTag(user)}:`,
      err.message
    );
  }
}

function start(client) {
  client.on(Events.MessageReactionAdd, (payload) => {
    applyReaction(client, payload, true).catch((err) => {
      console.error(`${TAG} ⚠️ error al asignar:`, err.message);
    });
  });

  client.on(Events.MessageReactionRemove, (payload) => {
    applyReaction(client, payload, false).catch((err) => {
      console.error(`${TAG} ⚠️ error al quitar:`, err.message);
    });
  });

  client.on(Events.GuildMemberUpdate, (oldMember, newMember) => {
    scheduleCountRefresh(client, changedRoleIds(oldMember, newMember));
  });

  client.on(Events.GuildMemberAdd, (member) => {
    scheduleCountRefresh(client, member.roles?.roleIds ?? []);
  });

  client.on(Events.GuildMemberRemove, (member) => {
    scheduleCountRefresh(client, member.roles?.roleIds ?? []);
  });

  client.on(Events.MessageDelete, (message) => {
    const group = GROUPS.find(
      (item) => storedMessageId(item) === message.id
    );
    if (!group) return;

    forgetMessageId(group);

    ensureAll(client).catch((err) => {
      console.error(
        `${TAG} ⚠️ no pude reponer "${group.title}":`,
        err.message
      );
    });
  });

  ensureAll(client)
    .finally(() => {
      countsReady = true;
    })
    .catch((err) => {
      console.error(`${TAG} ⚠️ no pude preparar los mensajes:`, err.message);
    });

  console.log(`${TAG} 💾 IDs de mensajes en ${ID_STORE.FILE}`);
  console.log(`${TAG} ✅ autoasignación de roles por reacción activa`);
}

module.exports = {
  start,
  ensureAll,
  ensureConfiguredRoles,
  addRoleReactions,
  adoptExistingMessages,
  markRoleMessagesCurrent,
  rebuildMessageIfRequested,
  shouldRebuildRoleMessages,
  get GROUPS() {
    return GROUPS;
  }
};
