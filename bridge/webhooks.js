const { Webhook: FluxerWebhook } = require("@fluxerjs/core");
const { sleep } = require("./util");

const CREATE_INTERVAL_MS = {
  discord: 6000,
  fluxer: 1000
};

class WebhookManager {
  constructor({
    discordClient,
    fluxerClient,
    store,
    webhookName,
    debug = false
  }) {
    this.discordClient = discordClient;
    this.fluxerClient = fluxerClient;
    this.store = store;
    this.webhookName = webhookName;
    this.debug = debug;
    this.cache = new Map();
    this.pending = new Map();
    this.lastCreation = { discord: 0, fluxer: 0 };
    this.creationTail = {
      discord: Promise.resolve(),
      fluxer: Promise.resolve()
    };
  }

  key(platform, channelId) {
    return `${platform}:${channelId}`;
  }

  async get(platform, channelId, channel) {
    const key = this.key(platform, channelId);
    if (this.cache.has(key)) return this.cache.get(key);
    if (this.pending.has(key)) return this.pending.get(key);

    const promise = this.getOrCreate(platform, channelId, channel).finally(
      () => this.pending.delete(key)
    );
    this.pending.set(key, promise);
    return promise;
  }

  async getOrCreate(platform, channelId, channel) {
    const key = this.key(platform, channelId);
    const stored = this.store.get(platform, channelId);

    if (stored?.id && stored?.token) {
      try {
        const webhook =
          platform === "discord"
            ? await this.discordClient.fetchWebhook(stored.id, stored.token)
            : new FluxerWebhook(this.fluxerClient, {
                id: stored.id,
                token: stored.token,
                channel_id: channelId,
                guild_id: channel.guildId ?? "",
                name: stored.name ?? this.webhookName,
                type: 1,
                user: {
                  id: this.fluxerClient.user?.id ?? "1",
                  username: "webhook",
                  discriminator: "0",
                  global_name: null,
                  avatar: null,
                  avatar_color: null,
                  flags: 0
                }
              });
        this.cache.set(key, webhook);
        return webhook;
      } catch (err) {
        if (this.debug) {
          console.warn(
            `⚠️ [webhooks] no pude reusar ${key}:`,
            err.message
          );
        }
        this.store.delete(platform, channelId);
      }
    }

    return this.create(platform, channelId, channel);
  }

  create(platform, channelId, channel) {
    const key = this.key(platform, channelId);

    const run = async () => {
      const interval = CREATE_INTERVAL_MS[platform] ?? 1000;
      const wait = this.lastCreation[platform] + interval - Date.now();
      if (wait > 0) await sleep(wait);
      this.lastCreation[platform] = Date.now();

      if (this.debug) {
        console.log(`[webhooks] creando ${key}…`);
      }

      const webhook = await channel.createWebhook({
        name: this.webhookName
      });

      this.store.set(platform, channelId, webhook);
      this.cache.set(key, webhook);

      if (this.debug) {
        console.log(`[webhooks] creado ${key} (${webhook.id})`);
      }
      return webhook;
    };

    const next = this.creationTail[platform].then(run, run);
    this.creationTail[platform] = next.catch(() => {});
    return next;
  }

  invalidate(platform, channelId) {
    const key = this.key(platform, channelId);
    this.cache.delete(key);
    this.store.delete(platform, channelId);
  }

  getDiscord(channelId, channel) {
    return this.get("discord", channelId, channel);
  }

  getFluxer(channelId, channel) {
    return this.get("fluxer", channelId, channel);
  }
}

module.exports = { WebhookManager };
