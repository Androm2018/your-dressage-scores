// Arithmetic checks on a transcribed sheet. The model reads; this file verifies.
// A sheet is "reconciled" only when every row is readable and the sums match
// what the judge's writer printed.

const TOTAL_TOLERANCE = 0.25; // marks
const PERCENT_TOLERANCE = 0.06; // percentage points (sheets round to 2–3 dp)

const round = (n, dp = 3) => Math.round(n * 10 ** dp) / 10 ** dp;

function checkRow(row, section, index) {
  const problems = [];
  const max = row.max_mark ?? 10;
  if (row.mark === null || row.mark === undefined) problems.push("mark missing");
  else {
    if (row.mark < 0 || row.mark > max) problems.push(`mark ${row.mark} outside 0–${max}`);
    if (Math.abs(row.mark * 2 - Math.round(row.mark * 2)) > 1e-9) problems.push(`mark ${row.mark} is not a whole or half mark`);
  }
  if (row.coefficient === null || row.coefficient === undefined) problems.push("coefficient missing");
  if (row.legibility && row.legibility !== "clear") problems.push(`legibility: ${row.legibility}`);
  return problems.length ? { section, index, number: row.number, problems } : null;
}

export function validateSheet(sheet) {
  const movements = sheet.movements ?? [];
  const collectives = sheet.collectives ?? [];
  const rows = [
    ...movements.map((r, i) => ["movements", i, r]),
    ...collectives.map((r, i) => ["collectives", i, r]),
  ];

  const flagged_rows = rows.map(([s, i, r]) => checkRow(r, s, i)).filter(Boolean);

  let gross = 0;
  let max = 0;
  for (const [, , r] of rows) {
    const coef = r.coefficient ?? 1;
    gross += (r.mark ?? 0) * coef;
    max += (r.max_mark ?? 10) * coef;
  }

  const p = sheet.penalties ?? {};
  const marksDeducted = p.marks_deducted ?? 0;
  const pctDeducted = p.percentage_deducted ?? 0;
  const computedTotal = gross - marksDeducted;
  const computedPercentage = max > 0 ? (computedTotal / max) * 100 - pctDeducted : null;

  const printedTotal = sheet.totals?.printed_total ?? null;
  const printedPct = sheet.totals?.printed_percentage ?? null;
  const printedMax = sheet.test?.printed_max_total ?? null;

  const checks = [];
  const add = (name, pass, detail) => checks.push({ name, pass, detail });

  add("has_movements", movements.length > 0, `${movements.length} movements, ${collectives.length} collectives`);
  add("rows_readable", flagged_rows.length === 0, `${flagged_rows.length} row(s) need review`);

  if (printedMax !== null) {
    add("max_total_matches", Math.abs(printedMax - max) <= TOTAL_TOLERANCE, `computed ${round(max)} vs printed ${printedMax}`);
  }
  if (printedTotal !== null) {
    add("total_matches", Math.abs(printedTotal - computedTotal) <= TOTAL_TOLERANCE, `computed ${round(computedTotal)} vs printed ${printedTotal}`);
  } else {
    add("total_matches", false, "no printed total found");
  }
  if (printedPct !== null && computedPercentage !== null) {
    add("percentage_matches", Math.abs(printedPct - computedPercentage) <= PERCENT_TOLERANCE, `computed ${round(computedPercentage)} vs printed ${printedPct}`);
  } else {
    add("percentage_matches", false, "no printed percentage found");
  }

  return {
    status: checks.every((c) => c.pass) ? "reconciled" : "needs_review",
    checks,
    flagged_rows,
    computed: {
      gross_marks: round(gross),
      max_marks: round(max),
      total: round(computedTotal),
      percentage: computedPercentage === null ? null : round(computedPercentage),
    },
  };
}
