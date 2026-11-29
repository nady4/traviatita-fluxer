const assert = require("node:assert/strict");
const { once } = require("node:events");
const test = require("node:test");
const { startRenderKeepAlive } = require("./renderKeepAlive");

const logger = { log() {}, error() {} };

test("Render keep-alive is disabled outside a configured Render web service", () => {
  assert.equal(
    startRenderKeepAlive({
      env: { PORT: "10000", RENDER_EXTERNAL_URL: "https://bot.onrender.com" },
      logger
    }),
    null
  );
});

test("Render health endpoint starts without a public URL for self-pinging", async () => {
  const keepAlive = startRenderKeepAlive({
    env: { RENDER: "true", PORT: "0" },
    logger
  });

  try {
    await once(keepAlive.server, "listening");
    const { port } = keepAlive.server.address();
    const response = await fetch(`http://127.0.0.1:${port}/health`);

    assert.equal(response.status, 200);
    assert.equal(await response.text(), "ok");
  } finally {
    await keepAlive.close();
  }
});

test("Render keep-alive serves health checks and pings its public health URL", async () => {
  let resolvePing;
  const pinged = new Promise((resolve) => {
    resolvePing = resolve;
  });
  const pingUrls = [];
  const keepAlive = startRenderKeepAlive({
    env: {
      RENDER: "true",
      PORT: "0",
      RENDER_EXTERNAL_URL: "https://bot.onrender.com"
    },
    fetchImpl: async (url) => {
      pingUrls.push(url);
      resolvePing();
      return { ok: true };
    },
    intervalMs: 10,
    logger
  });
  let timeout;

  try {
    await once(keepAlive.server, "listening");
    const { port } = keepAlive.server.address();
    const response = await fetch(`http://127.0.0.1:${port}/health`);

    assert.equal(response.status, 200);
    assert.equal(await response.text(), "ok");
    await Promise.race([
      pinged,
      new Promise((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error("keep-alive ping timed out")),
          1000
        );
      })
    ]);
    clearTimeout(timeout);
    assert.ok(pingUrls.length > 0);
    assert.ok(pingUrls.every((url) => url === "https://bot.onrender.com/health"));
  } finally {
    clearTimeout(timeout);
    await keepAlive.close();
  }
});