const { Events } = require("@fluxerjs/core");
const config = require("../config");
const { userTag } = require("../utils/fluxer");

const TAG = "🏳️‍⚧️ [travestir]";

function start(client) {
  client.on(Events.GuildMemberAdd, async (member) => {
    const roleId = config.roles.traviatense;
    const botRoleId = config.roles.bot;
    if (
      !member?.user ||
      member.user.bot ||
      (botRoleId && member.roles.has(botRoleId)) ||
      member.roles.has(roleId)
    ) {
      return;
    }

    try {
      await member.roles.add(roleId);
      console.log(`${TAG} ✅ ${userTag(member.user)} recibió el rol`);
    } catch (err) {
      console.error(
        `${TAG} ⚠️ no pude dar el rol a ${userTag(member.user)}: ${err.message}`
      );
    }
  });
}

module.exports = { start };
