import { describeTarget, locate } from "../locate";
import { targetSchema } from "../schema";
import { defineStep } from "./define-step";

const WAIT_FOR_TARGET_MS = 5_000;

// Clicks the target when it shows up within a few seconds and does nothing when it does not:
// for cleaning up a leftover that may or may not be there (a number a failed run left linked).
export const clickIfVisibleStep = defineStep({
  keyword: "click_if_visible",
  schema: targetSchema,
  describe: (target) => `click ${describeTarget(target)} if it is there`,
  run: async (target, { page }) => {
    const found = locate(page, target);
    const isThere = await found
      .waitFor({ state: "visible", timeout: WAIT_FOR_TARGET_MS })
      .then(() => true)
      .catch(() => false);
    if (isThere) {
      await found.click();
    }
  },
});
