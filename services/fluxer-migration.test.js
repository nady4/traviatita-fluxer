process.env.TOKEN ||= "test-token";

const assert = require("node:assert/strict");
const test = require("node:test");
const config = require("../config");
const verificaciones = require("./verificaciones");
const quilombo = require("./quilombo");
const travestir = require("./travestir");
const verificar = require("./verificar");
const { spamKey } = require("./spam");
const {
  adminRoleIds,
  hasAdminRole,
  hasRole,
  isStaff
} = require("../utils/permissions");
const { defineCommand } = require("../utils/command");

test("role checks accept Fluxer's direct role manager and the cached form", () => {
  assert.equal(
    hasRole({ roles: { has: (id) => id === "role-1" }, guild: {} }, "role-1"),
    true
  );
  assert.equal(
    hasRole({ roles: { cache: new Set(["role-2"]) }, guild: {} }, "role-2"),
    true
  );
});

test("500kg can use Fluxer commands and service checks reserved for 200kg", async () => {
  const [role500kg, role200kg] = adminRoleIds();
  assert.ok(role500kg);
  assert.ok(role200kg);

  const member = {
    roles: { has: (id) => id === role500kg },
    guild: {}
  };
  assert.equal(hasAdminRole(member), true);
  assert.equal(isStaff({
    author: { id: "actor" },
    guild: { ownerId: "owner" },
    member
  }), true);
  assert.equal(quilombo.canReset(member), true);
  assert.equal(travestir.canUse(member), true);
  assert.equal(verificar.canUse(member), true);

  let ran = false;
  const command = defineCommand({
    name: "guarded",
    guildOnly: true,
    roles: adminRoleIds(),
    run: async () => {
      ran = true;
    }
  });
  const replies = [];
  await command.execute({
    guild: { id: "guild" },
    author: { id: "actor" },
    member,
    reply: async (payload) => replies.push(payload)
  });

  assert.equal(ran, true);
  assert.deepEqual(replies, []);
});

test("verification channels are excluded from activity logging and spam checks", () => {
  assert.equal(
    verificaciones.isVerificationChannel(config.channels.verificacion),
    true
  );
  assert.equal(verificaciones.isVerificationChannel("unrelated-channel"), false);
});

test("spam keys are stable when attachment order changes", () => {
  const first = {
    author: { id: "user-1" },
    content: "repeated",
    attachments: new Map([
      ["a", { url: "https://example.test/a" }],
      ["b", { url: "https://example.test/b" }]
    ])
  };
  const second = {
    ...first,
    attachments: new Map([
      ["b", { url: "https://example.test/b" }],
      ["a", { url: "https://example.test/a" }]
    ])
  };

  assert.equal(spamKey(first), spamKey(second));
});