require("dotenv").config({ quiet: true });

const ids = require("./ids.json");

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name} en .env`);
  return value;
}

function isSnowflake(value) {
  return /^\d{17,20}$/.test(String(value ?? ""));
}

function optionalSnowflake(name) {
  const value = process.env[name];
  if (!value) return undefined;
  if (!isSnowflake(value)) {
    throw new Error(`${name} debe ser un ID de Fluxer válido`);
  }
  return value;
}

function positiveInt(name, fallback) {
  const raw = process.env[name];
  if (!raw && fallback !== undefined) return fallback;
  const value = Number.parseInt(raw ?? "", 10);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} debe ser un entero mayor a 0`);
  }
  return value;
}

function timeZone(name, fallback) {
  const value = process.env[name] || fallback;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
  } catch {
    throw new Error(`${name} debe ser una zona horaria IANA válida`);
  }
  return value;
}

const config = {
  token: required("TOKEN"),
  guildId: optionalSnowflake("GUILD_ID"),
  roles: ids.roles ?? {},
  channels: ids.channels ?? {},
  roleGroups: Array.isArray(ids.roleGroups) ? ids.roleGroups : [],
  tweetUserId: optionalSnowflake("TWEET_USER_ID"),
  verificationEnabled: process.env.VERIFICATION_ENABLED === "true",
  tweetCheckMinutes: positiveInt("TWEET_CHECK_MINUTES", 5),
  stockCheckMinutes: positiveInt("STOCK_CHECK_MINUTES", 1),
  stockSummaryTz: timeZone(
    "STOCK_SUMMARY_TZ",
    "America/Argentina/Buenos_Aires"
  ),
  stateDir: process.env.STATE_DIR || undefined,
  prefix: process.env.PREFIX || "!"
};

function normalizeName(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function roleMap(guild) {
  const map = new Map();
  for (const role of guild.roles.values()) {
    map.set(normalizeName(role.name), role);
    map.set(normalizeName(role.id), role);
  }
  return map;
}

function channelMap(guild) {
  const map = new Map();
  for (const channel of guild.channels.values()) {
    if (!channel?.name) continue;
    map.set(normalizeName(channel.name), channel);
    map.set(normalizeName(channel.id), channel);
  }
  return map;
}

function resolveOne(value, map) {
  if (value === undefined || value === null || value === "") {
    return { value, status: "empty" };
  }
  if (isSnowflake(value)) return { value, status: "id" };

  const found = map.get(normalizeName(value));
  if (found) return { value: found.id, status: "resolved" };
  return { value, status: "missing" };
}

async function resolveGuildConfig(client) {
  let guildId = config.guildId;
  if (!guildId) {
    guildId = client.guilds.values().next().value?.id;
  }

  if (!guildId) {
    console.warn(
      "⚙️ [config] no encontré el servidor. Invitá el bot y volvé a iniciarlo, o definí GUILD_ID."
    );
    return { guild: null, resolved: 0, missing: [] };
  }

  let guild;
  try {
    guild = await client.guilds.resolve(guildId);
  } catch (err) {
    console.warn(
      `⚙️ [config] no pude cargar el servidor ${guildId}:`,
      err.message
    );
    return { guild: null, resolved: 0, missing: [] };
  }

  if (!guild) {
    console.warn(
      "⚙️ [config] no encontré el servidor. Invitá el bot y volvé a iniciarlo, o definí GUILD_ID."
    );
    return { guild: null, resolved: 0, missing: [] };
  }

  if (!config.guildId) config.guildId = guild.id;

  const roles = roleMap(guild);
  const channels = channelMap(guild);
  const missing = [];
  let resolved = 0;

  for (const [key, value] of Object.entries(config.roles)) {
    const result = resolveOne(value, roles);
    if (result.status === "resolved") {
      config.roles[key] = result.value;
      resolved += 1;
    } else if (result.status === "missing") {
      missing.push(`rol ${key} (${value})`);
    }
  }

  for (const [key, value] of Object.entries(config.channels)) {
    const result = resolveOne(value, channels);
    if (result.status === "resolved") {
      config.channels[key] = result.value;
      resolved += 1;
    } else if (result.status === "missing") {
      missing.push(`canal ${key} (${value})`);
    }
  }

  for (const group of config.roleGroups) {
    for (const role of group.roles ?? []) {
      const candidate = role.id || role.name;
      const result = resolveOne(candidate, roles);
      if (result.status === "resolved") {
        role.id = result.value;
        resolved += 1;
        continue;
      }

      if (candidate !== role.name) {
        const byName = resolveOne(role.name, roles);
        if (byName.status === "resolved") {
          role.id = byName.value;
          resolved += 1;
          continue;
        }
      }

      if (result.status === "missing") {
        missing.push(`rol de grupo ${group.id}/${role.name} (${candidate})`);
      }
    }
  }

  console.log(
    `⚙️ [config] ${resolved} IDs resueltos en "${guild.name}"` +
      (missing.length ? ` · ${missing.length} sin resolver` : "")
  );

  for (const item of missing) {
    console.warn(`⚙️ [config] ⚠️ no encontré ${item}`);
  }

  return { guild, resolved, missing };
}

module.exports = config;
module.exports.isSnowflake = isSnowflake;
module.exports.normalizeName = normalizeName;
module.exports.resolveGuildConfig = resolveGuildConfig;
