import { test } from "node:test";
import assert from "node:assert/strict";
import { validateSheet } from "../src/validate.js";

// Fictional test: max = 10 + 10x2 + 10 + collective 10x2 = 60
const row = (number, mark, coefficient = 1, legibility = "clear") => ({
  number, label: `Movement ${number}`, max_mark: 10, coefficient, mark, comment: null, legibility,
});

function sheet(overrides = {}) {
  return {
    competition: {}, test: { test_name: "Fictional 1", organiser: null, printed_max_total: 60 },
    movements: [row("1", 7), row("2", 6.5, 2), row("3", 7)],
    collectives: [row("C1", 7, 2)],
    penalties: { errors_of_course: 0, marks_deducted: null, percentage_deducted: null, notes: null },
    totals: { printed_total: 41, printed_percentage: 68.33, printed_placing: "3" },
    general_comments: null, extraction_notes: null,
    ...overrides,
  };
}

test("clean sheet reconciles", () => {
  const v = validateSheet(sheet());
  assert.equal(v.status, "reconciled");
  assert.equal(v.computed.total, 41); // 7 + 13 + 7 + 14
  assert.equal(v.computed.max_marks, 60);
  assert.equal(v.computed.percentage, 68.333);
});

test("misread mark breaks the total and is caught", () => {
  const s = sheet();
  s.movements[1].mark = 5.5; // model misread 6.5 as 5.5 → total off by 2
  const v = validateSheet(s);
  assert.equal(v.status, "needs_review");
  assert.equal(v.checks.find((c) => c.name === "total_matches").pass, false);
});

test("marks deducted for an error of course are applied", () => {
  const s = sheet({
    penalties: { errors_of_course: 1, marks_deducted: 2, percentage_deducted: null, notes: null },
    totals: { printed_total: 39, printed_percentage: 65, printed_placing: null },
  });
  assert.equal(validateSheet(s).status, "reconciled");
});

test("uncertain, missing and impossible marks are flagged", () => {
  const s = sheet();
  s.movements[0].legibility = "uncertain";
  s.movements[2].mark = null;
  s.collectives[0].mark = 7.3;
  const v = validateSheet(s);
  assert.equal(v.flagged_rows.length, 3);
  assert.equal(v.status, "needs_review");
});

test("missing printed totals cannot reconcile", () => {
  const v = validateSheet(sheet({ totals: { printed_total: null, printed_percentage: null, printed_placing: null } }));
  assert.equal(v.status, "needs_review");
});
