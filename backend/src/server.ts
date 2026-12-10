import { createServer } from "node:http";
import { createHandler } from "./app.ts";
import { parseConfig } from "./config.ts";
import { createLiveSources } from "./sources/index.ts";

function main() {
  const config = parseConfig(process.env);
  const server = createServer(createHandler({
    sources: createLiveSources(config),
    staticDir: config.staticDir,
  }));

  server.on("error", () => {
    process.stderr.write("Census backend could not start the HTTP listener. Check HOST and PORT.\n");
    process.exitCode = 1;
  });
  server.listen(config.port, config.host, () => {
    process.stdout.write(`Census backend is listening on port ${config.port}.\n`);
  });

  const close = () => server.close();
  process.once("SIGTERM", close);
  process.once("SIGINT", close);
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : "Invalid backend configuration.";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}
