import type { IRegisteredStep } from "../types";
import { expectHiddenStep, expectNoErrorsStep, expectStep, expectVisibleStep } from "./assertions";
import { acceptNextDialogStep } from "./dialogs";
import { waitForHumanStep } from "./human";
import { clickStep, fillStep, pressStep } from "./interaction";
import { expectFitsWidthStep } from "./layout";
import { expectUrlStep, gotoStep } from "./navigation";
import { clickIfVisibleStep } from "./optional";
import { pauseStep } from "./pause";
import { trackStep } from "./track";
import { appendStep, removeAppendedStep } from "./typing";

/** Every YAML step keyword. A new keyword = a new defineStep(...) added here. */
export const STEPS: readonly IRegisteredStep[] = [
  gotoStep,
  expectUrlStep,
  clickStep,
  clickIfVisibleStep,
  pauseStep,
  fillStep,
  pressStep,
  appendStep,
  acceptNextDialogStep,
  waitForHumanStep,
  removeAppendedStep,
  expectStep,
  expectVisibleStep,
  expectHiddenStep,
  expectNoErrorsStep,
  expectFitsWidthStep,
  trackStep,
];

export const STEPS_BY_KEYWORD: ReadonlyMap<string, IRegisteredStep> = new Map(
  STEPS.map((step) => [step.keyword, step]),
);
