const { Events } = require("@fluxerjs/core");
const config = require("../config");
const verificaciones = require("./verificaciones");
const { hasRole } = require("../utils/permissions");
const { sendToChannel, userTag } = require("../utils/fluxer");

const TAG = "✅ [verificar]";

function role100kg() {
  return config.roles.verificado100kg;
}

function role200kg() {
  return config.roles.admin200kg;
}

function channelGeneral() {
  return config.channels.general;
}

const pending = new Set();

function canUse(value) {
  return hasRole(value, role200kg());
}

function announcement(member) {
  return `✅ <@${member.id}> se ha verificado y ahora tiene acceso a los canales NSFW.`;
}

async function announce(client, member) {
  await sendToChannel(client, channelGeneral(), {
    content: announcement(member)
  });
}

function markCommand(memberId) {
  pending.add(memberId);
  setTimeout(() => pending.delete(memberId), 15000).unref();
}

function unmarkCommand(memberId) {
  pending.delete(memberId);
}

function start(client) {
  client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
    const hadRole = hasRole(oldMember, role100kg());
    if (hadRole) return;
    if (!hasRole(newMember, role100kg())) return;
    if (pending.delete(newMember.id)) return;

    const fromTicket = verificaciones.consumeExpectedRoleChange(newMember.id);

    if (!fromTicket) {
      verificaciones.logVerification({
        action: "accepted",
        method: "manual",
        target: newMember.user
      });
    }

    try {
      await announce(client, newMember);
      console.log(
        `${TAG} ✅ ${userTag(newMember.user)} verificado${
          fromTicket ? " por ticket" : " manualmente"
        }`
      );
    } catch (err) {
      console.error(
        `${TAG} ⚠️ no pude anunciar a ${userTag(newMember.user)}: ${err.message}`
      );
    }
  });
}

module.exports = {
  role100kg,
  role200kg,
  channelGeneral,
  canUse,
  announcement,
  announce,
  markCommand,
  unmarkCommand,
  start
};
