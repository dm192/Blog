import process from "node:process";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

const config = loadConfig();
const { app } = await createApp({ logger: true });

try {
  await app.listen({ host: config.host, port: config.port });
  app.log.info(`Malsa Blog API -> http://${config.host}:${config.port}`);
  if (config.serveWeb) {
    app.log.info(`Frontend static site mounted -> http://${config.host}:${config.port}`);
  }
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void app.close().finally(() => process.exit(0));
  });
}
