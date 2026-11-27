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
import {
  buildPersonaCounts,
  countPersonasInSubtree,
  filterByFolderView,
} from "@/lib/persona-folder-view";
import { normalizeGeneratedPersona } from "@/lib/persona-generation";
import {
  buildPersonaLibrarySearchParams,
  parsePersonaLibrarySearchParams,
} from "@/lib/persona-url-state";
import { synthesisReportNeedsProcessing } from "@/lib/synthesis";
import {
  formatSynthesisReportAsCsv,
  formatSynthesisReportAsMarkdown,
} from "@/lib/synthesis-export";
import { getThreadMessages } from "@/lib/thread-messages";
import type {
  Message,
  PersonaFolderTreeNode,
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
    folder_id: 10,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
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
    folder_id: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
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

  it("enables SSL with rejectUnauthorized=false for public hosted URLs", () => {
    assert.deepEqual(
      resolvePgSsl("postgresql://u:p@monorail.proxy.rlwy.net:12345/railway"),
      { rejectUnauthorized: false },
    );
    assert.deepEqual(
      resolvePgSsl("postgresql://u:p@remote.host:5432/db?sslmode=require"),
      { rejectUnauthorized: false },
    );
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

      assert.equal(getAIModel("gemini"), "gemini-3.5-flash");
      assert.equal(getAIModel("openai"), "gpt-4o-mini");
      assert.equal(getAIModel("anthropic"), "claude-haiku-4-5-20251001");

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

describe("persona-url-state", () => {
  it("round-trips folderView, filters, and activePersonaId through URLSearchParams", () => {
    const state = {
      folderView: { type: "folder" as const, folderId: 7 },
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

describe("persona-folder-view", () => {
  it("counts and filters personas by folder view and subtree", () => {
    const counts = buildPersonaCounts(samplePersonas);
    assert.equal(counts.all, 2);
    assert.equal(counts.unfiled, 1);
    assert.equal(counts.byFolder[10], 1);

    const unfiled = filterByFolderView(samplePersonas, { type: "unfiled" });
    assert.equal(unfiled.length, 1);
    assert.equal(unfiled[0].id, 2);

    const tree: PersonaFolderTreeNode[] = [
      {
        id: 10,
        name: "Root",
        parent_id: null,
        created_at: "",
        updated_at: "",
        children: [
          {
            id: 11,
            name: "Child",
            parent_id: 10,
            created_at: "",
            updated_at: "",
            children: [],
          },
        ],
      },
    ];
    assert.equal(
      countPersonasInSubtree(10, tree, { 10: 1, 11: 3 }),
      4,
    );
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
          created_at: "2026-02-01T12:00:30.000Z",
        },
      ],
    };
    const names = new Map([[1, "Maya Lin"]]);

    const markdown = formatSynthesisReportAsMarkdown(report, names);
    assert.match(markdown, /# Group Synthesis Report #9/);
    assert.match(markdown, /### Maya Lin/);

    const csv = formatSynthesisReportAsCsv(report, names);
    assert.match(csv, /report_id,created_at,row_type/);
    assert.match(csv, /"No, ""\$15"" is too steep\."/);
  });
});
