const fs = require("fs");
const path = require("path");

const DEFAULT_MESSAGE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function readJson(file, fallback) {
  try {
    const raw = fs.readFileSync(file, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === "ENOENT") return fallback;
    console.error(
      `⚠️ [state] no pude leer ${path.basename(file)}:`,
      err.message
    );
    return fallback;
  }
}

function writeJson(file, data, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode });
  fs.renameSync(tmp, file);
}

class JsonStore {
  constructor(file, fallback, mode) {
    this.file = file;
    this.mode = mode;
    this.data = readJson(file, fallback);
  }

  save() {
    writeJson(this.file, this.data, this.mode);
  }
}

class WebhookStore extends JsonStore {
  constructor(file) {
    super(file, {}, 0o600);
  }

  key(platform, channelId) {
    return `${platform}:${channelId}`;
  }

  get(platform, channelId) {
    return this.data[this.key(platform, channelId)] ?? null;
  }

  set(platform, channelId, webhook) {
    this.data[this.key(platform, channelId)] = {
      id: webhook.id,
      token: webhook.token,
      channelId,
      name: webhook.name ?? null
    };
    this.save();
  }

  delete(platform, channelId) {
    if (!(this.key(platform, channelId) in this.data)) return;
    delete this.data[this.key(platform, channelId)];
    this.save();
  }
}

class MessageStore extends JsonStore {
  constructor(file, maxAgeMs = DEFAULT_MESSAGE_MAX_AGE_MS) {
    super(file, {});
    this.pending = null;
    this.prune(maxAgeMs);
  }

  get(sourceKey) {
    return this.data[sourceKey] ?? null;
  }

  set(sourceKey, entry) {
    this.data[sourceKey] = entry;
    this.saveSoon();
  }

  delete(sourceKey) {
    if (!(sourceKey in this.data)) return;
    delete this.data[sourceKey];
    this.saveSoon();
  }

  prune(maxAgeMs = DEFAULT_MESSAGE_MAX_AGE_MS) {
    const cutoff = Date.now() - maxAgeMs;
    let changed = false;
    for (const [key, entry] of Object.entries(this.data)) {
      if (!entry?.createdAt || entry.createdAt < cutoff) {
        delete this.data[key];
        changed = true;
      }
    }
    if (changed) this.save();
  }

  startPruning(maxAgeMs, intervalMs = 60 * 60 * 1000) {
    const timer = setInterval(() => this.prune(maxAgeMs), intervalMs);
    timer.unref?.();
    return timer;
  }

  saveSoon() {
    if (this.pending) return;
    this.pending = setTimeout(() => {
      this.pending = null;
      this.save();
    }, 500);
    this.pending.unref?.();
  }
}

module.exports = { WebhookStore, MessageStore };
