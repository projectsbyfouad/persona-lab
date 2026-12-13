import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { resolvePgSsl } from "@/lib/db";
import { getAIModel, getAIProvider, mapWithConcurrency } from "@/lib/ai";
import {
  EMPTY_PERSONA_FILTERS,
  filterPersonas,
  getPersonaFilterOptions,
  hasActivePersonaFilters,
} from "@/lib/persona-filters";
import { buildPersonaTagCounts, filterByTag } from "@/lib/persona-tag-view";
import {
  ALLOWED_INCOME_BRACKETS,
  normalizeGeneratedPersona,
  validateGeneratedPersonas,
} from "@/lib/persona-generation";
import { formatDateTime, isValidIanaTimeZone } from "@/lib/date-format";
import {
  canonicalEducation,
  ALLOWED_EDUCATION_LEVELS,
} from "@/lib/persona-education";
import {
  compareIncomeBracketOptions,
  compareTechSavvinessOptions,
} from "@/lib/persona-filter-sort";
import {
  canonicalGender,
  formatIncomeRange,
  formatLocation,
  formatMaritalStatus,
} from "@/lib/persona-format";
import {
  buildPersonaLibrarySearchParams,
  parsePersonaLibrarySearchParams,
} from "@/lib/persona-url-state";
import { parseTabSearchParam, withTabSearchParam } from "@/lib/tab-url-state";
import {
  mergePolledSynthesisReports,
  synthesisReportNeedsProcessing,
} from "@/lib/synthesis-merge";
import { buildPersonaTurnHistory } from "@/lib/turn-history";
import {
  formatSynthesisReportAsCsv,
  formatSynthesisReportAsMarkdown,
  downloadTextFile,
  downloadBlob,
  getSynthesisReportTitle,
  synthesisExportFilename,
  contentDispositionAttachment,
} from "@/lib/synthesis-export";
import {
  buildSynthesisReportPdf,
  markdownToPlainLines,
  markdownToStyledLines,
  parseMarkdownTableCells,
  parseListItemLabel,
} from "@/lib/synthesis-pdf";
import { buildChannelTurns } from "@/lib/channel-messages";
import { getThreadBranchMessages, getThreadMessages } from "@/lib/thread-messages";
import type {
  Message,
  PersonaWithAttributes,
  SynthesisReport,
  SynthesisReportWithResponses,
} from "@/lib/types";

const samplePersonas: PersonaWithAttributes[] = [
  {
    id: 1,
    name: "Maya Lin",
    age: 34,
    gender: "Female",
    occupation: "Product Designer",
    location: "Seattle, WA",
    education: "B.A.",
    income_bracket: "$100k-$150k",
    marital_status: "Single",
    tech_savviness: "high",
    backstory: "Works at a mid-size SaaS company.",
    motivations: "Wants keyboard-first workflows.",
    biases: "Skeptical of AI hype.",
    communication_style: "Direct and concise",
    is_active: true,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    tags: [
      { id: 5, name: "Design", created_at: "2026-01-01T00:00:00.000Z" },
      { id: 6, name: "Privacy", created_at: "2026-01-01T00:00:00.000Z" },
    ],
    attributes: [
      {
        id: 101,
        persona_id: 1,
        category: "value",
        attribute: "Privacy",
        created_at: "2026-01-01T00:00:00.000Z",
      },
    ],
  },
  {
    id: 2,
    name: "Carlos Vega",
    age: 48,
    gender: "Male",
    occupation: "Small Business Owner",
    location: "Austin, TX",
    education: "High school",
    income_bracket: "$75k-$100k",
    marital_status: "Married",
    tech_savviness: "moderate",
    backstory: "Runs a local bakery.",
    motivations: "Predictable monthly costs.",
    biases: "Dislikes per-seat pricing.",
    communication_style: "Warm and practical",
    is_active: true,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    tags: [],
    attributes: [
      {
        id: 102,
        persona_id: 2,
        category: "pain_point",
        attribute: "Subscription fatigue",
        created_at: "2026-01-01T00:00:00.000Z",
      },
    ],
  },
];

describe("resolvePgSsl", () => {
  it("disables SSL for localhost, 127.0.0.1, railway.internal, and sslmode=disable", () => {
    assert.equal(resolvePgSsl("postgresql://u:p@localhost:5432/db"), undefined);
    assert.equal(resolvePgSsl("postgresql://u:p@127.0.0.1:5432/db"), undefined);
    assert.equal(
      resolvePgSsl("postgresql://u:p@postgres.railway.internal:5432/railway"),
      undefined,
    );
    assert.equal(
      resolvePgSsl("postgresql://u:p@remote.host:5432/db?sslmode=disable"),
      undefined,
    );
  });

  it("enables TLS 1.3 with hybrid group preference for public hosted URLs", () => {
    const ssl = resolvePgSsl("postgresql://u:p@monorail.proxy.rlwy.net:12345/railway");
    assert.ok(ssl);
    assert.equal(ssl?.minVersion, "TLSv1.3");
    assert.equal(ssl?.rejectUnauthorized, true);
    assert.match(String(ssl?.groups), /X25519MLKEM768/);

    const required = resolvePgSsl(
      "postgresql://u:p@remote.host:5432/db?sslmode=require",
    );
    assert.ok(required);
    assert.equal(required?.rejectUnauthorized, true);
  });
});

