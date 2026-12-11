/** What a new test case starts with: a small, valid, read-only test to change. */
export const STARTER_YAML = `suite: My page
tier: smoke # smoke = read-only (no data created). Use regression for tests that create data.
tags: []

tests:
  - name: the page opens with its heading
    steps:
      - goto: /
      - expect_visible: { role: heading, name: Welcome, exact: false }
`;
