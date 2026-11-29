process.env.TOKEN ||= "test-token";

const assert = require("node:assert/strict");
const test = require("node:test");
const config = require("../config");
const verificaciones = require("./verificaciones");
const { spamKey } = require("./spam");
const { hasRole } = require("../utils/permissions");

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