const { randomInt } = require("crypto");

const TAG = "🎲 [dado]";

const DICE = [3, 4, 6, 8, 10, 12, 20, 100];
const MAX_SIDES = 1_000_000;
const MAX_RANGE = 1_000_000_000_000;

function roll(sides) {
  return randomInt(sides) + 1;
}

function rollRange(min, max) {
  return randomInt(min, max + 1);
}

function parseSides(raw) {
  const text = String(raw ?? "").trim().replace(/^d/i, "");
  const n = Number(text);
  if (!Number.isInteger(n) || n < 2 || n > MAX_SIDES) return null;
  return n;
}

function parseRange(minRaw, maxRaw) {
  const min = Number(String(minRaw).trim());
  const max = Number(String(maxRaw).trim());
  if (!Number.isInteger(min) || !Number.isInteger(max)) return null;
  if (Math.abs(min) > MAX_RANGE || Math.abs(max) > MAX_RANGE) return null;
  if (min > max) return null;
  return { min, max };
}

function resultStandard(sides) {
  return {
    name: `d${sides}`,
    text: `un **d${sides}**`,
    value: roll(sides)
  };
}

function resultRange(min, max) {
  return {
    name: `${min}–${max}`,
    text: `un número al azar entre **${min}** y **${max}**`,
    value: rollRange(min, max)
  };
}

function help() {
  return (
    "🎲 ¡A tirar! Usá:\n" +
    "• `!dado d20` — un dado de 20 caras (también `!dado 20`)\n" +
    "• `!dado dX` — cualquier dado de 2 a 1.000.000 caras\n" +
    "• `!dado 1 100` — un número al azar entre mínimo y máximo\n" +
    `• Dados rápidos: ${DICE.map((sides) => `\`d${sides}\``).join(", ")}`
  );
}

function buildView(userId, r) {
  if (!r) return { content: help() };
  return {
    content: `🎲 <@${userId}> tiró ${r.text} → **${r.value}**`
  };
}

function fromArgs(args) {
  if (!args || args.length === 0) return { help: true };

  if (args.length === 1) {
    const sides = parseSides(args[0]);
    return sides ? { result: resultStandard(sides) } : { error: true };
  }

  const range = parseRange(args[0], args[1]);
  return range ? { result: resultRange(range.min, range.max) } : { error: true };
}

module.exports = {
  DICE,
  roll,
  rollRange,
  parseSides,
  parseRange,
  resultStandard,
  resultRange,
  help,
  buildView,
  fromArgs,
  TAG
};
