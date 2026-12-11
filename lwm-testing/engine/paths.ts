import path from "node:path";

// E2E_ROOT: the folder holding e2e.config.yaml and tests/. A run points it at its own workspace.
export const E2E_ROOT = process.env.E2E_ROOT?.trim()
  ? path.resolve(process.env.E2E_ROOT)
  : path.resolve(__dirname, "..");

export const CONFIG_PATH = path.join(E2E_ROOT, "e2e.config.yaml");

export const TESTS_DIRECTORY = path.join(E2E_ROOT, "tests");
