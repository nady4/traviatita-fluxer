const { createServer } = require("node:http");

const PING_INTERVAL_MS = 30_000;
const REQUEST_TIMEOUT_MS = 10_000;

function startRenderKeepAlive({
  env = process.env,
  fetchImpl = globalThis.fetch,
  intervalMs = PING_INTERVAL_MS,
  logger = console
} = {}) {
  const baseUrl = env.SELF_PING_URL || env.RENDER_EXTERNAL_URL;
  const port = Number(env.PORT);
  if (
    env.RENDER !== "true" ||
    !Number.isInteger(port) ||
    port < 0 ||
    port > 65535
  ) {
    return null;
  }

  let pingUrl;
  if (baseUrl) {
    try {
      const url = new URL(baseUrl);
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error("la URL debe usar HTTP o HTTPS");
      }
      url.pathname = "/health";
      url.search = "";
      url.hash = "";
      pingUrl = url.toString();
    } catch (err) {
      logger.error(`⚠️ [render] URL de keep-alive inválida: ${err.message}`);
    }
  }

  const server = createServer((request, response) => {
    if (request.method !== "GET" || request.url?.split("?")[0] !== "/health") {
      response.writeHead(request.method === "GET" ? 404 : 405);
      response.end();
      return;
    }

    response.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    response.end("ok");
  });

  server.on("error", (err) => {
    logger.error("⚠️ [render] error del endpoint de salud:", err.message);
  });
  server.listen(port, "0.0.0.0", () => {
    logger.log(`💚 [render] endpoint de salud escuchando en el puerto ${port}`);
  });

  let pingInProgress = false;
  const ping = async () => {
    if (pingInProgress) return;
    pingInProgress = true;
    try {
      const response = await fetchImpl(pingUrl, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      logger.log("💚 [render] auto-ping exitoso");
    } catch (err) {
      logger.error("⚠️ [render] auto-ping fallido:", err.message);
    } finally {
      pingInProgress = false;
    }
  };

  const timer = pingUrl ? setInterval(ping, intervalMs) : null;
  timer?.unref?.();

  return {
    server,
    close: () => {
      if (timer) clearInterval(timer);
      if (!server.listening) return Promise.resolve();
      return new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  };
}

module.exports = { startRenderKeepAlive };