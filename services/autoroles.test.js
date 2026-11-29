process.env.TOKEN ||= "test-token";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  adoptExistingMessages,
  markRoleMessagesCurrent,
  shouldRebuildRoleMessages
} = require("./autoroles");

test("role menus without a persisted layout version are not recreated", () => {
  const state = {};

  assert.equal(shouldRebuildRoleMessages(state), false);
  state._roleMessageLayoutVersion = 0;
  assert.equal(shouldRebuildRoleMessages(state), true);
  markRoleMessagesCurrent(state);
  assert.equal(shouldRebuildRoleMessages(state), false);
});

test("existing role messages replace IDs lost during redeploy", () => {
  const state = { "paises-1": "11111111111111111" };
  const groups = [{ id: "paises-1" }];
  const existing = new Map([
    ["paises-1", { id: "22222222222222222" }]
  ]);

  assert.equal(adoptExistingMessages(groups, existing, state), 1);
  assert.equal(state["paises-1"], "22222222222222222");
});

test("existing role messages keep their saved ID when it still matches", () => {
  const state = { "paises-1": "22222222222222222" };
  const groups = [{ id: "paises-1" }];
  const existing = new Map([
    ["paises-1", { id: "22222222222222222" }]
  ]);

  assert.equal(adoptExistingMessages(groups, existing, state), 0);
  assert.equal(state["paises-1"], "22222222222222222");
});