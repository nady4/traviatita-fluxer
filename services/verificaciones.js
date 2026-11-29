const {
  ChannelType,
  Events,
  OverwriteType,
  PermissionFlags
} = require("@fluxerjs/core");
const config = require("../config");
const store = require("../lib/store");
const { getTextChannel, timestamp, userTag } = require("../utils/fluxer");
const { isStaff: hasStaffRole } = require("../utils/permissions");
const { every } = require("../utils/time");

const TAG = "🪪 [verificaciones]";
const STATE_STORE = store.create("verificaciones.json", TAG);
const LOG_STORE = store.create("verificaciones-log.json", TAG);

const TICKET_TTL_MS = 48 * 60 * 60 * 1000;
const SWEEP_MS = 5 * 60 * 1000;
const COOLDOWN_MS = 60 * 60 * 1000;
const MAX_LOG_ENTRIES = 1000;
const PANEL_MARKER = "📌 Panel de verificación de Traviatita";

function verifiedRoleId() {
  return config.roles.verificado100kg;
}

function staffRoleIds() {
  return [
    config.roles.admin500kg,
    config.roles.admin200kg,
    config.roles.admin150kg
  ].filter((id) => config.isSnowflake(id));
}

function verificationChannelId() {
  return config.channels.verificacion;
}

function adminCategoryId() {
  return config.channels.admin;
}

function loadState() {
  const raw = STATE_STORE.load({});
  const tickets = {};
  if (raw?.tickets && typeof raw.tickets === "object" && !Array.isArray(raw.tickets)) {
    for (const [channelId, ticket] of Object.entries(raw.tickets)) {
      if (
        !ticket ||
        typeof ticket.userId !== "string" ||
        !Number.isFinite(ticket.expiresAt)
      ) {
        continue;
      }
      tickets[channelId] = {
        userId: ticket.userId,
        userTag: typeof ticket.userTag === "string" ? ticket.userTag : ticket.userId,
        username: typeof ticket.username === "string" ? ticket.username : "usuario",
        guildId: typeof ticket.guildId === "string" ? ticket.guildId : null,
        createdAt: Number.isFinite(ticket.createdAt) ? ticket.createdAt : null,
        expiresAt: ticket.expiresAt
      };
    }
  }

  const cooldowns = {};
  if (
    raw?.cooldowns &&
    typeof raw.cooldowns === "object" &&
    !Array.isArray(raw.cooldowns)
  ) {
    for (const [userId, until] of Object.entries(raw.cooldowns)) {
      if (config.isSnowflake(userId) && Number.isFinite(until)) {
        cooldowns[userId] = until;
      }
    }
  }

  return {
    panelMessageId:
      typeof raw?.panelMessageId === "string" ? raw.panelMessageId : null,
    tickets,
    cooldowns
  };
}

function loadLogs() {
  const raw = LOG_STORE.load([]);
  return Array.isArray(raw) ? raw.slice(-MAX_LOG_ENTRIES) : [];
}

const state = loadState();
const logs = loadLogs();
const creating = new Set();
const expectedRoleChanges = new Set();
let panelPromise = null;

function saveState() {
  STATE_STORE.save(state);
}

function findTicketByUser(userId) {
  for (const [channelId, ticket] of Object.entries(state.tickets)) {
    if (ticket.userId === userId) return { channelId, ...ticket };
  }
  return null;
}

function ticketForMessage(message) {
  const ticket = state.tickets[message?.channelId];
  if (!ticket || (message.guildId && ticket.guildId !== message.guildId)) return null;
  return { channelId: message.channelId, ...ticket };
}

function isVerificationChannel(channelId) {
  return (
    !!channelId &&
    (channelId === verificationChannelId() ||
      Object.prototype.hasOwnProperty.call(state.tickets, channelId))
  );
}

function removeTicket(channelId) {
  if (!state.tickets[channelId]) return false;
  delete state.tickets[channelId];
  try {
    saveState();
  } catch (err) {
    console.error(`${TAG} ⚠️ no pude guardar el estado: ${err.message}`);
  }
  return true;
}

function setCooldown(userId) {
  state.cooldowns[userId] = Date.now() + COOLDOWN_MS;
  try {
    saveState();
  } catch (err) {
    console.error(`${TAG} ⚠️ no pude guardar el estado: ${err.message}`);
  }
}

function cooldownFor(userId) {
  const until = state.cooldowns[userId];
  return Number.isFinite(until) && until > Date.now() ? until : null;
}

function cleanupCooldowns() {
  const now = Date.now();
  let changed = false;
  for (const [userId, until] of Object.entries(state.cooldowns)) {
    if (until <= now) {
      delete state.cooldowns[userId];
      changed = true;
    }
  }
  if (changed) saveState();
}

