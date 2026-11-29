const { EmbedBuilder: DiscordEmbedBuilder } = require("discord.js");
const { EmbedBuilder: FluxerEmbedBuilder } = require("@fluxerjs/core");
const { truncate, splitMessage } = require("./util");

const DISCORD_CONTENT_LIMIT = 2000;
const FLUXER_CONTENT_LIMIT = 4000;
const MAX_EMBEDS = 10;
const MAX_ATTACHMENTS = 10;

function discordDisplayName(message, guild, userId) {
  const member =
    message.mentions?.members?.get?.(userId) ??
    guild?.members?.cache?.get?.(userId) ??
    (message.author?.id === userId ? message.member : null);
  const user =
    member?.user ??
    message.mentions?.users?.get?.(userId) ??
    message.client?.users?.cache?.get?.(userId);
  const name =
    member?.displayName || user?.globalName || user?.username || "usuario";
  return name;
}

async function fluxerDisplayName(message, guild, userId) {
  let member =
    guild?.members?.get?.(userId) ??
    (message.author?.id === userId ? message.member : null) ??
    message.mentions?.find?.((user) => user.id === userId);

  if (
    (!member?.displayName && !member?.globalName && !member?.user?.globalName) &&
    typeof guild?.members?.fetch === "function"
  ) {
    try {
      member = await guild.members.fetch(userId);
    } catch {
      // The mention may refer to a user who is no longer in this server.
    }
  }

  if (member) {
    return (
      member.displayName ||
      member.user?.globalName ||
      member.user?.username ||
      member.globalName ||
      member.username ||
      userId
    );
  }
  return userId;
}

async function resolveDiscordContent(message, guild) {
  let content = message.content ?? "";
  content = content.replace(
    /<@!?(\d+)>/g,
    (_, id) => `@${discordDisplayName(message, guild, id)}`
  );

  content = content.replace(/<@&(\d+)>/g, (_, id) => {
    const role = guild?.roles?.cache?.get?.(id);
    return `@${role?.name ?? id}`;
  });

  content = content.replace(/<#(\d+)>/g, (_, id) => {
    const channel = guild?.channels?.cache?.get?.(id);
    return `#${channel?.name ?? id}`;
  });

  content = content.replace(/<a?:([\w-]+):\d+>/g, (_, name) => `:${name}:`);
  return content;
}

async function resolveFluxerContent(message, guild) {
  let content = message.content ?? "";
  const userIds = new Set(
    [...content.matchAll(/<@!?(\d+)>/g)].map(([, id]) => id)
  );

  if (userIds.size) {
    const names = new Map();
    for (const id of userIds) {
      names.set(id, await fluxerDisplayName(message, guild, id));
    }
    content = content.replace(
      /<@!?(\d+)>/g,
      (_, id) => `@${names.get(id) ?? id}`
    );
  }

  content = content.replace(/<@&(\d+)>/g, (_, id) => {
    const role = guild?.roles?.get?.(id) ?? guild?.roles?.cache?.get?.(id);
    return `@${role?.name ?? id}`;
  });

  content = content.replace(/<#(\d+)>/g, (_, id) => {
    const channel = guild?.channels?.get?.(id) ?? guild?.channels?.cache?.get?.(id);
    return `#${channel?.name ?? id}`;
  });

  content = content.replace(/<a?:([\w-]+):\d+>/g, (_, name) => `:${name}:`);
  return content;
}

async function discordReplyQuote(message) {
  if (!message.reference?.messageId) return "";
  let referenced = message.referencedMessage;
  if (!referenced) {
    try {
      referenced = await message.fetchReference();
    } catch {
      return "> **Respondiendo a un mensaje**";
    }
  }
  if (!referenced) return "> **Respondiendo a un mensaje**";
  const author =
    referenced.member?.displayName ||
    referenced.author?.globalName ||
    referenced.author?.username ||
    "Alguien";
  const text = referenced.content
    ? truncate(referenced.content.replace(/\s+/g, " "), 300)
    : "[adjunto]";
  return `> **@${author}**\n> ${text.replace(/\n/g, "\n> ")}`;
}