describe("persona-filters", () => {
  it("detects active filters and filters by keyword and structured fields", () => {
    assert.equal(hasActivePersonaFilters(EMPTY_PERSONA_FILTERS), false);
    assert.equal(
      hasActivePersonaFilters({ ...EMPTY_PERSONA_FILTERS, keyword: "privacy" }),
      true,
    );

    const byKeyword = filterPersonas(samplePersonas, {
      ...EMPTY_PERSONA_FILTERS,
      keyword: "privacy saas",
    });
    assert.equal(byKeyword.length, 1);
    assert.equal(byKeyword[0].id, 1);

    const byStructured = filterPersonas(samplePersonas, {
      ...EMPTY_PERSONA_FILTERS,
      tech_savviness: ["moderate"],
    });
    assert.equal(byStructured.length, 1);
    assert.equal(byStructured[0].id, 2);

    const options = getPersonaFilterOptions(samplePersonas);
    assert.deepEqual(options.gender, ["Female", "Male"]);
  });

  it("sorts tech, income, and education filters in logical order", () => {
    const techOptions = getPersonaFilterOptions([
      { ...samplePersonas[0], tech_savviness: "expert" },
      { ...samplePersonas[1], tech_savviness: "low" },
      { ...samplePersonas[0], id: 3, tech_savviness: "high" },
    ] as typeof samplePersonas).tech_savviness;
    assert.deepEqual(techOptions, ["low", "high", "expert"]);

    const incomeOptions = getPersonaFilterOptions([
      { ...samplePersonas[0], income_bracket: "$100k-$140k" },
      { ...samplePersonas[1], income_bracket: "<$20k" },
      { ...samplePersonas[0], id: 3, income_bracket: "$40k-$60k" },
    ] as typeof samplePersonas).income_bracket;
    assert.ok(
      incomeOptions &&
        compareIncomeBracketOptions(incomeOptions[0], incomeOptions[1]) < 0 &&
        compareIncomeBracketOptions(incomeOptions[1], incomeOptions[2]) < 0,
    );

    const educationOptions = getPersonaFilterOptions([
      { ...samplePersonas[0], education: "BFA Photography" },
      { ...samplePersonas[1], education: "High school" },
      { ...samplePersonas[0], id: 3, education: "MBA" },
    ] as typeof samplePersonas).education;
    assert.deepEqual(educationOptions, [
      "High school diploma",
      "Bachelor's degree",
      "Master's degree",
    ]);
  });

  it("canonicalizes synonymous gender values into one filter option", () => {
    const variants = [
      { ...samplePersonas[0], gender: "woman" },
      { ...samplePersonas[1], gender: "Female" },
    ];
    assert.deepEqual(getPersonaFilterOptions(variants).gender, ["Female"]);
    assert.equal(canonicalGender("non binary"), "Non-binary");
  });

  it("searches consistently across names, occupation, location, backstory, and attributes", () => {
    const persona = samplePersonas[0];
    const variants = [
      { ...persona, name: "Teacher Match" },
      { ...persona, occupation: "Teacher" },
      { ...persona, location: "Teacher City" },
      { ...persona, backstory: "Former teacher" },
      {
        ...persona,
        attributes: [{ ...persona.attributes[0], attribute: "Teacher advocacy" }],
      },
    ];
    for (const variant of variants) {
      assert.equal(
        filterPersonas([variant], { ...EMPTY_PERSONA_FILTERS, keyword: "teacher" }).length,
        1,
      );
    }
  });
});

describe("persona-education", () => {
  it("maps degree variants to standard levels", () => {
    assert.equal(canonicalEducation("B.F.A. in Graphic Design"), "Bachelor's degree");
    assert.equal(canonicalEducation("BFA Design"), "Bachelor's degree");
    assert.equal(ALLOWED_EDUCATION_LEVELS.includes("Bachelor's degree"), true);
    assert.equal(
      compareTechSavvinessOptions("moderate", "expert") < 0,
      true,
    );
  });
});

describe("persona-format", () => {
  it("normalizes income, US state names, gender, and marital status for display", () => {
    assert.equal(formatIncomeRange("$65,000 - $85,000"), "$65k–$85k");
    assert.equal(formatIncomeRange("$70k–$90k"), "$70k–$90k");
    assert.equal(formatLocation("Milwaukee, Wisconsin"), "Milwaukee, WI");
    assert.equal(formatLocation("Milwaukee, Wisconsin, USA"), "Milwaukee, WI, USA");
    assert.equal(formatLocation("Toronto, CA"), "Toronto, Canada");
    assert.equal(canonicalGender("woman"), "Female");
    assert.equal(formatMaritalStatus("married"), "Married");
  });
});

