const {
  Events: DiscordEvents,
  MessageType: DiscordMessageType
} = require("discord.js");
const { Events: FluxerEvents } = require("@fluxerjs/core");
const {
  buildFluxerPayload,
  buildDiscordPayload,
  DISCORD_CONTENT_LIMIT,
  FLUXER_CONTENT_LIMIT,
  splitMessage
} = require("./format");
const { isSystemMessage } = require("../utils/fluxer");

const DISCORD_ALLOWED_TYPES = new Set([
  DiscordMessageType.Default,
  DiscordMessageType.Reply
]);
const FLUXER_ALLOWED_TYPES = new Set([0, 19]);

class Mirror {
  constructor({
    discordClient,
    fluxerClient,
    discordGuild,
    fluxerGuild,
    mapping,
    webhooks,
    queues,
    messageStore,
    config
  }) {
    this.discordClient = discordClient;
    this.fluxerClient = fluxerClient;
    this.discordGuild = discordGuild;
    this.fluxerGuild = fluxerGuild;
    this.mapping = mapping;
    this.webhooks = webhooks;
    this.queues = queues;
    this.messageStore = messageStore;
    this.config = config;
    this.channels = new Map();
    this.maxAttachmentBytes = config.maxAttachmentMb * 1024 * 1024;
  }

  start() {
    this.discordClient.on(DiscordEvents.MessageCreate, (message) => {
      this.handleDiscordCreate(message);
    });
    this.discordClient.on(
      DiscordEvents.MessageUpdate,
      (oldMessage, newMessage) => {
        this.handleDiscordUpdate(oldMessage, newMessage);
      }
    );
    this.discordClient.on(DiscordEvents.MessageDelete, (message) => {
      this.handleDiscordDelete(message);
    });

    this.fluxerClient.on(FluxerEvents.MessageCreate, (message) => {
      this.handleFluxerCreate(message);
    });
    this.fluxerClient.on(
      FluxerEvents.MessageUpdate,
      (oldMessage, newMessage) => {
        this.handleFluxerUpdate(oldMessage, newMessage);
      }
    );
    this.fluxerClient.on(FluxerEvents.MessageDelete, (message) => {
      this.handleFluxerDelete(message);
    });
  }

  shouldMirrorDiscord(message) {
    if (!message?.guildId || message.guildId !== this.discordGuild.id) {
      return false;
    }
    if (
      message.author?.id === this.discordClient.user?.id ||
      message.webhookId ||
      message.system
    ) {
      return false;
    }
    return DISCORD_ALLOWED_TYPES.has(message.type);
  }

  shouldMirrorFluxer(message) {
    if (!message?.guildId || message.guildId !== this.fluxerGuild.id) {
      return false;
    }
    if (
      message.author?.id === this.fluxerClient.user?.id ||
      message.webhookId ||
      message.author?.system
    ) {
      return false;
    }
    if (isSystemMessage(message)) return false;
    return FLUXER_ALLOWED_TYPES.has(Number(message.type ?? 0));
  }

  async handleDiscordCreate(message) {
    try {
      if (!this.shouldMirrorDiscord(message)) return;
      const targetChannelId = this.mapping.discordToFluxer.get(
        message.channelId
      );
      if (!targetChannelId) return;

      const payload = await buildFluxerPayload(message, this.discordGuild);
      if (!payload) return;

      const channel = await this.getFluxerChannel(targetChannelId);
      if (!channel) return;

      const targets = await this.sendToPlatform("fluxer", channel, payload);
      if (targets.length) {
        this.messageStore.set(`discord:${message.id}`, {
          targets,
          createdAt: Date.now()
        });
        this.debugLog("discord->fluxer", message, targets);
      }
    } catch (err) {
      this.error("discord->fluxer", message, err);
    }
  }

  async handleFluxerCreate(message) {
    try {
      if (!this.shouldMirrorFluxer(message)) return;
      const targetChannelId = this.mapping.fluxerToDiscord.get(
        message.channelId
      );
      if (!targetChannelId) return;

      const payload = await buildDiscordPayload(
        message,
        this.fluxerGuild,
        this.maxAttachmentBytes
      );
      if (!payload) return;

      const channel = await this.getDiscordChannel(targetChannelId);
      if (!channel) return;

      const targets = await this.sendToPlatform("discord", channel, payload);
      if (targets.length) {
        this.messageStore.set(`fluxer:${message.id}`, {
          targets,
          createdAt: Date.now()
        });
        this.debugLog("fluxer->discord", message, targets);
      }
    } catch (err) {
      this.error("fluxer->discord", message, err);
    }
  }