function expectRoleChange(userId) {
  expectedRoleChanges.add(userId);
  const timer = setTimeout(() => expectedRoleChanges.delete(userId), 15000);
  timer.unref?.();
}

function clearExpectedRoleChange(userId) {
  expectedRoleChanges.delete(userId);
}

function consumeExpectedRoleChange(userId) {
  if (!expectedRoleChanges.has(userId)) return false;
  expectedRoleChanges.delete(userId);
  return true;
}

function logVerification({
  action,
  method,
  actor = null,
  target = null,
  channelId = null
}) {
  const entry = {
    at: new Date().toISOString(),
    action,
    method,
    actorId: actor?.id ?? null,
    actorTag: actor ? userTag(actor) : null,
    targetId: target?.id ?? null,
    targetTag: target ? userTag(target) : null,
    channelId
  };
  logs.push(entry);
  if (logs.length > MAX_LOG_ENTRIES) {
    logs.splice(0, logs.length - MAX_LOG_ENTRIES);
  }
  try {
    LOG_STORE.save(logs);
  } catch (err) {
    console.error(`${TAG} ⚠️ no pude guardar el log: ${err.message}`);
  }
  console.log(
    `${TAG} 📝 ${action}: ${entry.actorTag ?? "sistema"} → ${entry.targetTag ?? entry.targetId ?? "desconocido"}`
  );
}

function panelContent() {
  const prefix = config.prefix || "!";
  return (
    `${PANEL_MARKER}\n\n` +
    `🔞 Para iniciar una solicitud privada, escribí \`${prefix}verificar\` en este canal. ` +
    "El equipo te pedirá una foto de una identificación que muestre tu fecha de nacimiento " +
    "(censurá el resto de los datos) junto a un papel con tu username y el nombre del servidor.\n\n" +
    `La solicitud vence en 48 horas. En el ticket podés usar \`${prefix}verificacion cancelar\`; ` +
    `el staff puede usar \`${prefix}verificacion aceptar\` o \`${prefix}verificacion rechazar\`.`
  );
}

async function ensurePanelInternal(client) {
  if (!verificationChannelId()) {
    console.warn(`${TAG} ⚠️ no hay canal de verificación configurado`);
    return null;
  }
  const channel = await getTextChannel(client, verificationChannelId());

  if (state.panelMessageId) {
    try {
      const current = await channel.messages.fetch(state.panelMessageId);
      if (current.author?.id === client.user.id) {
        if (current.content !== panelContent()) {
          await current.edit({
            content: panelContent(),
            allowedMentions: { parse: [] }
          });
        }
        return current;
      }
    } catch (err) {
      if (!isNotFound(err)) {
        console.error(`${TAG} ⚠️ no pude revisar el panel: ${err.message}`);
        return null;
      }
    }
  }

  try {
    const messages = await channel.messages.fetch({ limit: 50 });
    const existing = [...messages.values()].find(
      (message) =>
        message.author?.id === client.user.id &&
        message.content?.startsWith(PANEL_MARKER)
    );
    if (existing) {
      state.panelMessageId = existing.id;
      saveState();
      return existing;
    }
  } catch (err) {
    console.error(`${TAG} ⚠️ no pude buscar el panel existente: ${err.message}`);
  }

  const message = await channel.send({
    content: panelContent(),
    allowedMentions: { parse: [] }
  });
  state.panelMessageId = message.id;
  saveState();
  console.log(`${TAG} ✅ panel publicado en <#${verificationChannelId()}>`);
  return message;
}

function ensurePanel(client) {
  if (panelPromise) return panelPromise;
  panelPromise = ensurePanelInternal(client).finally(() => {
    panelPromise = null;
  });
  return panelPromise;
}

function isNotFound(err) {
  return (
    err?.code === "CHANNEL_NOT_FOUND" ||
    err?.code === "GUILD_CHANNEL_NOT_FOUND" ||
    err?.code === "MESSAGE_NOT_FOUND" ||
    err?.code === 10003 ||
    err?.code === 10008 ||
    err?.status === 404 ||
    err?.statusCode === 404
  );
}

function safeChannelName(username, userId) {
  const name = String(username ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}-]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `verificacion-${name || userId.slice(-6)}`;
}

async function reply(message, content) {
  await message
    .reply({ content, allowedMentions: { parse: [] } })
    .catch(() => {});
}

