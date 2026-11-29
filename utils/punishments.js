const { canPunish } = require("./permissions");
const { sendToChannel, userTag } = require("./fluxer");
const { reply } = require("./command");

async function runPunishment({
  message,
  member,
  tag,
  reasonPrefix,
  roleId,
  rolesToRemove = [],
  announcements = () => [],
  messages
}) {
  if (!member) {
    await reply(message, messages.notFound());
    return;
  }

  if (member.user.bot) {
    await reply(message, messages.bot());
    return;
  }

  if (!canPunish(message, member)) {
    await reply(message, messages.hierarchy());
    return;
  }

  const keepsAccess = rolesToRemove.some((id) =>
    member.roles.cache.has(id)
  );

  if (member.roles.cache.has(roleId) && !keepsAccess) {
    await reply(message, messages.already(member));
    return;
  }

  try {
    if (!member.roles.cache.has(roleId)) {
      await member.roles.add(roleId);
    }

    const remove = rolesToRemove.filter((id) =>
      member.roles.cache.has(id)
    );
    for (const id of remove) {
      await member.roles.remove(id);
    }
  } catch (err) {
    console.error(`${tag} ⚠️ ${err.message}`);
    await reply(message, messages.roleError());
    return;
  }

  const payloads = announcements(member);
  const results = await Promise.allSettled(
    payloads.map(({ channelId, content }) =>
      sendToChannel(message.client, channelId, {
        content,
        allowedMentions: { users: [member.id] }
      })
    )
  );

  const failed = results.filter((result) => result.status === "rejected");

  for (const result of failed) {
    console.error(
      `${tag} ⚠️ no pude anunciar: ${result.reason?.message ?? result.reason}`
    );
  }

  console.log(`${tag} ${userTag(message.author)} → ${userTag(member.user)}`);
  await reply(
    message,
    failed.length ? messages.partial(member) : messages.success(member)
  );
}

module.exports = { runPunishment };