  async handleDiscordUpdate(_oldMessage, newMessage) {
    try {
      let message = newMessage;
      if (message.partial) {
        try {
          message = await message.fetch();
        } catch {
          return;
        }
      }
      if (!this.shouldMirrorDiscord(message)) return;

      const sourceKey = `discord:${message.id}`;
      const entry = this.messageStore.get(sourceKey);
      if (!entry?.targets?.length) return;

      const payload = await buildFluxerPayload(message, this.discordGuild);
      await this.updateTargets(sourceKey, entry, "fluxer", payload);
    } catch (err) {
      this.error("discord update", null, err);
    }
  }

  async handleFluxerUpdate(_oldMessage, newMessage) {
    try {
      let message = newMessage;
      if (message.partial) {
        try {
          message = await message.fetch();
        } catch {
          return;
        }
      }
      if (!this.shouldMirrorFluxer(message)) return;

      const sourceKey = `fluxer:${message.id}`;
      const entry = this.messageStore.get(sourceKey);
      if (!entry?.targets?.length) return;

      const payload = await buildDiscordPayload(
        message,
        this.fluxerGuild,
        this.maxAttachmentBytes
      );
      await this.updateTargets(sourceKey, entry, "discord", payload);
    } catch (err) {
      this.error("fluxer update", null, err);
    }
  }

  async handleDiscordDelete(message) {
    try {
      const sourceKey = `discord:${message.id}`;
      const entry = this.messageStore.get(sourceKey);
      if (!entry?.targets?.length) return;
      await this.deleteTargets(entry);
      this.messageStore.delete(sourceKey);
    } catch (err) {
      this.error("discord delete", null, err);
    }
  }

  async handleFluxerDelete(message) {
    try {
      const sourceKey = `fluxer:${message.id}`;
      const entry = this.messageStore.get(sourceKey);
      if (!entry?.targets?.length) return;
      await this.deleteTargets(entry);
      this.messageStore.delete(sourceKey);
    } catch (err) {
      this.error("fluxer delete", null, err);
    }
  }

  async sendToPlatform(platform, channel, payload) {
    const limit =
      platform === "discord" ? DISCORD_CONTENT_LIMIT : FLUXER_CONTENT_LIMIT;
    const delay =
      platform === "discord"
        ? this.config.queueMsDiscord
        : this.config.queueMsFluxer;
    const chunks = splitMessage(payload.content, limit);
    const contents = chunks.length ? chunks : [""];
    const targets = [];

    await this.queues.run(
      `${platform}:${channel.id}`,
      delay,
      async () => {
        for (let index = 0; index < contents.length; index += 1) {
          const options = {
            content: contents[index] || undefined,
            username: payload.identity.username,
            allowedMentions: { parse: [] }
          };

          if (platform === "discord") {
            options.avatarURL = payload.identity.avatarUrl ?? undefined;
          } else {
            options.avatarUrl = payload.identity.avatarUrl ?? undefined;
          }

          if (index === 0 && payload.embeds.length) {
            options.embeds = payload.embeds;
          }

          const files = index === 0 ? payload.files : [];

          try {
            const result = await this.sendChunk(
              platform,
              channel,
              options,
              files
            );
            if (result?.sent) {
              targets.push({
                platform,
                channelId: channel.id,
                messageId: result.sent.id,
                webhookId: result.webhook.id
              });
            }
          } catch (err) {
            this.error(`${platform} send`, null, err);
            break;
          }
        }
      }
    );

    return targets;
  }

  async sendChunk(platform, channel, options, files = []) {
    let lastError = null;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const webhook = await this.getWebhook(platform, channel);
      try {
        let sent;
        if (platform === "discord") {
          sent = files.length
            ? await this.sendDiscordWebhookWithFiles(
                webhook,
                options,
                files
              )
            : await webhook.send({ ...options, wait: true });
        } else {
          sent = await webhook.send(
            files.length ? { ...options, files } : options,
            true
          );
        }
        return { sent, webhook };
      } catch (err) {
        lastError = err;
        if (attempt === 0 && this.isInvalidWebhookError(err)) {
          this.webhooks.invalidate(platform, channel.id);
          continue;
        }
        throw err;
      }
    }

