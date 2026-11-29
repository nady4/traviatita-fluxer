const assert = require("node:assert/strict");
const test = require("node:test");
const { MessageType } = require("discord.js");
const { Mirror } = require("./mirror");

const discordGuildId = "discord-guild";
const fluxerGuildId = "fluxer-guild";

function makeMirror() {
  return new Mirror({
    discordClient: { user: { id: "discord-bridge-bot" } },
    fluxerClient: { user: { id: "fluxer-bridge-bot" } },
    discordGuild: { id: discordGuildId },
    fluxerGuild: { id: fluxerGuildId },
    mapping: {},
    webhooks: {},
    queues: {},
    messageStore: {},
    config: { maxAttachmentMb: 24 }
  });
}

test("Discord messages from other bots are mirrored, but bridge/webhook posts are not", () => {
  const mirror = makeMirror();
  const message = {
    guildId: discordGuildId,
    type: MessageType.Default,
    author: { id: "other-discord-bot", bot: true },
    webhookId: null,
    system: false
  };

  assert.equal(mirror.shouldMirrorDiscord(message), true);
  assert.equal(
    mirror.shouldMirrorDiscord({
      ...message,
      author: { id: "discord-bridge-bot", bot: true }
    }),
    false
  );
  assert.equal(
    mirror.shouldMirrorDiscord({ ...message, webhookId: "bridge-hook" }),
    false
  );
});

test("Fluxer messages from other bots are mirrored, but bridge/webhook posts are not", () => {
  const mirror = makeMirror();
  const message = {
    guildId: fluxerGuildId,
    type: 0,
    author: { id: "other-fluxer-bot", bot: true, system: false },
    webhookId: null
  };

  assert.equal(mirror.shouldMirrorFluxer(message), true);
  assert.equal(
    mirror.shouldMirrorFluxer({
      ...message,
      author: { id: "fluxer-bridge-bot", bot: true }
    }),
    false
  );
  assert.equal(
    mirror.shouldMirrorFluxer({ ...message, webhookId: "bridge-hook" }),
    false
  );
});