import { z } from "zod";
import { STEPS } from "../../engine/steps";
import { ARIA_ROLES, LOCATOR_KEYS, TARGET_SHAPE } from "../../engine/schema";

export interface IStepReference {
  keyword: string;
  /** Only reads the page: allowed in the read-only `smoke` tier. */
  observesOnly: boolean;
  /** Writes data: not allowed in `smoke`. */
  createsData: boolean;
  /** What the step takes, as JSON Schema (read from the engine's own schema). */
  argument: unknown;
  example: string;
}

export interface IYamlReference {
  fileExample: string;
  fileKeys: Record<string, string>;
  stepModifiers: Record<string, string>;
  steps: IStepReference[];
  target: { locatorKeys: readonly string[]; otherKeys: string[]; roles: readonly string[] };
  rules: string[];
}

/** One working example per step keyword. A step without one still lists its schema. */
const STEP_EXAMPLES: Record<string, string> = {
  goto: "- goto: /inbox",
  expect_url: "- expect_url: { contains: /inbox }",
  click: "- click: { button: Save }",
  click_if_visible: "- click_if_visible: { button: Accept cookies }",
  pause: "- pause: 2s",
  fill: '- fill: { label: Email, value: "someone@example.com" }',
  press: "- press: Enter",
  append: '- append: { label: Title, value: " (edited)" }',
  remove_appended: "- remove_appended: { label: Title }",
  accept_next_dialog: "- accept_next_dialog: true",
  expect: "- expect: { role: heading, name: Inbox, visible: true }",
  expect_visible: "- expect_visible: { role: tab, name: Chats }",
  expect_hidden: "- expect_hidden: { text: Loading }",
  expect_no_errors: "- expect_no_errors: true",
  expect_fits_width: "- expect_fits_width: true",
  track: '- track: { kind: asset, title: "[QA] My item" }',
};

const FILE_EXAMPLE = `suite: Inbox page
tier: smoke
tags: [inbox]
tests:
  - name: loads the inbox
    steps:
      - goto: /inbox
      - expect_url: { contains: /inbox }
      - expect_visible: { role: heading, name: Inbox }
      - expect_no_errors: true
`;

const OTHER_TARGET_KEYS: Record<string, string> = {
  name: "with role: the accessible name",
  in: "limit the search to a region role, e.g. dialog",
  exact: "name/text match exactly and case-sensitively (default true)",
  has_text: "keep matches that contain this text, e.g. a row by its title",
  has_not_text: "keep matches that do not contain this text",
  nth: "pick the nth match, counting from 0",
};

function stepReference(step: (typeof STEPS)[number]): IStepReference {
  return {
    keyword: step.keyword,
    observesOnly: step.observesOnly,
    createsData: step.createsData,
    argument: z.toJSONSchema(step.schema, { unrepresentable: "any", io: "input" }),
    example: STEP_EXAMPLES[step.keyword] ?? "",
  };
}

/** What an author (or an agent) needs to write a test file, read from the engine's own registry. */
export function buildYamlReference(): IYamlReference {
  const targetKeys = Object.keys(TARGET_SHAPE).filter(
    (key) => !(LOCATOR_KEYS as readonly string[]).includes(key),
  );
  return {
    fileExample: FILE_EXAMPLE,
    fileKeys: {
      suite: "the file's title",
      tier: "smoke (read-only) or regression (may create data)",
      tags: "lowercase words joined by dashes",
      setup: "setup names (needs cleanup gateways; none yet)",
      each: "one test per row: { as: name, items: [...] }",
      tests: "list of { name, timeout?, skip?, only?, steps }",
    },
    stepModifiers: {
      name: "the step's title in the report",
      when: "run the step only when this variable path is truthy",
      unless: "skip the step when this variable path is truthy",
    },
    steps: STEPS.map(stepReference),
    target: {
      locatorKeys: LOCATOR_KEYS,
      otherKeys: targetKeys.map((key) => `${key}: ${OTHER_TARGET_KEYS[key] ?? ""}`.trim()),
      roles: ARIA_ROLES,
    },
    rules: [
      "A target uses exactly one of the locator keys.",
      "Names match exactly and case-sensitively unless exact: false.",
      "A combobox is role: combobox, not a button; read the page with inspect_page first.",
      "Tier smoke is read-only: no step that creates data and no track.",
      "Assert the page's structure, not data: the test account's data differs from what you see.",
      "Paths in goto are relative to the module's website address.",
    ],
  };
}