    throw lastError;
  }

  async sendDiscordWebhookWithFiles(webhook, options, files) {
    if (!webhook?.id || !webhook?.token) {
      throw new Error("webhook de Discord sin token");
    }

    const form = new FormData();
    const payload = {
      content: options.content,
      username: options.username,
      avatar_url: options.avatarURL,
      embeds: options.embeds?.map((embed) =>
        typeof embed?.toJSON === "function" ? embed.toJSON() : embed
      ),
      allowed_mentions: options.allowedMentions
    };

    form.append("payload_json", JSON.stringify(payload));

    files.forEach((file, index) => {
      form.append(
        `files[${index}]`,
        new Blob([file.buffer], { type: "application/octet-stream" }),
        file.name
      );
    });

    const url = `https://discord.com/api/v10/webhooks/${
      webhook.id
    }/${encodeURIComponent(webhook.token)}?wait=true`;
    const response = await fetch(url, { method: "POST", body: form });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`Discord webhook ${response.status}: ${text}`);
    }

    return response.json();
  }

  async updateTargets(sourceKey, entry, platform, payload) {
    if (!payload) {
      await this.deleteTargets(entry);
      this.messageStore.delete(sourceKey);
      return;
    }

    const limit =
      platform === "discord" ? DISCORD_CONTENT_LIMIT : FLUXER_CONTENT_LIMIT;
    const chunks = splitMessage(payload.content, limit);
    const contents = chunks.length ? chunks : [""];
    const targets = entry.targets ?? [];

    if (contents.length !== targets.length) {
      const channelId = targets[0]?.channelId;
      await this.deleteTargets(entry);
      if (!channelId) {
        this.messageStore.delete(sourceKey);
        return;
      }

      const channel = await this.getChannel(platform, channelId);
      if (!channel) {
        this.messageStore.delete(sourceKey);
        return;
      }

      const newTargets = await this.sendToPlatform(
        platform,
        channel,
        payload
      );
      if (newTargets.length) {
        this.messageStore.set(sourceKey, {
          ...entry,
          targets: newTargets
        });
      } else {
        this.messageStore.delete(sourceKey);
      }
      return;
    }

    const delay =
      platform === "discord"
        ? this.config.queueMsDiscord
        : this.config.queueMsFluxer;

    for (let index = 0; index < targets.length; index += 1) {
      const target = targets[index];
      await this.queues.run(
        `${platform}:${target.channelId}`,
        delay,
        async () => {
          const channel = await this.getChannel(
            platform,
            target.channelId
          );
          if (!channel) return;

          const webhook = await this.getWebhook(platform, channel);
          const options = {
            content: contents[index] || "",
            allowedMentions: { parse: [] }
          };
          if (index === 0) options.embeds = payload.embeds;

          try {
            await webhook.editMessage(target.messageId, options);
          } catch (err) {
            if (
              this.isInvalidWebhookError(err) ||
              err.code === 10008 ||
              err.status === 404
            ) {
              return;
            }
            this.error(`${platform} edit`, null, err);
          }
        }
      );
    }
  }

  async deleteTargets(entry) {
    for (const target of entry.targets ?? []) {
      const delay =
        target.platform === "discord"
          ? this.config.queueMsDiscord
          : this.config.queueMsFluxer;

      await this.queues.run(
        `${target.platform}:${target.channelId}`,
        delay,
        async () => {
          const channel = await this.getChannel(
            target.platform,
            target.channelId
          );
          if (!channel) return;

          const webhook = await this.getWebhook(target.platform, channel);
          try {
            await webhook.deleteMessage(target.messageId);
          } catch (err) {
            if (err.code === 10008 || err.status === 404) return;
            this.error(`${target.platform} delete`, null, err);
          }
        }
      );
    }
  }

  async getChannel(platform, channelId) {
    const key = `${platform}:${channelId}`;
    if (this.channels.has(key)) return this.channels.get(key);

    let channel = null;
    if (platform === "discord") {
      channel =
        this.discordGuild.channels.cache.get(channelId) ??
        (await this.discordGuild.channels
          .fetch(channelId)
          .catch(() => null));
    } else {
      channel =
        this.fluxerGuild.channels.get(channelId) ??
        (await this.fluxerGuild
          .fetchChannels()
          .catch(() => []))
          .find((item) => item.id === channelId) ??
        null;
    }

    if (channel) this.channels.set(key, channel);
    return channel;
  }

  getDiscordChannel(channelId) {
    return this.getChannel("discord", channelId);
  }

  getFluxerChannel(channelId) {
    return this.getChannel("fluxer", channelId);
  }

  getWebhook(platform, channel) {
    return platform === "discord"
      ? this.webhooks.getDiscord(channel.id, channel)
      : this.webhooks.getFluxer(channel.id, channel);
  }

  isInvalidWebhookError(err) {
    return (
      err?.status === 404 ||
      err?.status === 401 ||
      err?.code === 10015 ||
      err?.code === 10008
    );
  }

  debugLog(direction, message, targets) {
    if (!this.config.debug) return;
    const ids = targets.map((target) => target.messageId).join(",");
    console.log(
      `[bridge] ${direction} channel=${message.channelId} user=${
        message.author?.id ?? "?"
      } -> ${ids}`
    );
  }

  error(context, message, err) {
    const detail = err?.message ?? String(err);
    const channel = message?.channelId ? ` channel=${message.channelId}` : "";
    console.error(`⚠️ [bridge] ${context}${channel}:`, detail);
  }
}

module.exports = { Mirror };
