const path = require("path");
require("dotenv").config({ quiet: true });

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name} en .env`);
  return value;
}

function optional(name, fallback) {
  const value = process.env[name];
  return value === undefined || value === "" ? fallback : value;
}

function positiveInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} debe ser un entero mayor a 0`);
  }
  return value;
}

function bool(name, fallback = false) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  return raw === "true" || raw === "1";
}

function list(name) {
  const raw = process.env[name];
  if (!raw) return [];
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

const DEFAULT_CREATE_CHANNELS = [
  "🫂．desahogo",
  "💀．shit．armanda．says",
  "🕹️．juegos",
  "🔔．alertas﹒diy",
  "travinga"
];
const DEFAULT_EXCLUDE_CHANNELS = ["verificacion", "roles", "1527109102310916219"];
const DEFAULT_EXCLUDE_CHANNEL_PREFIXES = ["verificacion"];

const dataDir = path.join(__dirname, "..", "data");

const config = {
  discordToken: required("DISCORD_TOKEN"),
  fluxerToken: optional("FLUXER_TOKEN", process.env.TOKEN),
  discordGuildId: required("DISCORD_GUILD_ID"),
  fluxerGuildId: required("FLUXER_GUILD_ID"),
  webhookName: optional("BRIDGE_WEBHOOK_NAME", "traviatita bridge"),
  queueMsDiscord: positiveInt("BRIDGE_QUEUE_MS_DISCORD", 1100),
  queueMsFluxer: positiveInt("BRIDGE_QUEUE_MS_FLUXER", 750),
  maxAttachmentMb: positiveInt("BRIDGE_MAX_ATTACHMENT_MB", 24),
  debug: bool("BRIDGE_DEBUG", false),
  createChannels: [
    ...new Set([...DEFAULT_CREATE_CHANNELS, ...list("BRIDGE_CREATE_CHANNELS")])
  ],
  createCategoryId: optional("BRIDGE_CREATE_CATEGORY_ID", "1575681408221847645"),
  createCategoryName: optional(
    "BRIDGE_CREATE_CATEGORY_NAME",
    "traviata 🍓"
  ),
  exclude: [
    ...new Set([...DEFAULT_EXCLUDE_CHANNELS, ...list("BRIDGE_EXCLUDE")])
  ],
  excludePrefixes: DEFAULT_EXCLUDE_CHANNEL_PREFIXES,
  dataDir,
  webhooksFile: path.join(dataDir, "bridge-webhooks.json"),
  messagesFile: path.join(dataDir, "bridge-messages.json"),
  messageMaxAgeMs: 7 * 24 * 60 * 60 * 1000
};

if (!config.fluxerToken) {
  throw new Error("Falta FLUXER_TOKEN o TOKEN en .env");
}

module.exports = config;