async function fetchStaffMember(message) {
  if (hasStaffRole(message)) return message.member;
  const member =
    message.member ??
    (await message.guild.members.fetch(message.author.id).catch(() => null));
  if (!member) return null;
  return hasStaffRole({
    guild: message.guild,
    user: message.author,
    member
  })
    ? member
    : null;
}

async function openTicket(message) {
  if (!message.guildId || !message.guild) {
    await reply(message, "Este comando solo funciona dentro del servidor.");
    return;
  }
  if (!verificationChannelId()) {
    await reply(message, "❌ El canal de verificación no está configurado.");
    return;
  }
  if (message.channelId !== verificationChannelId()) {
    await reply(
      message,
      `Usá este comando en <#${verificationChannelId()}> para mantener privada la solicitud.`
    );
    return;
  }
  if (!config.isSnowflake(verifiedRoleId())) {
    await reply(message, "❌ El rol de verificación no está configurado correctamente.");
    return;
  }

  const { author: user, guild } = message;
  const member =
    message.member ?? (await guild.members.fetch(user.id).catch(() => null));
  if (!member) {
    await reply(message, "❌ No pude identificar tu membresía en el servidor.");
    return;
  }
  if (member.roles.has(verifiedRoleId())) {
    await reply(message, "ℹ️ Ya tenés el rol de verificación.");
    return;
  }

  const cooldown = cooldownFor(user.id);
  if (cooldown) {
    await reply(
      message,
      `⏳ Podés crear otra solicitud ${timestamp(cooldown, "R")}.`
    );
    return;
  }
  if (creating.has(user.id)) {
    await reply(message, "⏳ Ya se está creando tu solicitud.");
    return;
  }

  creating.add(user.id);
  try {
    const existing = findTicketByUser(user.id);
    if (existing) {
      try {
        await clientChannel(message.client, existing.channelId);
        await reply(message, `ℹ️ Ya tenés una solicitud abierta: <#${existing.channelId}>.`);
        return;
      } catch (err) {
        if (!isNotFound(err)) throw err;
        removeTicket(existing.channelId);
      }
    }

    const categoryId = adminCategoryId();
    if (!categoryId) {
      await reply(message, "❌ Falta configurar la categoría de tickets del staff.");
      return;
    }
    let category = guild.channels.get(categoryId);
    if (!category) {
      await guild.fetchChannels();
      category = guild.channels.get(categoryId);
    }
    if (!category || category.type !== ChannelType.GuildCategory) {
      await reply(message, "❌ La categoría configurada para los tickets no es válida.");
      return;
    }

    const staffRoles = staffRoleIds();
    const memberPermissions = [
      PermissionFlags.ViewChannel,
      PermissionFlags.SendMessages,
      PermissionFlags.ReadMessageHistory,
      PermissionFlags.AttachFiles
    ];
    const staffPermissions = [...memberPermissions];
    const botPermissions = [...memberPermissions, PermissionFlags.EmbedLinks];
    const permissionOverwrites = [
      {
        id: guild.id,
        type: OverwriteType.Role,
        deny: [PermissionFlags.ViewChannel]
      },
      {
        id: user.id,
        type: OverwriteType.Member,
        allow: memberPermissions
      },
      {
        id: guild.ownerId,
        type: OverwriteType.Member,
        allow: staffPermissions
      },
      {
        id: message.client.user.id,
        type: OverwriteType.Member,
        allow: botPermissions
      },
      ...staffRoles.map((id) => ({
        id,
        type: OverwriteType.Role,
        allow: staffPermissions
      }))
    ];
    const now = Date.now();
    const expiresAt = now + TICKET_TTL_MS;
    const prefix = config.prefix || "!";
    const channel = await guild.createChannel({
      name: safeChannelName(user.username, user.id),
      type: ChannelType.GuildText,
      parentId: categoryId,
      topic: `Verificación privada de ${userTag(user)} · vence ${timestamp(expiresAt, "R")}`,
      permissionOverwrites
    });
    const ticket = {
      userId: user.id,
      userTag: userTag(user),
      username: user.username,
      guildId: guild.id,
      createdAt: now,
      expiresAt
    };

    state.tickets[channel.id] = ticket;
    try {
      saveState();
      const roleMentions = staffRoles.map((id) => `<@&${id}>`).join(" ");
      await channel.send({
        content:
          `<@${user.id}> ${roleMentions}\n\n` +
          "Para verificarte, enviá una foto de una identificación que muestre tu fecha de nacimiento " +
          "(censurá cualquier otra información) y, en la misma imagen, un papel con tu username y el nombre del servidor.\n\n" +
          `Tenés hasta ${timestamp(expiresAt, "R")} para completar la solicitud. ` +
          `Podés cancelarla con \`${prefix}verificacion cancelar\`.`,
        allowedMentions: { users: [user.id], roles: staffRoles }
      });
    } catch (err) {
      try {
        await channel.delete({
          reason: "No se pudo publicar el ticket de verificación"
        });
        removeTicket(channel.id);
      } catch (deleteErr) {
        console.error(
          `${TAG} ⚠️ no pude borrar el ticket incompleto ${channel.id}: ${deleteErr.message}`
        );
      }
      throw err;
    }

    console.log(`${TAG} 🪪 ${userTag(user)} abrió ${channel.name}`);
    const notified = await notifyUser(
      message.client,
      user.id,
      `✅ Tu solicitud privada fue creada en <#${channel.id}>. Encontrarás las instrucciones dentro del ticket.`,
      userTag(user)
    );
    if (notified) {
      await message.delete().catch((err) => {
        console.warn(`${TAG} ⚠️ no pude borrar el comando de apertura: ${err.message}`);
      });
    } else {
      await reply(
        message,
        "No pude enviarte un DM. El ticket privado aparece en tu lista de canales; habilitá los mensajes directos para recibir avisos."
      );
    }
  } catch (err) {
    console.error(`${TAG} ⚠️ no pude crear el ticket de ${userTag(user)}: ${err.message}`);
    await reply(message, "❌ No pude crear tu solicitud. Avisá al staff.");
  } finally {
    creating.delete(user.id);
  }
}

