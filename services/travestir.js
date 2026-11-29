const config = require("../config");
const { hasRole } = require("../utils/permissions");
const { userTag, fetchAllMembers } = require("../utils/fluxer");

const TAG = "🏳️‍⚧️ [travestir]";

function roleTraviata() {
  return config.roles.traviatense;
}

function roleBot() {
  return config.roles.bot;
}

function role200kg() {
  return config.roles.admin200kg;
}

function excluded(member) {
  return member.user.bot || member.roles.cache.has(roleBot());
}

function canUse(value) {
  return hasRole(value, role200kg());
}

async function assignAll(guild) {
  const members = await fetchAllMembers(guild);
  let added = 0;
  let already = 0;
  let skipped = 0;
  let failed = 0;

  const targets = [];

  for (const member of members) {
    if (excluded(member)) {
      skipped++;
      continue;
    }
    if (member.roles.cache.has(roleTraviata())) {
      already++;
      continue;
    }
    targets.push(member);
  }

  for (let i = 0; i < targets.length; i += 10) {
    const batch = targets.slice(i, i + 10);
    const results = await Promise.allSettled(
      batch.map((member) => member.roles.add(roleTraviata()))
    );

    results.forEach((result, index) => {
      if (result.status === "fulfilled") {
        added++;
        return;
      }

      failed++;
      console.error(
        `${TAG} ⚠️ ${userTag(batch[index].user)}: ${
          result.reason?.message ?? result.reason
        }`
      );
    });
  }

  console.log(
    `${TAG} ✅ ${added} con rol, ${already} ya lo tenían, ${skipped} omitidos, ${failed} fallaron`
  );
  return { total: members.length, added, already, skipped, failed };
}

function start(client) {
  client.on("guildMemberAdd", async (member) => {
    if (excluded(member) || member.roles.cache.has(roleTraviata())) return;
    try {
      await member.roles.add(roleTraviata());
      console.log(`${TAG} ✅ ${userTag(member.user)} recibió el rol`);
    } catch (err) {
      console.error(
        `${TAG} ⚠️ no pude dar el rol a ${userTag(member.user)}: ${err.message}`
      );
    }
  });
}

module.exports = {
  roleTraviata,
  roleBot,
  role200kg,
  canUse,
  assignAll,
  start
};
