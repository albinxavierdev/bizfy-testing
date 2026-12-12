import { buildEnvironment } from "../../engine/environment";
import { parseTestSuite } from "../../engine/loader";
import { parseYamlText } from "../../engine/yaml-document";
import type { ITestSuite } from "../../engine/types";

export interface IValidation {
  ok: boolean;
  message: string | null;
  tier: string | null;
  tests: string[];
}

const LABEL = "test case";

/** The test file as the engine reads it; throws with the engine's own message when it is wrong. */
export function parseSuite(text: string): ITestSuite {
  return parseTestSuite(LABEL, parseYamlText(text, LABEL), buildEnvironment("validate"));
}

/**
 * Checks a test case the way a run will read it: the YAML, every step and its target, the tier
 * rules (smoke is read-only) and the templates. The only gate before a test goes live.
 */
export function validateTestYaml(text: string): IValidation {
  try {
    const suite = parseSuite(text);
    return {
      ok: true,
      message: null,
      tier: suite.tier,
      tests: suite.cases.map((testCase) => testCase.title),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      message: message.replaceAll(`${LABEL}:`, "").trim(),
      tier: null,
      tests: [],
    };
  }
}