async function clientChannel(client, channelId) {
  const channel = await client.channels.fetch(channelId);
  if (!channel) throw Object.assign(new Error("canal no encontrado"), { code: "CHANNEL_NOT_FOUND" });
  return channel;
}

async function deleteTicketChannel(client, channelId, reason) {
  try {
    const channel = await clientChannel(client, channelId);
    await channel.delete({ reason });
  } catch (err) {
    if (!isNotFound(err)) throw err;
  }
}

async function acceptTicket(message) {
  const ticket = ticketForMessage(message);
  if (!ticket) {
    await reply(message, "❌ No encontré una solicitud en este canal.");
    return;
  }
  const staff = await fetchStaffMember(message);
  if (!staff) {
    await reply(message, "🚫 Solo la persona propietaria del servidor y el staff pueden aceptar solicitudes.");
    return;
  }
  if (!config.isSnowflake(verifiedRoleId())) {
    await reply(message, "❌ El rol de verificación no está configurado correctamente.");
    return;
  }

  const member = await message.guild.members.fetch(ticket.userId).catch(() => null);
  if (!member) {
    await reply(message, "❌ Esa persona ya no está en el servidor.");
    return;
  }
  const alreadyVerified = member.roles.has(verifiedRoleId());
  if (!alreadyVerified) {
    expectRoleChange(member.id);
    try {
      await member.roles.add(verifiedRoleId());
    } catch (err) {
      clearExpectedRoleChange(member.id);
      console.error(`${TAG} ⚠️ no pude asignar el rol de verificación: ${err.message}`);
      await reply(message, "❌ No pude asignar el rol (revisá permisos y jerarquía).");
      return;
    }
  }

  logVerification({
    action: "accepted",
    method: "ticket",
    actor: message.author,
    target: member.user,
    channelId: ticket.channelId
  });
  await reply(
    message,
    alreadyVerified
      ? "✅ Solicitud aceptada. La persona ya estaba verificada."
      : "✅ Solicitud aceptada. Se anunciará la verificación en el canal general."
  );
  try {
    await deleteTicketChannel(
      message.client,
      ticket.channelId,
      `Verificación aprobada por ${userTag(message.author)}`
    );
    removeTicket(ticket.channelId);
  } catch (err) {
    console.error(`${TAG} ⚠️ no pude borrar el canal del ticket: ${err.message}`);
  }
}

async function notifyUser(client, userId, content, tag) {
  const user = await client.users.fetch(userId).catch((err) => {
    console.error(`${TAG} ⚠️ no pude obtener a ${tag}: ${err.message}`);
    return null;
  });
  if (!user) return false;
  try {
    await user.send({ content, allowedMentions: { parse: [] } });
    return true;
  } catch (err) {
    console.error(`${TAG} ⚠️ no pude avisar por DM a ${tag}: ${err.message}`);
    return false;
  }
}

