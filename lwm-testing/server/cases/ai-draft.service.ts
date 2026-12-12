import { Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { z } from "zod";
import type { IConfig } from "../config";
import { CONFIG } from "../core/tokens";
import { validateTestYaml } from "./validate";

interface IAiDraftResult {
  yaml: string;
  validation: ReturnType<typeof validateTestYaml>;
}

const openAiAnswerSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z
            .union([z.string(), z.array(z.object({ text: z.string().optional() }))])
            .optional(),
        }),
      }),
    )
    .optional(),
  error: z.object({ message: z.string() }).optional(),
});

const PROMPT = `You write a YAML test case for the copied Nemo Playwright engine.
Return only YAML. No Markdown fences and no explanation.

Copy this structure exactly:
suite: CRM lead overview
tier: smoke
tags: [lwmapp, crm]
tests:
  - name: the CRM overview page loads
    steps:
      - goto: /crm/overview
      - expect_visible: { css: h1, has_text: Lead overview }
      - goto: /crm/leads
      - expect_visible: { css: h1, has_text: All leads }

Rules:
- Use only smoke for navigation and read-only checks.
- Allowed step keywords: goto, expect_url, click, fill, press, expect, expect_visible, expect_hidden, expect_no_errors, expect_fits_width, pause.
- goto is always a string: - goto: /crm/overview
- expect_visible is always an inline target object: - expect_visible: { css: h1, has_text: Lead overview }
- click is always a target object: - click: { role: link, name: New lead }
- fill is an object with exactly one target plus value: - fill: { placeholder: Search, value: test }
- expect_url is always an object: - expect_url: { contains: /crm/leads }
- Target has exactly one locator: button, role, text, css, placeholder, label, testid.
- Every step line is a single YAML list item.
- Never invent unrequested labels. Use stable headings only when the prompt gives them.
- For a prompt naming several URLs, create one test with goto and URL checks for each URL.
- Use expect_url for visited URLs instead of inventing headings.
- Never use track or data-creating steps unless explicitly requested.`;

@Injectable()
export class AiDraftService {
  constructor(@Inject(CONFIG) private readonly config: IConfig) {}

  async draft(prompt: string, suite: string, baseUrl: string): Promise<IAiDraftResult> {
    if (!this.config.openAiApiKey) {
      throw new ServiceUnavailableException("AI drafting is not configured on the server.");
    }

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.openAiApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-5-nano",
        messages: [
          { role: "system", content: PROMPT },
          {
            role: "user",
            content: `Module suite: ${suite}\nBase URL: ${baseUrl || "not provided"}\nMember request:\n${prompt}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(60_000),
    }).catch(() => null);

    if (!response) {
      throw new ServiceUnavailableException("The AI provider could not be reached.");
    }

    const answer: unknown = await response.json().catch(() => ({}));
    const parsed = openAiAnswerSchema.safeParse(answer);
    if (!response.ok) {
      const message =
        parsed.success && parsed.data.error ? parsed.data.error.message : "AI drafting failed.";
      throw new ServiceUnavailableException(message);
    }
    if (!parsed.success) {
      throw new ServiceUnavailableException("The AI provider returned an unexpected response.");
    }

    const firstChoice = parsed.data.choices?.[0]?.message.content;
    const text =
      typeof firstChoice === "string"
        ? firstChoice
        : firstChoice
            ?.map((item) => item.text)
            .filter((value): value is string => !!value)
            .join("\n");
    if (!text) {
      throw new ServiceUnavailableException("The AI provider returned no YAML.");
    }

    const cleanYaml = (raw: string): string =>
      raw
        .replace(/^```ya?ml\s*/i, "")
        .replace(/```\s*$/, "")
        .trim();

    let yaml = cleanYaml(text);
    let validation = validateTestYaml(yaml);

    if (!validation.ok) {
      const retryResponse = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.config.openAiApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-5-nano",
          messages: [
            {
              role: "system",
              content: `${PROMPT}\nFix every validation problem and return valid YAML only.`,
            },
            {
              role: "user",
              content: `Generated YAML:\n${yaml}\nValidation error:\n${validation.message ?? "Invalid YAML"}\nOriginal request:\n${prompt}`,
            },
          ],
        }),
        signal: AbortSignal.timeout(60_000),
      }).catch(() => null);

      if (retryResponse?.ok) {
        const retryAnswer: unknown = await retryResponse.json().catch(() => ({}));
        const retryParsed = openAiAnswerSchema.safeParse(retryAnswer);
        if (retryParsed.success) {
          const retryChoice = retryParsed.data.choices?.[0]?.message.content;
          const retryText =
            typeof retryChoice === "string"
              ? retryChoice
              : retryChoice
                  ?.map((item) => item.text)
                  .filter((value): value is string => !!value)
                  .join("\n");
          if (retryText) {
            yaml = cleanYaml(retryText);
            validation = validateTestYaml(yaml);
          }
        }
      }
    }

    return { yaml, validation };
  }
}
