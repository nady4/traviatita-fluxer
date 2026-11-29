const { EmbedBuilder } = require("@fluxerjs/core");
const store = require("../lib/store");
const config = require("../config");
const { getTextChannel, timestamp } = require("../utils/fluxer");
const { hasAnyRole } = require("../utils/permissions");

const TAG = "💥 [quilombo]";
const STORE = store.create("quilombo.json", TAG);

let state = { chats: {} };

function loadState() {
  const raw = STORE.load({ chats: {} });
  const chats = {};

  for (const [key, record] of Object.entries(raw.chats ?? {})) {
    const iso =
      record?.ts ?? (record?.date ? `${record.date}T12:00:00.000Z` : null);
    if (typeof iso !== "string" || !Number.isFinite(Date.parse(iso))) continue;
    chats[key] = { ts: new Date(iso).toISOString() };
  }

  state = { chats };
}

function saveState() {
  STORE.save(state);
}

function get(key) {
  const record = state.chats[key];
  return record ? { ts: record.ts } : null;
}

function set(key, date = new Date()) {
  state.chats[key] = { ts: date.toISOString() };
  saveState();
}

function fmt(days, hours) {
  const parts = [];
  if (days) parts.push(`${days} ${days === 1 ? "día" : "días"}`);
  parts.push(`${hours} ${hours === 1 ? "hora" : "horas"}`);
  return `**${parts.join(" y ")}**`;
}

function elapsed(start) {
  const totalHours = Math.max(
    0,
    Math.floor((Date.now() - start.getTime()) / 3_600_000)
  );
  return { days: Math.floor(totalHours / 24), hours: totalHours % 24 };
}

function resetRoleIds() {
  return [config.roles.admin500kg, config.roles.admin200kg].filter(Boolean);
}

function canReset(value) {
  return hasAnyRole(value, resetRoleIds());
}

function buildView(key, { fresh = false } = {}) {
  const current = get(key);

  if (!current || fresh) {
    return {
      content:
        "🕊️ Arranca la cuenta: **0 horas** sin quilombos. " +
        "Si se arma uno, usá `!quilombo reset` y la cuenta vuelve a cero."
    };
  }

  const start = new Date(current.ts);
  const { days, hours } = elapsed(start);
  return {
    content:
      `Llevamos ${fmt(days, hours)} sin quilombos desde el ${timestamp(
        start,
        "f"
      )}. Que dure 🕊️\n` +
      "Para reiniciar la cuenta: `!quilombo reset`."
  };
}

function reset(key) {
  const prev = get(key);
  let streak = null;
  if (prev) {
    const e = elapsed(new Date(prev.ts));
    streak = fmt(e.days, e.hours);
  }
  set(key);
  const start = new Date(get(key).ts);
  const { days, hours } = elapsed(start);
  const view = {
    content:
      `💥 Uh, se armó un quilombo. La cuenta vuelve a empezar: ` +
      `${fmt(days, hours)} sin quilombos desde el ${timestamp(
        start,
        "f"
      )}. Suerte 🫡`
  };
  return { view, streak };
}

async function announce(client, { streak }) {
  if (!client) return;
  try {
    const channel = await getTextChannel(client, config.channels.quilombo);
    const embed = new EmbedBuilder()
      .setColor(0xe74c3c)
      .setTitle("💥 Se armó un quilombo")
      .setDescription(
        streak ? `Racha perdida: ${streak} sin quilombos 💀` : null
      );
    await channel.send({ embeds: [embed] });
  } catch (err) {
    console.error(`${TAG} ⚠️ anuncio: ${err.message}`);
  }
}

loadState();

module.exports = {
  get,
  set,
  buildView,
  reset,
  announce,
  canReset,
  resetRoleIds
};