function fluxerReplyQuote(message) {
  const referenced = message.referencedMessage;
  if (!referenced) return "";
  const author =
    referenced.member?.displayName ||
    referenced.author?.globalName ||
    referenced.author?.username ||
    "Alguien";
  const text = referenced.content
    ? truncate(referenced.content.replace(/\s+/g, " "), 300)
    : "[adjunto]";
  return `> **@${author}**\n> ${text.replace(/\n/g, "\n> ")}`;
}

function discordEmbedsToFluxer(message) {
  const embeds = [];
  for (const embed of message.embeds ?? []) {
    if (!embed || embeds.length >= MAX_EMBEDS) break;
    const builder = new FluxerEmbedBuilder();
    let hasContent = false;

    if (embed.title) {
      builder.setTitle(truncate(embed.title, 256));
      hasContent = true;
    }
    if (embed.description) {
      builder.setDescription(truncate(embed.description, 4096));
      hasContent = true;
    }
    if (embed.url) {
      builder.setURL(embed.url);
      hasContent = true;
    }
    if (typeof embed.color === "number") {
      builder.setColor(embed.color);
      hasContent = true;
    }
    if (embed.timestamp) {
      const date = new Date(embed.timestamp);
      if (!Number.isNaN(date.getTime())) {
        builder.setTimestamp(date);
        hasContent = true;
      }
    }
    if (embed.author?.name) {
      builder.setAuthor({
        name: truncate(embed.author.name, 256),
        url: embed.author.url ?? undefined,
        iconURL: embed.author.iconURL ?? undefined
      });
      hasContent = true;
    }
    if (embed.footer?.text) {
      builder.setFooter({
        text: truncate(embed.footer.text, 2048),
        iconURL: embed.footer.iconURL ?? undefined
      });
      hasContent = true;
    }
    if (embed.image?.url) {
      builder.setImage(embed.image.url);
      hasContent = true;
    }
    if (embed.thumbnail?.url) {
      builder.setThumbnail(embed.thumbnail.url);
      hasContent = true;
    }
    if (Array.isArray(embed.fields) && embed.fields.length) {
      const fields = embed.fields.slice(0, 25).map((field) => ({
        name: truncate(field.name, 256),
        value: truncate(field.value, 1024),
        inline: !!field.inline
      }));
      builder.addFields(...fields);
      hasContent = true;
    }

    if (hasContent) embeds.push(builder);
  }
  return embeds;
}

function fluxerEmbedsToDiscord(message) {
  const embeds = [];
  for (const embed of message.embeds ?? []) {
    if (!embed || embeds.length >= MAX_EMBEDS) break;
    const builder = new DiscordEmbedBuilder();
    let hasContent = false;

    if (embed.title) {
      builder.setTitle(truncate(embed.title, 256));
      hasContent = true;
    }
    if (embed.description) {
      builder.setDescription(truncate(embed.description, 4096));
      hasContent = true;
    }
    if (embed.url) {
      builder.setURL(embed.url);
      hasContent = true;
    }
    if (typeof embed.color === "number") {
      builder.setColor(embed.color);
      hasContent = true;
    }
    if (embed.timestamp) {
      const date =
        embed.timestamp instanceof Date
          ? embed.timestamp
          : new Date(embed.timestamp);
      if (!Number.isNaN(date.getTime())) {
        builder.setTimestamp(date);
        hasContent = true;
      }
    }
    if (embed.author?.name) {
      builder.setAuthor({
        name: truncate(embed.author.name, 256),
        url: embed.author.url ?? undefined,
        iconURL: embed.author.iconUrl ?? undefined
      });
      hasContent = true;
    }
    if (embed.footer?.text) {
      builder.setFooter({
        text: truncate(embed.footer.text, 2048),
        iconURL: embed.footer.iconUrl ?? undefined
      });
      hasContent = true;
    }
    if (embed.image?.url) {
      builder.setImage(embed.image.url);
      hasContent = true;
    }
    if (embed.thumbnail?.url) {
      builder.setThumbnail(embed.thumbnail.url);
      hasContent = true;
    }
    if (Array.isArray(embed.fields) && embed.fields.length) {
      const fields = embed.fields.slice(0, 25).map((field) => ({
        name: truncate(field.name, 256),
        value: truncate(field.value, 1024),
        inline: !!field.inline
      }));
      builder.addFields(...fields);
      hasContent = true;
    }

    if (hasContent) embeds.push(builder);
  }
  return embeds;
}

