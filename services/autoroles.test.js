process.env.TOKEN ||= "test-token";

const assert = require("node:assert/strict");
const test = require("node:test");
const config = require("../config");
const {
  addRoleReactions,
  ensureConfiguredRoles,
  markRoleMessagesCurrent,
  rebuildMessageIfRequested,
  shouldRebuildRoleMessages
} = require("./autoroles");

test("identity role message keeps chaser and femboy below cis", () => {
  const identity = config.roleGroups.find((group) => group.id === "identidad");
  const names = identity.roles.map((role) => role.name);
  const cisIndex = names.indexOf("cis");

  assert.deepEqual(names.slice(cisIndex + 1, cisIndex + 3), ["chaser", "femboy"]);
  assert.deepEqual(
    identity.roles.slice(cisIndex + 1, cisIndex + 3).map((role) => role.emoji),
    [":orange_heart:", ":white_heart:"]
  );
});

test("configured identity roles are created only when absent", async () => {
  const roles = [];
  const created = [];
  const guild = {
    async fetchRoles() {
      return roles;
    },
    async createRole(options) {
      const role = { id: `role-${created.length + 1}`, name: options.name };
      roles.push(role);
      created.push(role);
      return role;
    }
  };

  await ensureConfiguredRoles(guild);
  await ensureConfiguredRoles(guild);

  assert.deepEqual(created.map((role) => role.name), ["chaser", "femboy"]);
  assert.deepEqual(
    config.roleGroups
      .find((group) => group.id === "identidad")
      .roles.filter((role) => role.createIfMissing)
      .map((role) => role.id),
    ["role-1", "role-2"]
  );
});

test("role menus are recreated once when their reaction layout is outdated", () => {
  const state = {};

  assert.equal(shouldRebuildRoleMessages(state), true);
  markRoleMessagesCurrent(state);
  assert.equal(shouldRebuildRoleMessages(state), false);
});

test("rebuilding a role menu deletes its old message before replacing its ID", async () => {
  let deleted = 0;
  let forgotten = 0;
  const message = {
    async delete() {
      deleted += 1;
    }
  };

  const result = await rebuildMessageIfRequested(message, true, () => {
    forgotten += 1;
  });

  assert.equal(result, null);
  assert.equal(deleted, 1);
  assert.equal(forgotten, 1);
});

test("role menu reactions are added sequentially in configured order", async () => {
  const identity = config.roleGroups.find((group) => group.id === "identidad");
  const roles = identity.roles.map((role, index) => ({
    ...role,
    emoji: `emoji-${index}`
  }));
  const added = [];

  const allAdded = await addRoleReactions(
    { async react(emoji) { added.push(emoji); } },
    { ...identity, roles }
  );

  assert.equal(allAdded, true);
  assert.deepEqual(added, roles.map((role) => role.emoji));
});