async function rejectTicket(message) {
  const ticket = ticketForMessage(message);
  if (!ticket) {
    await reply(message, "❌ No encontré una solicitud en este canal.");
    return;
  }
  const staff = await fetchStaffMember(message);
  if (!staff) {
    await reply(message, "🚫 Solo la persona propietaria del servidor y el staff pueden rechazar solicitudes.");
    return;
  }

  setCooldown(ticket.userId);
  const retryAt = cooldownFor(ticket.userId) ?? Date.now() + COOLDOWN_MS;
  await notifyUser(
    message.client,
    ticket.userId,
    `❌ Tu solicitud de verificación fue rechazada. Podés crear una nueva ${timestamp(retryAt, "R")}.`,
    ticket.userTag
  );
  logVerification({
    action: "rejected",
    method: "ticket",
    actor: message.author,
    target: { id: ticket.userId, username: ticket.userTag },
    channelId: ticket.channelId
  });
  await reply(message, "❌ Solicitud rechazada.");
  try {
    await deleteTicketChannel(
      message.client,
      ticket.channelId,
      `Verificación rechazada por ${userTag(message.author)}`
    );
    removeTicket(ticket.channelId);
  } catch (err) {
    console.error(`${TAG} ⚠️ no pude borrar el canal del ticket: ${err.message}`);
  }
}

async function cancelTicket(message) {
  const ticket = ticketForMessage(message);
  if (!ticket) {
    await reply(message, "❌ No encontré una solicitud en este canal.");
    return;
  }
  const staff = await fetchStaffMember(message);
  if (ticket.userId !== message.author.id && !staff) {
    await reply(message, "🚫 Solo quien abrió la solicitud o el staff pueden cancelarla.");
    return;
  }

  setCooldown(ticket.userId);
  logVerification({
    action: "cancelled",
    method: "ticket",
    actor: message.author,
    target: { id: ticket.userId, username: ticket.userTag },
    channelId: ticket.channelId
  });
  await reply(message, "❌ Solicitud cancelada.");
  try {
    await deleteTicketChannel(
      message.client,
      ticket.channelId,
      `Verificación cancelada por ${userTag(message.author)}`
    );
    removeTicket(ticket.channelId);
  } catch (err) {
    console.error(`${TAG} ⚠️ no pude borrar el canal del ticket: ${err.message}`);
  }
}

async function cancelTicketsForUser(client, user) {
  const ticket = findTicketByUser(user.id);
  if (!ticket) return false;
  try {
    await deleteTicketChannel(
      client,
      ticket.channelId,
      `Verificación cancelada: ${userTag(user)} salió del servidor`
    );
  } catch (err) {
    console.error(`${TAG} ⚠️ no pude borrar ${ticket.channelId}: ${err.message}`);
    return false;
  }
  logVerification({
    action: "cancelled",
    method: "member-leave",
    target: user,
    channelId: ticket.channelId
  });
  removeTicket(ticket.channelId);
  return true;
}

async function expireTickets(client) {
  const now = Date.now();
  for (const [channelId, ticket] of Object.entries(state.tickets)) {
    if (ticket.expiresAt > now) continue;
    try {
      await deleteTicketChannel(client, channelId, "Solicitud de verificación expirada (48 h)");
    } catch (err) {
      console.error(`${TAG} ⚠️ no pude borrar ${channelId}: ${err.message}`);
      continue;
    }
    removeTicket(channelId);
    setCooldown(ticket.userId);
    const retryAt = cooldownFor(ticket.userId) ?? Date.now() + COOLDOWN_MS;
    await notifyUser(
      client,
      ticket.userId,
      `⌛ Tu solicitud de verificación expiró después de 48 horas. Podés crear otra ${timestamp(retryAt, "R")}.`,
      ticket.userTag
    );
    logVerification({
      action: "expired",
      method: "sweep",
      target: { id: ticket.userId, username: ticket.userTag },
      channelId
    });
  }
}

async function sweep(client) {
  cleanupCooldowns();
  await expireTickets(client);
  await ensurePanel(client);
}

async function start(client) {
  client.on(Events.ChannelDelete, (channel) => {
    removeTicket(channel.id);
  });
  client.on(Events.GuildMemberRemove, (member) => {
    if (!member?.user || member.guildId !== config.guildId) return;
    cancelTicketsForUser(client, member.user).catch((err) => {
      console.error(`${TAG} ⚠️ no pude cancelar la verificación: ${err.message}`);
    });
  });
  every(SWEEP_MS, () => sweep(client), { label: TAG }).unref?.();
  console.log(`${TAG} ✅ panel y tickets privados activos`);
}

module.exports = {
  TICKET_TTL_MS,
  SWEEP_MS,
  verifiedRoleId,
  staffRoleIds,
  ensurePanel,
  openTicket,
  acceptTicket,
  rejectTicket,
  cancelTicket,
  cancelTicketsForUser,
  consumeExpectedRoleChange,
  logVerification,
  isVerificationChannel,
  start
};