describe("thread-messages", () => {
  it("returns only user and persona messages for the target personaId", () => {
    const messages: Message[] = [
      {
        id: 1,
        session_id: 1,
        role: "user",
        persona_id: 1,
        content: "Hi Maya",
        created_at: "2026-01-01T00:00:00.000Z",
      },
      {
        id: 2,
        session_id: 1,
        role: "persona",
        persona_id: 1,
        content: "Hello!",
        created_at: "2026-01-01T00:00:01.000Z",
      },
      {
        id: 3,
        session_id: 1,
        role: "user",
        persona_id: 2,
        content: "Hi Carlos",
        created_at: "2026-01-01T00:00:02.000Z",
      },
      {
        id: 4,
        session_id: 1,
        role: "system",
        persona_id: null,
        content: "System note",
        created_at: "2026-01-01T00:00:03.000Z",
      },
    ];

    const mayaThread = getThreadMessages(messages, 1);
    assert.deepEqual(
      mayaThread.map((m) => m.id),
      [1, 2],
    );
  });
});

describe("channel-messages", () => {
  it("groups broadcast persona replies under a single user message", () => {
    const messages: Message[] = [
      {
        id: 10,
        session_id: 1,
        role: "user",
        persona_id: null,
        content: "What do you think?",
        created_at: "2026-01-01T00:00:00.000Z",
      },
      {
        id: 11,
        session_id: 1,
        role: "persona",
        persona_id: 1,
        parent_message_id: 10,
        content: "I like it",
        created_at: "2026-01-01T00:00:01.000Z",
      },
      {
        id: 12,
        session_id: 1,
        role: "persona",
        persona_id: 2,
        parent_message_id: 10,
        content: "Not sure",
        created_at: "2026-01-01T00:00:02.000Z",
      },
    ];

    const turns = buildChannelTurns(messages);
    assert.equal(turns.length, 1);
    assert.equal(turns[0]?.userMessage.id, 10);
    assert.deepEqual(
      turns[0]?.personaReplies.map((reply) => reply.id),
      [11, 12],
    );
  });
});

describe("thread-messages branches", () => {
  it("collects messages sharing a thread root id", () => {
    const messages: Message[] = [
      {
        id: 50,
        session_id: 1,
        role: "persona",
        persona_id: 3,
        content: "Channel reply",
        created_at: "2026-01-01T00:00:00.000Z",
      },
      {
        id: 51,
        session_id: 1,
        role: "user",
        persona_id: 3,
        thread_root_id: 50,
        content: "Follow up",
        created_at: "2026-01-01T00:00:01.000Z",
      },
    ];

    const branch = getThreadBranchMessages(messages, 50);
    assert.deepEqual(
      branch.map((message) => message.id),
      [50, 51],
    );
  });
});

describe("normalizeGeneratedPersona", () => {
  it("normalizes valid fields, coerces out-of-range age/tech_savviness to null, and deduplicates attributes", () => {
    const normalized = normalizeGeneratedPersona({
      name: "  Elena Rostova  ",
      age: "29",
      gender: "Female",
      tech_savviness: "EXPERT",
      backstory: "   Cybersecurity analyst ",
      attributes: [
        { category: "VALUE", attribute: "Security" },
        { category: "value", attribute: "security" },
        { category: "invalid_cat", attribute: "Ignored" },
      ],
    });

    assert.equal(normalized.name, "Elena Rostova");
    assert.equal(normalized.age, 29);
    assert.equal(normalized.tech_savviness, "expert");
    assert.equal(normalized.backstory, "Cybersecurity analyst");
    assert.deepEqual(normalized.attributes, [
      { category: "value", attribute: "Security" },
    ]);

    const outOfRange = normalizeGeneratedPersona({
      name: "Ancient Persona",
      age: 999,
      tech_savviness: "wizard",
    });
    assert.equal(outOfRange.age, null);
    assert.equal(outOfRange.tech_savviness, null);
  });

  it("throws when name is missing", () => {
    assert.throws(
      () => normalizeGeneratedPersona({ name: "   " }),
      /missing a valid name/i,
    );
  });
});

