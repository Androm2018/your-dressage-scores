// Writes a user-confirmed sheet into the core tables in one D1 batch.

const key = (s) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

async function findOrCreate(env, table, name) {
  if (!name || !name.trim()) return null;
  const nameKey = key(name);
  const existing = await env.DB.prepare(`SELECT id FROM ${table} WHERE name_key = ?`).bind(nameKey).first();
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  await env.DB.prepare(`INSERT INTO ${table} (id, name, name_key) VALUES (?, ?, ?)`).bind(id, name.trim(), nameKey).run();
  return id;
}

async function findOrCreateTest(env, sheet) {
  const testName = sheet.test?.test_name;
  if (!testName) return null;
  const testKey = `${key(sheet.test?.organiser)}|${key(testName)}`;
  const existing = await env.DB.prepare("SELECT id FROM tests WHERE test_key = ?").bind(testKey).first();
  if (existing) return existing.id;

  const id = crypto.randomUUID();
  const statements = [
    env.DB.prepare("INSERT INTO tests (id, organiser, test_name, test_key, max_total) VALUES (?, ?, ?, ?, ?)")
      .bind(id, sheet.test?.organiser ?? null, testName, testKey, sheet.test?.printed_max_total ?? null),
  ];
  const rowStmt = (section, r, i) =>
    env.DB.prepare(
      "INSERT INTO test_rows (test_id, section, position, number, label, max_mark, coefficient) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).bind(id, section, i, String(r.number), r.label ?? null, r.max_mark ?? 10, r.coefficient ?? 1);
  (sheet.movements ?? []).forEach((r, i) => statements.push(rowStmt("movement", r, i)));
  (sheet.collectives ?? []).forEach((r, i) => statements.push(rowStmt("collective", r, i)));
  await env.DB.batch(statements);
  return id;
}

export async function confirmSheet(env, uploadId, sheet, validation) {
  const c = sheet.competition ?? {};
  const horseId = await findOrCreate(env, "horses", c.horse_name);
  const riderId = await findOrCreate(env, "riders", c.rider_name);
  const testId = await findOrCreateTest(env, sheet);
  const resultId = crypto.randomUUID();

  const statements = [
    env.DB.prepare(
      `INSERT INTO results (id, sheet_upload_id, horse_id, rider_id, test_id, competition_date, venue, class_name,
         judge_name, judge_position, total_marks, max_marks, percentage, placing, errors_of_course, general_comments)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      resultId, uploadId, horseId, riderId, testId, c.date ?? null, c.venue ?? null, c.class_name ?? null,
      c.judge_name ?? null, c.judge_position ?? null,
      sheet.totals?.printed_total ?? validation.computed.total,
      validation.computed.max_marks,
      sheet.totals?.printed_percentage ?? validation.computed.percentage,
      sheet.totals?.printed_placing ?? null,
      sheet.penalties?.errors_of_course ?? null,
      sheet.general_comments ?? null
    ),
  ];
  const markStmt = (section, r, i) =>
    env.DB.prepare(
      `INSERT INTO marks (result_id, section, position, number, label, mark, max_mark, coefficient, comment)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(resultId, section, i, String(r.number), r.label ?? null, r.mark ?? null, r.max_mark ?? 10, r.coefficient ?? 1, r.comment ?? null);
  (sheet.movements ?? []).forEach((r, i) => statements.push(markStmt("movement", r, i)));
  (sheet.collectives ?? []).forEach((r, i) => statements.push(markStmt("collective", r, i)));
  statements.push(
    env.DB.prepare(
      "UPDATE sheet_uploads SET status = 'confirmed', confirmed_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?"
    ).bind(uploadId)
  );
  await env.DB.batch(statements);
  return resultId;
}
