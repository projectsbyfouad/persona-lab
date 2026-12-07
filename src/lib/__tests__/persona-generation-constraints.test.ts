import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  EMPTY_GENERATION_CONSTRAINTS,
  formatGenerationConstraintsPrompt,
  getGenerationConstraintOptions,
  hasActiveGenerationConstraints,
  sanitizeGenerationConstraints,
} from "@/lib/persona-generation-constraints";

describe("persona-generation-constraints", () => {
  it("provides pre-selectable age ranges, genders, income, education, tech, and marital status", () => {
    const options = getGenerationConstraintOptions([]);
    assert.ok(options.age_range?.includes("20-30"));
    assert.ok(options.age_range?.includes("30-40"));
    assert.ok(options.age_range?.includes("40-50"));
    assert.deepEqual(options.gender, ["Female", "Male", "Non-binary"]);
    assert.ok((options.income_bracket?.length ?? 0) > 0);
    assert.ok((options.education?.length ?? 0) > 0);
    assert.deepEqual(options.tech_savviness, ["low", "moderate", "high", "expert"]);
    assert.ok((options.marital_status?.length ?? 0) > 0);
  });

  it("sanitizes untrusted constraint payloads and detects active constraints", () => {
    assert.equal(hasActiveGenerationConstraints(EMPTY_GENERATION_CONSTRAINTS), false);

    const sanitized = sanitizeGenerationConstraints({
      age_range: ["20-30", "30-40", " 20-30 ", 123],
      gender: ["Male"],
      unknown_field: ["ignored"],
    });

    assert.deepEqual(sanitized.age_range, ["20-30", "30-40"]);
    assert.deepEqual(sanitized.gender, ["Male"]);
    assert.equal(hasActiveGenerationConstraints(sanitized), true);
  });

  it("formats active constraints into strict prompt rules", () => {
    assert.equal(formatGenerationConstraintsPrompt(EMPTY_GENERATION_CONSTRAINTS), "");

    const prompt = formatGenerationConstraintsPrompt({
      age_range: ["20-30", "30-40", "40-50"],
      gender: ["Male"],
    });

    assert.match(prompt, /HARD DEMOGRAPHIC CONSTRAINTS/);
    assert.match(prompt, /20-30, 30-40, 40-50/);
    assert.match(prompt, /Male/);
  });
});
