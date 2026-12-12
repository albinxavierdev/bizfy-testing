import { durationSchema, parseDuration } from "../schema";
import { defineStep } from "./define-step";

const NO_PAUSE_MS = 0;

// Stays on the page for a set time (`pause: 2s`), for checks that need the page to be left alone.
export const pauseStep = defineStep({
  keyword: "pause",
  schema: durationSchema,
  describe: (duration) => `stay on the page for ${String(duration)}`,
  observesOnly: true,
  run: async (duration, { page }) => {
    await page.waitForTimeout(parseDuration(duration, NO_PAUSE_MS));
  },
});
