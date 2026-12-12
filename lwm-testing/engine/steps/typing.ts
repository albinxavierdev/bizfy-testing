import { z } from "zod";
import { describeTarget, locate } from "../locate";
import { hasSingleLocator, SINGLE_LOCATOR_MESSAGE, TARGET_SHAPE } from "../schema";
import { defineStep } from "./define-step";

const appendSchema = z
  .strictObject({ ...TARGET_SHAPE, value: z.string().min(1) })
  .refine(hasSingleLocator, SINGLE_LOCATOR_MESSAGE);

// Typing after what a field already holds, so a test never overwrites a client's own text.
export const appendStep = defineStep({
  keyword: "append",
  schema: appendSchema,
  describe: (args) => `append "${args.value}" to ${describeTarget(args)}`,
  run: async (args, { page }) => {
    const field = locate(page, args);
    await field.click();
    await field.press("Control+End");
    await field.pressSequentially(args.value);
  },
});

// The undo of `append`: deletes the last characters of the field, as many as the text has.
export const removeAppendedStep = defineStep({
  keyword: "remove_appended",
  schema: appendSchema,
  describe: (args) => `remove the appended "${args.value}" from ${describeTarget(args)}`,
  run: async (args, { page }) => {
    const field = locate(page, args);
    await field.click();
    await field.press("Control+End");
    for (let index = 0; index < args.value.length; index += 1) {
      await field.press("Backspace");
    }
  },
});