describe("generated persona validation", () => {
  const completePersona = {
    name: "Taylor Brooks",
    age: 36,
    gender: "woman",
    occupation: "Teacher",
    location: "Madison, WI",
    education: "B.Ed.",
    income_bracket: "$60,000 - $80,000",
    marital_status: "Married",
    tech_savviness: "moderate" as const,
    backstory: "Teaches middle school and raises two children.",
    motivations: "Wants more time for family.",
    biases: "Skeptical of tools that promise to save time.",
    communication_style: "Warm and direct.",
    attributes: [
      { category: "value" as const, attribute: "Family time" },
      { category: "preference" as const, attribute: "Simple setup" },
      { category: "pain_point" as const, attribute: "Too many notifications" },
      { category: "interest" as const, attribute: "Family productivity tools" },
    ],
  };

  it("requires complete demographics/narratives/attribute categories and canonicalizes values", () => {
    const [validated] = validateGeneratedPersonas([completePersona]);
    assert.equal(validated.gender, "Female");
    assert.equal(validated.income_bracket, "$60k–$80k");
    assert.equal(validated.education, "Bachelor's degree");
    assert.deepEqual(
      ALLOWED_INCOME_BRACKETS.includes(validated.income_bracket as (typeof ALLOWED_INCOME_BRACKETS)[number]),
      true,
    );
    assert.throws(
      () => validateGeneratedPersonas([{ ...completePersona, age: 17 }]),
      /age from 18 to 100/i,
    );
    assert.throws(
      () => validateGeneratedPersonas([{ ...completePersona, gender: "Agender" }]),
      /must use Female, Male, or Non-binary gender/i,
    );
    assert.throws(
      () => validateGeneratedPersonas([{ ...completePersona, income_bracket: "$45k–$65k" }]),
      /outside the allowed bands/i,
    );
    assert.throws(
      () => validateGeneratedPersonas([{ ...completePersona, income_bracket: "$200k+" }]),
      /outside the allowed bands/i,
    );
    const [upperMid] = validateGeneratedPersonas([{ ...completePersona, income_bracket: "$200k–$250k" }]);
    assert.equal(upperMid.income_bracket, "$200k–$250k");
    const [topBand] = validateGeneratedPersonas([{ ...completePersona, income_bracket: "$250k+" }]);
    assert.equal(topBand.income_bracket, "$250k+");
    assert.throws(
      () => validateGeneratedPersonas([{ ...completePersona, attributes: completePersona.attributes.slice(1) }]),
      /missing the value attribute category/i,
    );
  });

  it("rejects generated name/occupation pairs already present or repeated in a batch", () => {
    assert.throws(
      () =>
        validateGeneratedPersonas([completePersona], [
          { name: "Taylor Brooks", occupation: "teacher" },
        ]),
      /duplicated the name\/occupation/i,
    );
    assert.throws(
      () => validateGeneratedPersonas([completePersona, completePersona]),
      /duplicated the name\/occupation/i,
    );
  });
});