function discordAttachmentsToFluxer(message) {
  const files = [];
  for (const attachment of message.attachments?.values?.() ?? []) {
    if (!attachment?.url || files.length >= MAX_ATTACHMENTS) break;
    files.push({
      name: attachment.name || "archivo",
      url: attachment.url
    });
  }
  return files;
}

async function readResponseBody(response, maxBytes) {
  if (!response.body) return Buffer.alloc(0);

  const contentLength = Number(response.headers?.get?.("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    await response.body.cancel?.();
    return null;
  }

  const reader = response.body.getReader?.();
  if (!reader) {
    await response.body.cancel?.();
    return null;
  }

  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      if (size + chunk.length > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(chunk);
      size += chunk.length;
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, size);
}

async function fluxerAttachmentsToDiscord(message, maxBytes) {
  const files = [];
  const fallback = [];
  let total = 0;

  for (const attachment of message.attachments?.values?.() ?? []) {
    if (files.length >= MAX_ATTACHMENTS) break;
    if (!attachment?.url) continue;
    const remaining = maxBytes - total;
    if (remaining <= 0) {
      fallback.push(attachment.url);
      continue;
    }

    try {
      const response = await fetch(attachment.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const buffer = await readResponseBody(response, remaining);
      if (buffer === null) {
        fallback.push(attachment.url);
        continue;
      }
      total += buffer.length;
      files.push({
        buffer,
        name: attachment.filename || "archivo"
      });
    } catch {
      fallback.push(attachment.url);
    }
  }

  return { files, fallback };
}

function webhookIdentity(message) {
  const member = message.member;
  const user = message.author;
  const username = truncate(
    member?.displayName ||
      user?.globalName ||
      user?.username ||
      "Desconocidx",
    80
  );
  let avatarUrl = null;
  try {
    avatarUrl =
      member?.displayAvatarURL?.({ size: 256 }) ||
      user?.displayAvatarURL?.({ size: 256 }) ||
      null;
  } catch {
    avatarUrl = null;
  }
  return { username, avatarUrl };
}

async function buildFluxerPayload(message, guild) {
  const content = await resolveDiscordContent(message, guild);
  const quote = await discordReplyQuote(message);
  const body = [quote, content].filter(Boolean).join("\n\n");
  const embeds = discordEmbedsToFluxer(message);
  const files = discordAttachmentsToFluxer(message);
  const identity = webhookIdentity(message);

  if (!body && embeds.length === 0 && files.length === 0) return null;
  return { content: body, embeds, files, identity };
}

async function buildDiscordPayload(message, guild, maxAttachmentBytes) {
  const content = await resolveFluxerContent(message, guild);
  const quote = fluxerReplyQuote(message);
  const { files, fallback } = await fluxerAttachmentsToDiscord(
    message,
    maxAttachmentBytes
  );
  const fallbackText = fallback.length
    ? fallback.map((url) => `📎 ${url}`).join("\n")
    : "";
  const body = [quote, content, fallbackText].filter(Boolean).join("\n\n");
  const embeds = fluxerEmbedsToDiscord(message);
  const identity = webhookIdentity(message);

  if (!body && embeds.length === 0 && files.length === 0) return null;
  return { content: body, embeds, files, identity };
}

module.exports = {
  DISCORD_CONTENT_LIMIT,
  FLUXER_CONTENT_LIMIT,
  buildFluxerPayload,
  buildDiscordPayload,
  splitMessage
};
