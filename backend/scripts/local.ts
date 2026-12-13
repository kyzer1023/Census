import { fileURLToPath } from "node:url";

// Serve existing research locally. Generating new reports is an explicit CLI action.
process.env.HOST = "127.0.0.1";
process.env.LLM_MODEL = "gpt-6-luna";
process.env.AGENT_SCHEDULE_MINUTES = "0";
process.env.REPORT_STORE_DIR = process.env.REPORT_STORE_DIR?.trim() ||
  fileURLToPath(new URL("../../.census/reports/", import.meta.url));
process.env.STATIC_DIR = fileURLToPath(new URL("../../mobile/dist/", import.meta.url));
await import("../src/server.ts");
