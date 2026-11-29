const { hasRole } = require("./permissions");
const { displayName } = require("./fluxer");

const GUILD_ONLY_MESSAGE = "Este comando solo sirve dentro de un servidor.";
const ROLE_MESSAGE = "🚫 No tenés permiso para usar este comando.";

async function reply(message, content, options = {}) {
  const payload = {
    content,
    allowedMentions: { parse: [] },
    ...options
  };

  try {
    return await message.reply(payload);
  } catch {
    return message.channel.send(payload).catch(() => null);
  }
}

function resolveRoles(roles) {
  return typeof roles === "function" ? roles() : roles;
}

function defineCommand({
  name,
  aliases = [],
  guildOnly = false,
  roles = [],
  guildMessage,
  roleMessage,
  run
}) {
  return {
    name,
    aliases,

    async execute(message, args = [], raw = "") {
      const guild = message.guild;
      const user = message.author;

      if (guildOnly && !guild) {
        await reply(message, guildMessage ?? GUILD_ONLY_MESSAGE);
        return;
      }

      let member = message.member;
      if (guild && !member) {
        member = await guild.members
          .fetch(user.id)
          .catch(() => null);
      }

      const required = resolveRoles(roles).filter(Boolean);
      if (required.length > 0 && !required.some((id) => hasRole(member, id))) {
        await reply(message, roleMessage ?? ROLE_MESSAGE);
        return;
      }

      await run({
        message,
        args,
        raw,
        member,
        guild,
        channel: message.channel,
        client: message.client,
        user
      });
    }
  };
}

function parseArgs(content, prefixLength = 1) {
  const withoutPrefix = content.slice(prefixLength);
  const match = withoutPrefix.match(/^(\S+)(?:\s+([\s\S]*))?$/);
  if (!match) return { name: "", args: [], raw: "" };

  const name = match[1].toLowerCase();
  const raw = (match[2] ?? "").trim();
  const args = raw ? raw.split(/\s+/).filter(Boolean) : [];

  return { name, args, raw };
}

function parseMention(value) {
  const match = String(value ?? "").match(/^<@!?(\d{17,20})>$/);
  return match?.[1] ?? null;
}

async function resolveMember(message, query) {
  if (!message.guild || !query) return null;

  const mentioned = parseMention(query);
  const id = mentioned ?? (/^\d{17,20}$/.test(query) ? query : null);

  if (id) {
    return message.guild.members.fetch(id).catch(() => null);
  }

  const needle = query.replace(/^@/, "").toLowerCase();
  if (!needle) return null;

  for (const member of message.guild.members.cache.values()) {
    const user = member.user;
    if (
      user.username?.toLowerCase() === needle ||
      user.globalName?.toLowerCase() === needle ||
      member.displayName?.toLowerCase() === needle
    ) {
      return member;
    }
  }

  return null;
}

function argsOrRaw(raw, args) {
  return raw || args.join(" ");
}

module.exports = {
  defineCommand,
  reply,
  parseArgs,
  parseMention,
  resolveMember,
  argsOrRaw,
  displayName
};
