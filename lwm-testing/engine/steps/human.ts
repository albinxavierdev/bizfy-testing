import { z } from "zod";
import { describeTarget, locate } from "../locate";
import { durationSchema, parseDuration, targetSchema } from "../schema";
import { defineStep } from "./define-step";

const DEFAULT_HUMAN_WAIT_MS = 10 * 60_000;

const waitForHumanSchema = z.strictObject({
  // What the person is asked to do; printed in the terminal.
  message: z.string().min(1),
  // The test goes on once this is visible: what the page shows after the person's part is done.
  until: targetSchema,
  timeout: durationSchema.optional(),
});

// A part of a flow only a person can do (an emailed code, typed into the page). Needs a visible
// browser (`--headed`): a headless run fails at once instead of waiting for nobody.
export const waitForHumanStep = defineStep({
  keyword: "wait_for_human",
  schema: waitForHumanSchema,
  describe: (args) => `wait for a person: ${args.message} (until ${describeTarget(args.until)})`,
  run: async (args, { page, testInfo }) => {
    if (testInfo.project.use.headless !== false) {
      throw new Error(
        "wait_for_human needs a visible browser: run with --headed (a headless run has nobody to type)",
      );
    }
    console.error(`\n>>> YOUR TURN, in the browser window: ${args.message}\n`);
    await locate(page, args.until).waitFor({
      state: "visible",
      timeout: parseDuration(args.timeout, DEFAULT_HUMAN_WAIT_MS),
    });
  },
});
