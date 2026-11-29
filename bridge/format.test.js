const assert = require("node:assert/strict");
const test = require("node:test");
const { buildDiscordPayload, buildFluxerPayload } = require("./format");

test("Discord user mentions show only the display name", async () => {
  const user = {
    id: "12345678901234567",
    username: "account_name",
    globalName: "Visible Name"
  };
  const message = {
    content: "Hola <@!12345678901234567>",
    author: { id: "23456789012345678", username: "sender" },
    mentions: {
      members: new Map(),
      users: new Map([[user.id, user]])
    },
    attachments: new Map(),
    embeds: [],
    reference: null,
    client: { users: { cache: new Map() } }
  };

  const payload = await buildFluxerPayload(message, null);

  assert.equal(payload.content, "Hola @Visible Name");
});

test("Fluxer mentions use the mentioned user's display name", async () => {
  const userId = "12345678901234567";
  const message = {
    content: `Hola <@${userId}>`,
    author: { id: "23456789012345678", username: "sender" },
    mentions: [
      {
        id: userId,
        globalName: "Fluxer Display Name",
        username: "account_name"
      }
    ],
    attachments: new Map(),
    embeds: []
  };
  const guild = {
    members: {
      get: () => null
    }
  };

  const payload = await buildDiscordPayload(message, guild, 1024);

  assert.equal(payload.content, "Hola @Fluxer Display Name");
});

test("Fluxer mentions fetch a missing guild member for its display name", async () => {
  const userId = "12345678901234567";
  const message = {
    content: `Hola <@${userId}>`,
    author: { id: "23456789012345678", username: "sender" },
    mentions: [],
    attachments: new Map(),
    embeds: []
  };
  const guild = {
    members: {
      get: () => null,
      fetch: async () => ({
        displayName: "Fluxer Display Name",
        user: { globalName: "Global Name", username: "account_name" }
      })
    }
  };

  const payload = await buildDiscordPayload(message, guild, 1024);

  assert.equal(payload.content, "Hola @Fluxer Display Name");
});