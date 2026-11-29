const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { MessageStore } = require("./state");

test("message store periodically prunes entries beyond its configured age", async (t) => {
  const directory = fs.mkdtempSync(path.join(__dirname, ".state-test-"));
  const file = path.join(directory, "messages.json");
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));

  const maxAgeMs = 5000;
  const store = new MessageStore(file, maxAgeMs);
  store.data = {
    old: { createdAt: Date.now() - 10000 },
    recent: { createdAt: Date.now() }
  };
  const pruneTimer = store.startPruning(maxAgeMs, 10);

  try {
    await new Promise((resolve) => setTimeout(resolve, 30));

    assert.equal(store.get("old"), null);
    assert.notEqual(store.get("recent"), null);
  } finally {
    clearInterval(pruneTimer);
  }
});