describe("date-format", () => {
  it("formats timestamps in the local timezone and handles invalid dates", () => {
    const sample = "2026-02-01T12:00:00.000Z";
    const expected = new Intl.DateTimeFormat(undefined, {
      month: "2-digit",
      day: "2-digit",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(sample));
    assert.equal(formatDateTime(sample), expected);
    assert.equal(formatDateTime("not a timestamp"), "Unknown date");
  });

  it("formats timestamps in a requested IANA timezone", () => {
    const sample = "2026-12-05T23:06:00.000Z";
    assert.equal(
      formatDateTime(sample, { timeZone: "America/New_York" }),
      new Intl.DateTimeFormat(undefined, {
        month: "2-digit",
        day: "2-digit",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZone: "America/New_York",
      }).format(new Date(sample)),
    );
    assert.equal(isValidIanaTimeZone("America/New_York"), true);
    assert.equal(isValidIanaTimeZone("Not/A_Zone"), false);
  });
});

describe("synthesisReportNeedsProcessing", () => {
  it("returns true for pending reports and stale processing reports, false otherwise", () => {
    const baseReport: SynthesisReport = {
      id: 1,
      session_id: 1,
      question: "Q?",
      report: null,
      status: "pending",
      error_message: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    assert.equal(synthesisReportNeedsProcessing(baseReport), true);
    assert.equal(
      synthesisReportNeedsProcessing({ ...baseReport, status: "completed" }),
      false,
    );
    assert.equal(
      synthesisReportNeedsProcessing({ ...baseReport, status: "processing" }),
      false,
    );

    const staleTime = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    assert.equal(
      synthesisReportNeedsProcessing({
        ...baseReport,
        status: "processing",
        updated_at: staleTime,
      }),
      true,
    );
  });
});

describe("mapWithConcurrency", () => {
  it("preserves item order and enforces the concurrency limit", async () => {
    let active = 0;
    let maxActive = 0;
    const items = [10, 20, 30, 40, 50];

    const results = await mapWithConcurrency(items, 2, async (item, index) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      active -= 1;
      return `${index}:${item * 2}`;
    });

    assert.equal(maxActive <= 2, true);
    assert.deepEqual(results, ["0:20", "1:40", "2:60", "3:80", "4:100"]);
  });

  it("waits for other in-flight work to settle before propagating a failure", async () => {
    let laterWorkFinished = false;
    await assert.rejects(
      mapWithConcurrency([1, 2], 2, async (item) => {
        if (item === 1) throw new Error("provider failed");
        await new Promise((resolve) => setTimeout(resolve, 20));
        laterWorkFinished = true;
        return item;
      }),
      /provider failed/,
    );
    assert.equal(laterWorkFinished, true);
  });
});

describe("AI provider configuration", () => {
  it("defaults to Gemini and accepts each supported provider", () => {
    const original = process.env.AI_PROVIDER;
    try {
      delete process.env.AI_PROVIDER;
      assert.equal(getAIProvider(), "gemini");
      process.env.AI_PROVIDER = "openai";
      assert.equal(getAIProvider(), "openai");
      process.env.AI_PROVIDER = "ANTHROPIC";
      assert.equal(getAIProvider(), "anthropic");
    } finally {
      if (original === undefined) delete process.env.AI_PROVIDER;
      else process.env.AI_PROVIDER = original;
    }
  });

  it("rejects unsupported providers with a useful error", () => {
    const original = process.env.AI_PROVIDER;
    try {
      process.env.AI_PROVIDER = "unknown";
      assert.throws(() => getAIProvider(), /Choose gemini, openai, or anthropic/);
    } finally {
      if (original === undefined) delete process.env.AI_PROVIDER;
      else process.env.AI_PROVIDER = original;
    }
  });
});

describe("AI model configuration", () => {
  it("uses AI_MODEL first, then provider-specific models and defaults", () => {
    const originalValues = {
      aiModel: process.env.AI_MODEL,
      geminiModel: process.env.GEMINI_MODEL,
      openaiModel: process.env.OPENAI_MODEL,
      anthropicModel: process.env.ANTHROPIC_MODEL,
    };
    try {
      delete process.env.AI_MODEL;
      delete process.env.GEMINI_MODEL;
      delete process.env.OPENAI_MODEL;
      delete process.env.ANTHROPIC_MODEL;

      assert.equal(getAIModel("gemini"), "gemini-3.5-flash-lite");
      assert.equal(getAIModel("openai"), "gpt-6-luna");
      assert.equal(getAIModel("anthropic"), "claude-haiku-5-5");

      process.env.GEMINI_MODEL = "gemini-test";
      process.env.OPENAI_MODEL = "openai-test";
      process.env.ANTHROPIC_MODEL = "anthropic-test";

      assert.equal(getAIModel("gemini"), "gemini-test");
      assert.equal(getAIModel("openai"), "openai-test");
      assert.equal(getAIModel("anthropic"), "anthropic-test");

      process.env.AI_MODEL = "shared-model";
      assert.equal(getAIModel("gemini"), "shared-model");
      assert.equal(getAIModel("openai"), "shared-model");
      assert.equal(getAIModel("anthropic"), "shared-model");
    } finally {
      if (originalValues.aiModel === undefined) delete process.env.AI_MODEL;
      else process.env.AI_MODEL = originalValues.aiModel;
      if (originalValues.geminiModel === undefined) delete process.env.GEMINI_MODEL;
      else process.env.GEMINI_MODEL = originalValues.geminiModel;
      if (originalValues.openaiModel === undefined) delete process.env.OPENAI_MODEL;
      else process.env.OPENAI_MODEL = originalValues.openaiModel;
      if (originalValues.anthropicModel === undefined) delete process.env.ANTHROPIC_MODEL;
      else process.env.ANTHROPIC_MODEL = originalValues.anthropicModel;
    }
  });
});

describe("tab-url-state", () => {
  const modes = ["conversations", "synthesis"] as const;

  it("parses a valid tab and ignores invalid values", () => {
    assert.equal(
      parseTabSearchParam(new URLSearchParams("tab=synthesis"), modes, "conversations"),
      "synthesis",
    );
    assert.equal(
      parseTabSearchParam(new URLSearchParams("tab=unknown"), modes, "conversations"),
      "conversations",
    );
    assert.equal(
      parseTabSearchParam(new URLSearchParams(), modes, "conversations"),
      "conversations",
    );
  });

  it("omits the default tab from serialized params", () => {
    const params = withTabSearchParam(
      new URLSearchParams("tab=synthesis"),
      "conversations",
      "conversations",
    );
    assert.equal(params.toString(), "");

    const nonDefault = withTabSearchParam(new URLSearchParams(), "synthesis", "conversations");
    assert.equal(nonDefault.toString(), "tab=synthesis");
  });
});

describe("persona-url-state", () => {
  it("round-trips tag, filters, and activePersonaId through URLSearchParams", () => {
    const state = {
      tagId: 7,
      filters: {
        ...EMPTY_PERSONA_FILTERS,
        keyword: "budget",
        gender: ["Female", "Male"],
      },
      activePersonaId: 42,
    };

    const params = buildPersonaLibrarySearchParams(state);
    const parsed = parsePersonaLibrarySearchParams(params, 1);

    assert.deepEqual(parsed, state);
  });
});

describe("persona-tag-view", () => {
  it("counts personas per tag and filters by a selected tag", () => {
    const counts = buildPersonaTagCounts(samplePersonas);
    assert.equal(counts.all, 2);
    assert.equal(counts.byTag[5], 1);
    assert.equal(counts.byTag[6], 1);
    assert.equal(filterByTag(samplePersonas, 5).map((persona) => persona.id).join(","), "1");
    assert.equal(filterByTag(samplePersonas, null).length, 2);
  });
});

describe("synthesis-pdf", () => {
  it("converts markdown headings and bullets to plain lines", () => {
    const lines = markdownToPlainLines("## Themes\n\n- **Price** sensitivity\n- Annual billing");
    assert.equal(lines[0], "Themes");
    assert.equal(lines[1], "");
    assert.match(lines[2], /•.*Price/);
  });

  it("marks H1 separately from section headings", () => {
    const lines = markdownToStyledLines(
      "# Pricing synthesis\n\n## Themes\n\nBody copy.",
    );
    assert.equal(lines[0]?.kind, "heading1");
    assert.equal(lines[0]?.text, "Pricing synthesis");
    assert.equal(lines[2]?.kind, "heading");
    assert.equal(lines[4]?.kind, "body");
  });

  it("parses GFM tables into structured lines instead of raw pipe text", () => {
    const md = [
      "## Agreement and Divergence",
      "",
      "| Dimension | Consensus | Divergence |",
      "| :--- | :--- | :--- |",
      "| Culinary Habits | Everyone dines out | Meal kits split the room |",
      "| Card Mechanics | Annual fees rejected | Travel rewards debated |",
      "",
      "- Still a bullet",
    ].join("\n");

    const lines = markdownToStyledLines(md);
    assert.equal(lines[0]?.kind, "heading");
    assert.equal(lines[2]?.kind, "table");
    assert.deepEqual(lines[2]?.table?.header, ["Dimension", "Consensus", "Divergence"]);
    assert.equal(lines[2]?.table?.rows.length, 2);
    assert.equal(lines[2]?.table?.rows[0]?.[0], "Culinary Habits");
    assert.equal(lines[4]?.kind, "bullet");
    assert.doesNotMatch(markdownToPlainLines(md).join("\n"), /\| Dimension \|/);
    assert.deepEqual(parseMarkdownTableCells("| **Bold** | plain |"), ["Bold", "plain"]);
  });

  it("builds PDF containing table row copy instead of markdown pipes", async () => {
    const report: SynthesisReportWithResponses = {
      id: 43,
      session_id: 3,
      question: "How do personas compare?",
      report: [
        "## Agreement",
        "",
        "| Topic | Consensus |",
        "| --- | --- |",
        "| Fees | Most reject annual fees |",
      ].join("\n"),
      status: "completed",
      error_message: null,
      created_at: "2026-02-01T12:00:00.000Z",
      updated_at: "2026-02-01T12:01:00.000Z",
      responses: [],
    };
    assert.ok(report.report);
    const styled = markdownToStyledLines(report.report);
    const tableLine = styled.find((line) => line.kind === "table");
    assert.ok(tableLine?.table?.header.includes("Consensus"));
    assert.equal(tableLine?.table?.rows[0]?.[0], "Fees");

    const buffer = await buildSynthesisReportPdf({ report, personaNames: new Map() });
    assert.ok(buffer.length > 500);
    assert.equal(buffer.subarray(0, 4).toString("ascii"), "%PDF");
    const pdfText = buffer.toString("latin1");
    assert.doesNotMatch(pdfText, /\| Topic \|/);
  });

  it("drops markdown horizontal rule lines from PDF text", () => {
    const lines = markdownToPlainLines("## Themes\n\n---\n\n- One item");
    assert.equal(lines[0], "Themes");
    assert.equal(lines[1], "");
    assert.doesNotMatch(lines.join("\n"), /^---$/m);
    assert.match(lines[2] ?? "", /One item/);
  });

  it("parses bullet labels before colons and keeps ordered list markers", () => {
    assert.deepEqual(parseListItemLabel("Preservation of Data Structure: David Kim notes"), {
      label: "Preservation of Data Structure",
      body: "David Kim notes",
    });
    assert.deepEqual(parseListItemLabel("No colon line"), { body: "No colon line" });

    const lines = markdownToStyledLines(
      "- **Granular Audit Trails:** Required for compliance.\n\n1. First step: Do this.",
    );
    assert.equal(lines[0]?.kind, "bullet");
    assert.equal(lines[0]?.label, "Granular Audit Trails");
    assert.equal(lines[0]?.body, "Required for compliance.");
    assert.equal(lines[2]?.kind, "ordered");
    assert.equal(lines[2]?.marker, "1.");
    assert.equal(lines[2]?.label, "First step");
  });

  it("builds a non-empty PDF buffer with a PDF header", async () => {
    const report: SynthesisReportWithResponses = {
      id: 42,
      session_id: 3,
      question: "Would you subscribe at $15/month?",
      report:
        "# User Research Synthesis: Pricing Sensitivity\n\n## Summary\nMost personas wanted a trial first.",
      status: "completed",
      error_message: null,
      created_at: "2026-02-01T12:00:00.000Z",
      updated_at: "2026-02-01T12:01:00.000Z",
      responses: [
        {
          id: 2,
          synthesis_report_id: 42,
          persona_id: 5,
          content: "I would try it if there is a free week.",
          model: "test-model",
          temperature: 0.8,
          input_tokens: 50,
          output_tokens: 12,
          created_at: "2026-02-01T12:00:30.000Z",
        },
      ],
    };
    const names = new Map([[5, "Jordan Lee"]]);
    const buffer = await buildSynthesisReportPdf({ report, personaNames: names, sessionTitle: "Pricing study" });
    assert.ok(buffer.length > 500);
    assert.equal(buffer.subarray(0, 4).toString("utf8"), "%PDF");
    const pageCount = (buffer.toString("latin1").match(/\/Type\s*\/Page(?!s)/g) ?? []).length;
    assert.ok(pageCount >= 1 && pageCount <= 4, `expected a compact PDF, got ${pageCount} pages`);
  });

  it("paginates multi-page tables cleanly without extra overflow pages", async () => {
    const rows = Array.from({ length: 12 }, (_, i) =>
      `| Persona ${i + 1} | Prefers flexible dining credits that work for both groceries and delivery | High sensitivity to annual fees |`,
    ).join("\n");
    const report: SynthesisReportWithResponses = {
      id: 43,
      session_id: 3,
      question: "How should dining incentives be structured?",
      report: [
        "# User Research Synthesis: Dining Incentives",
        "",
        "| Segment | Preference | Risk |",
        "| --- | --- | --- |",
        rows,
        "",
        "## Next Steps",
        "Test a hybrid grocery and delivery credit.",
      ].join("\n"),
      status: "completed",
      error_message: null,
      created_at: "2026-02-01T12:00:00.000Z",
      updated_at: "2026-02-01T12:01:00.000Z",
      responses: [],
    };
    const buffer = await buildSynthesisReportPdf({ report, personaNames: new Map() });
    assert.equal(buffer.subarray(0, 4).toString("utf8"), "%PDF");
    const pageCount = (buffer.toString("latin1").match(/\/Type\s*\/Page(?!s)/g) ?? []).length;
    assert.equal(pageCount, 2, `expected 2 pages for 12-row table, got ${pageCount}`);
  });
});

describe("synthesis-export", () => {
  it("formats synthesis reports as Markdown and CSV", () => {
    const report: SynthesisReportWithResponses = {
      id: 9,
      session_id: 2,
      question: "Would you pay $15/month?",
      report: "## Key finding\nMost preferred annual billing.",
      status: "completed",
      error_message: null,
      created_at: "2026-02-01T12:00:00.000Z",
      updated_at: "2026-02-01T12:01:00.000Z",
      responses: [
        {
          id: 1,
          synthesis_report_id: 9,
          persona_id: 1,
          content: 'No, "$15" is too steep.',
          model: "test-model",
          temperature: 0.8,
          input_tokens: 120,
          output_tokens: 35,
          created_at: "2026-02-01T12:00:30.000Z",
        },
      ],
    };
    const names = new Map([[1, "Maya Lin"]]);
    const reportCreated = formatDateTime(report.created_at);
    const responseCreated = formatDateTime(report.responses[0]!.created_at);

    const markdown = formatSynthesisReportAsMarkdown(report, names);
    assert.match(markdown, /# Group Synthesis Report #9/);
    assert.equal(getSynthesisReportTitle(report), "Group Synthesis Report #9");
    assert.match(markdown, new RegExp(reportCreated.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(markdown, /Most preferred annual billing/);
    assert.match(markdown, /### Maya Lin/);
    assert.doesNotMatch(markdown, /Generation metadata/);
    assert.doesNotMatch(markdown, /temp 0\.8/);

    const titled = {
      ...report,
      report: "# User Research Synthesis: Make-or-Break Features\n\n## Key finding\nMost preferred annual billing.",
    };
    const titledMarkdown = formatSynthesisReportAsMarkdown(titled, names);
    assert.match(titledMarkdown, /^# User Research Synthesis: Make-or-Break Features/m);
    assert.doesNotMatch(
      titledMarkdown.split("## Synthesis Report")[1],
      /^# User Research Synthesis/m,
    );
    assert.equal(
      getSynthesisReportTitle(titled),
      "User Research Synthesis: Make-or-Break Features",
    );
    assert.equal(
      synthesisExportFilename(getSynthesisReportTitle(titled), "pdf"),
      "User Research Synthesis - Make-or-Break Features.pdf",
    );
    assert.match(
      contentDispositionAttachment("User Research Synthesis - Make-or-Break Features.pdf"),
      /filename\*=UTF-8''User%20Research%20Synthesis%20-%20Make-or-Break%20Features\.pdf/,
    );

    const csv = formatSynthesisReportAsCsv(report, names);
    assert.match(csv, /report_id,created_at,row_type/);
    assert.match(csv, /Maya Lin/);
    assert.match(csv, new RegExp(reportCreated.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(csv, /Most preferred annual billing/);
    assert.equal(
      downloadTextFile("report.csv", "content", "text/csv"),
      false,
      "download attempts outside a browser should fail gracefully",
    );
    assert.equal(
      downloadBlob("report.pdf", new Blob()),
      false,
      "blob download attempts outside a browser should fail gracefully",
    );
    assert.match(csv, /test-model,0\.8,120,35/);
    assert.match(csv, /"No, ""\$15"" is too steep\."/);
  });
});

function chatMessage(
  partial: Partial<Message> & Pick<Message, "id" | "role" | "content">,
): Message {
  return {
    session_id: 1,
    persona_id: null,
    parent_message_id: null,
    thread_root_id: null,
    created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, partial.id)).toISOString(),
    ...partial,
  };
}

describe("buildPersonaTurnHistory", () => {
  it("includes earlier broadcast questions and hides the one being answered", () => {
    const messages = [
      chatMessage({ id: 10, role: "user", content: "First question" }),
      chatMessage({
        id: 11,
        role: "persona",
        persona_id: 1,
        parent_message_id: 10,
        content: "First answer",
      }),
      chatMessage({
        id: 12,
        role: "persona",
        persona_id: 2,
        parent_message_id: 10,
        content: "Other persona",
      }),
      chatMessage({ id: 13, role: "user", content: "Second question" }),
      chatMessage({ id: 14, role: "user", content: "Later question" }),
      chatMessage({
        id: 15,
        role: "persona",
        persona_id: 1,
        parent_message_id: 14,
        content: "Later answer",
      }),
    ];

    const history = buildPersonaTurnHistory(messages, 1, { beforeMessageId: 13 });
    assert.deepEqual(
      history.map((message) => message.id),
      [10, 11],
    );
  });

  it("hides an unanswered broadcast from a turn that is not answering it", () => {
    const messages = [
      chatMessage({
        id: 1,
        role: "user",
        persona_id: 1,
        content: "Direct question",
      }),
      chatMessage({
        id: 2,
        role: "persona",
        persona_id: 1,
        parent_message_id: 1,
        content: "Direct answer",
      }),
      chatMessage({ id: 3, role: "user", content: "In-flight broadcast" }),
    ];

    const history = buildPersonaTurnHistory(messages, 1);
    assert.deepEqual(
      history.map((message) => message.id),
      [1, 2],
    );
  });

  it("keeps a thread branch separate from the channel", () => {
    const messages = [
      chatMessage({
        id: 5,
        role: "persona",
        persona_id: 1,
        content: "Channel reply",
      }),
      chatMessage({
        id: 6,
        role: "user",
        persona_id: 1,
        thread_root_id: 5,
        parent_message_id: 5,
        content: "Thread question",
      }),
      chatMessage({
        id: 7,
        role: "persona",
        persona_id: 1,
        thread_root_id: 5,
        parent_message_id: 6,
        content: "Thread answer",
      }),
    ];

    const history = buildPersonaTurnHistory(messages, 1, { threadRootId: 5 });
    assert.deepEqual(
      history.map((message) => message.id),
      [5, 6, 7],
    );
  });

  it("keeps only the newest messages when history is limited", () => {
    const messages = [1, 2, 3].map((id) =>
      chatMessage({
        id,
        role: id % 2 === 0 ? "persona" : "user",
        persona_id: 1,
        content: `Line ${id}`,
      }),
    );

    const history = buildPersonaTurnHistory(messages, 1, { limit: 2 });
    assert.deepEqual(
      history.map((message) => message.content),
      ["Line 2", "Line 3"],
    );
  });
});

describe("mergePolledSynthesisReports", () => {
  function report(
    id: number,
    status: SynthesisReport["status"],
  ): SynthesisReportWithResponses {
    return {
      id,
      session_id: 1,
      question: `Question ${id}`,
      report: null,
      status,
      error_message: null,
      created_at: new Date(Date.UTC(2026, 0, id)).toISOString(),
      updated_at: new Date(Date.UTC(2026, 0, id)).toISOString(),
      responses: [],
    };
  }

  it("keeps a local in-progress report the poll snapshot has not seen yet", () => {
    const merged = mergePolledSynthesisReports(
      [report(2, "pending"), report(1, "completed")],
      [report(1, "completed")],
    );
    assert.deepEqual(
      merged.map((item) => item.id),
      [2, 1],
    );
  });

  it("prefers the polled copy once the server returns that report", () => {
    const merged = mergePolledSynthesisReports(
      [report(2, "pending")],
      [report(2, "processing")],
    );
    assert.equal(merged[0]?.status, "processing");
  });
});
