import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ApiError,
  getPgErrorCode,
  parseNonNegativeInt,
  parsePositiveIntId,
  parsePositiveIntIdList,
  readJsonObject,
} from "@/lib/api-validation";
import {
  checkLoginLockout,
  checkLlmRateLimit,
  clearLoginAttempts,
  recordFailedLogin,
} from "@/lib/rate-limit";
import { buildPersonaTurnHistory } from "@/lib/turn-history";
import type { Message } from "@/lib/types";

describe("api-validation", () => {
  it("accepts only canonical positive safe integers for IDs", () => {
    assert.equal(parsePositiveIntId(1), 1);
    assert.equal(parsePositiveIntId("42"), 42);
    assert.equal(parsePositiveIntId(" 7 "), 7);
    assert.equal(parsePositiveIntId(Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER);

    // Reject zero, negatives, floats, empty strings, booleans, leading zeros, scientific notation, and overflows.
    for (const invalid of [
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      "",
      "   ",
      "0",
      "01",
      "-5",
      "1.5",
      "1e2",
      "abc",
      "99999999999999999999",
      true,
      false,
      null,
      undefined,
      {},
      [],
    ]) {
      assert.equal(
        parsePositiveIntId(invalid),
        null,
        `expected ${JSON.stringify(invalid)} to be rejected`,
      );
    }
  });

  it("accepts only canonical non-negative safe integers for pagination offsets", () => {
    assert.equal(parseNonNegativeInt(0), 0);
    assert.equal(parseNonNegativeInt("0"), 0);
    assert.equal(parseNonNegativeInt("25"), 25);

    for (const invalid of [-1, 1.5, "1.5", "-1", "00", "abc", "", null, true]) {
      assert.equal(parseNonNegativeInt(invalid), null);
    }
  });

  it("validates and deduplicates positive integer ID arrays without silently dropping bad items", () => {
    assert.deepEqual(parsePositiveIntIdList([3, 1, 3, "2"]), {
      ok: true,
      ids: [3, 1, 2],
    });
    assert.deepEqual(parsePositiveIntIdList([]), { ok: true, ids: [] });

    for (const invalid of [
      null,
      "123",
      123,
      {},
      [1, 0],
      [1, -2],
      [1, 1.5],
      [1, "abc"],
      [1, true],
      [1, ""],
    ]) {
      assert.deepEqual(parsePositiveIntIdList(invalid), { ok: false });
    }
  });

  it("reads only plain JSON objects from Request bodies", async () => {
    const validRequest = new Request("https://example.invalid/test", {
      method: "POST",
      body: JSON.stringify({ title: "Study" }),
      headers: { "Content-Type": "application/json" },
    });
    const ok = await readJsonObject(validRequest);
    assert.deepEqual(ok, { ok: true, body: { title: "Study" } });

    for (const rawBody of ["not-json", "null", "[]", '"hello"', "123", "true"]) {
      const req = new Request("https://example.invalid/test", {
        method: "POST",
        body: rawBody,
        headers: { "Content-Type": "application/json" },
      });
      const result = await readJsonObject(req);
      assert.equal(result.ok, false, `expected ${rawBody} to fail readJsonObject`);
    }
  });

  it("extracts PostgreSQL error codes safely and constructs ApiError with status", () => {
    assert.equal(getPgErrorCode({ code: "23503" }), "23503");
    assert.equal(getPgErrorCode(new Error("plain")), null);
    assert.equal(getPgErrorCode(null), null);

    const err = new ApiError(409, "Conflict");
    assert.equal(err.status, 409);
    assert.equal(err.message, "Conflict");
    assert.equal(err.name, "ApiError");
  });
});

describe("concurrent broadcast turn history", () => {
  function msg(partial: Partial<Message> & Pick<Message, "id" | "role" | "content">): Message {
    return {
      session_id: 1,
      persona_id: null,
      parent_message_id: null,
      thread_root_id: null,
      created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, partial.id)).toISOString(),
      ...partial,
    };
  }

  it("excludes an earlier unanswered in-flight broadcast even when beforeMessageId is larger", () => {
    // Broadcast 10 was answered by persona 1. Broadcast 12 started earlier than
    // broadcast 13 but persona 1 has not replied to 12 yet (still in-flight or failing).
    // When persona 1 answers broadcast 13, broadcast 12 must NOT leak into history.
    const messages = [
      msg({ id: 10, role: "user", content: "Answered question" }),
      msg({
        id: 11,
        role: "persona",
        persona_id: 1,
        parent_message_id: 10,
        content: "Answered reply",
      }),
      msg({ id: 12, role: "user", content: "Concurrent unanswered broadcast" }),
      msg({ id: 13, role: "user", content: "Current broadcast" }),
    ];

    const history = buildPersonaTurnHistory(messages, 1, { beforeMessageId: 13 });
    assert.deepEqual(
      history.map((item) => item.id),
      [10, 11],
    );
  });
});

describe("rate-limit", () => {
  it("locks out after 5 failed attempts and resets on clear", () => {
    const key = `test-ip:${Date.now()}`;
    const start = 1_000_000;
    try {
      for (let i = 0; i < 4; i++) {
        const res = recordFailedLogin([key], start + i * 1000);
        assert.equal(res.locked, false);
      }
      const fifth = recordFailedLogin([key], start + 4000);
      assert.equal(fifth.locked, true);
      assert.ok(fifth.retryAfterSeconds > 0);

      const checked = checkLoginLockout([key], start + 5000);
      assert.equal(checked.locked, true);

      clearLoginAttempts([key]);
      assert.equal(checkLoginLockout([key], start + 6000).locked, false);
    } finally {
      clearLoginAttempts([key]);
    }
  });

  it("enforces sliding-window LLM rate limits per session", () => {
    const key = `test-llm-session:${Date.now()}`;
    const start = 2_000_000;
    for (let i = 0; i < 30; i++) {
      assert.equal(checkLlmRateLimit(key, start + i * 100).allowed, true);
    }
    const blocked = checkLlmRateLimit(key, start + 3000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds >= 1);

    // After the 10-minute window passes, requests are allowed again.
    assert.equal(checkLlmRateLimit(key, start + 10 * 60 * 1000 + 5000).allowed, true);
  });
});
