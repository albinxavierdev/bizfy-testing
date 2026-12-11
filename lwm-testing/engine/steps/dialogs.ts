import { z } from "zod";
import { defineStep } from "./define-step";

// The app asks "Delete …?" with the browser's own confirm box, which Playwright dismisses
// (cancels) unless told otherwise. This accepts the next one, so put it before the click.
export const acceptNextDialogStep = defineStep({
  keyword: "accept_next_dialog",
  schema: z.literal(true),
  describe: () => "accept the next browser confirm box",
  run: async (_args, { page }) => {
    page.once("dialog", (dialog) => {
      void dialog.accept();
    });
  },
});
