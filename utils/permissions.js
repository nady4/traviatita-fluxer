const config = require("../config");
const { highestPosition } = require("./fluxer");

function memberOf(value) {
  if (!value) return null;
  if (value.member !== undefined) return value.member;
  if (value.roles && value.guild) return value;
  return null;
}

function guildOf(value) {
  if (!value) return null;
  if (value.guild !== undefined) return value.guild;
  return value.guild ?? null;
}

function userIdOf(value) {
  if (!value) return null;
  return value.user?.id ?? value.author?.id ?? value.id ?? null;
}

function adminRoleIds() {
  return [config.roles.admin500kg, config.roles.admin200kg].filter(Boolean);
}

function staffRoleIds() {
  return [...adminRoleIds(), config.roles.admin150kg].filter(Boolean);
}

function hasRole(value, roleId) {
  if (!roleId) return false;
  const member = memberOf(value);
  return (
    member?.roles?.has?.(roleId) ??
    member?.roles?.cache?.has?.(roleId) ??
    false
  );
}

function hasAnyRole(value, roleIds) {
  return roleIds.filter(Boolean).some((id) => hasRole(value, id));
}

function hasAdminRole(value) {
  return hasAnyRole(value, adminRoleIds());
}

function isStaff(value) {
  const guild = guildOf(value);
  const userId = userIdOf(value);
  if (!guild || !userId) return false;

  return guild.ownerId === userId || hasAnyRole(value, staffRoleIds());
}

function canPunish(actor, targetMember) {
  const guild = guildOf(actor);
  const actorId = userIdOf(actor);
  if (!guild || !actorId || !targetMember) return false;
  if (targetMember.id === guild.ownerId) return false;
  if (actorId === guild.ownerId) return true;

  const actorMember = memberOf(actor);
  const actorPosition = highestPosition(actorMember);
  const targetPosition = highestPosition(targetMember);

  return (
    Number.isInteger(actorPosition) &&
    Number.isInteger(targetPosition) &&
    actorPosition > targetPosition
  );
}

module.exports = {
  hasRole,
  hasAnyRole,
  adminRoleIds,
  hasAdminRole,
  isStaff,
  canPunish,
  staffRoleIds
};
