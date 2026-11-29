const assert = require("node:assert/strict");
const test = require("node:test");
const { buildFluxerPayload } = require("./format");

test("Discord user mentions include the display name and username", async () => {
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

  assert.equal(payload.content, "Hola @Visible Name (account_name)");
});