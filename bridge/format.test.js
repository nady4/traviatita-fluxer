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

test("oversized Fluxer attachments are cancelled as soon as they exceed the limit", async () => {
  let cancelled = false;
  let arrayBufferCalled = false;
  const body = new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(3));
      controller.enqueue(new Uint8Array(3));
    },
    cancel() {
      cancelled = true;
    }
  });
  const originalFetch = global.fetch;
  global.fetch = async () => ({
    ok: true,
    body,
    headers: { get: () => null },
    arrayBuffer: async () => {
      arrayBufferCalled = true;
      return new Uint8Array(6).buffer;
    }
  });

  try {
    const payload = await buildDiscordPayload(
      {
        content: "",
        author: { username: "sender" },
        mentions: [],
        attachments: new Map([
          ["file", { url: "https://example.test/large", filename: "large.bin" }]
        ]),
        embeds: []
      },
      null,
      4
    );

    assert.equal(payload.files.length, 0);
    assert.match(payload.content, /https:\/\/example\.test\/large/);
    assert.equal(cancelled, true);
    assert.equal(arrayBufferCalled, false);
  } finally {
    global.fetch = originalFetch;
  }
});

test("Fluxer attachment downloads share the configured total size limit", async () => {
  const responses = [
    new Response(Uint8Array.from([1, 2, 3])),
    new Response(Uint8Array.from([4, 5]))
  ];
  const originalFetch = global.fetch;
  global.fetch = async () => responses.shift();

  try {
    const payload = await buildDiscordPayload(
      {
        content: "",
        author: { username: "sender" },
        mentions: [],
        attachments: new Map([
          ["first", { url: "https://example.test/first", filename: "first.bin" }],
          ["second", { url: "https://example.test/second", filename: "second.bin" }]
        ]),
        embeds: []
      },
      null,
      4
    );

    assert.equal(payload.files.length, 1);
    assert.deepEqual(payload.files[0].buffer, Buffer.from([1, 2, 3]));
    assert.match(payload.content, /https:\/\/example\.test\/second/);
  } finally {
    global.fetch = originalFetch;
  }
});