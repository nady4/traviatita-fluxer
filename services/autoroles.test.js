process.env.TOKEN ||= "test-token";

const assert = require("node:assert/strict");
const test = require("node:test");
const config = require("../config");
const { ensureConfiguredRoles } = require("./autoroles");

test("identity role message keeps chaser and femboy below cis", () => {
  const identity = config.roleGroups.find((group) => group.id === "identidad");
  const names = identity.roles.map((role) => role.name);
  const cisIndex = names.indexOf("cis");

  assert.deepEqual(names.slice(cisIndex + 1, cisIndex + 3), ["chaser", "femboy"]);
  assert.deepEqual(
    identity.roles.slice(cisIndex + 1, cisIndex + 3).map((role) => role.emoji),
    [":orange_heart:", ":brown_heart:"]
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