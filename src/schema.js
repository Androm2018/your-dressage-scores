// Tool definition that forces the model to return one structured score sheet.
// The model transcribes only. It never calculates totals; validate.js does that.

const legibility = {
  type: "string",
  enum: ["clear", "uncertain", "illegible"],
  description: "How confident the transcription of this row's mark is.",
};

const markRow = {
  type: "object",
  properties: {
    number: { type: "string", description: "Movement number as printed, e.g. '1', '7a'." },
    label: {
      type: "string",
      description: "Short label of at most 8 words, e.g. 'Medium walk' or 'Left canter circle'. Do not copy the full printed test text.",
    },
    max_mark: { type: ["number", "null"], description: "Maximum mark printed for the row, usually 10." },
    coefficient: { type: ["number", "null"], description: "Coefficient printed for the row. 1 if none is shown." },
    mark: { type: ["number", "null"], description: "The judge's mark as written. Half marks allowed. null if blank or unreadable." },
    comment: { type: ["string", "null"], description: "Judge's remark for this row, transcribed verbatim. Use [?] for unreadable words." },
    legibility,
  },
  required: ["number", "label", "max_mark", "coefficient", "mark", "comment", "legibility"],
};

export const SCORE_SHEET_TOOL = {
  name: "record_score_sheet",
  description: "Record the contents of one dressage test score sheet exactly as written.",
  input_schema: {
    type: "object",
    properties: {
      competition: {
        type: "object",
        properties: {
          date: { type: ["string", "null"], description: "ISO 8601 date (YYYY-MM-DD) if shown." },
          venue: { type: ["string", "null"] },
          class_name: { type: ["string", "null"] },
          judge_name: { type: ["string", "null"] },
          judge_position: { type: ["string", "null"], description: "Letter the judge sat at, e.g. C, E, B, H, M." },
          rider_name: { type: ["string", "null"] },
          horse_name: { type: ["string", "null"] },
          competitor_number: { type: ["string", "null"] },
        },
        required: ["date", "venue", "class_name", "judge_name", "judge_position", "rider_name", "horse_name", "competitor_number"],
      },
      test: {
        type: "object",
        properties: {
          test_name: { type: ["string", "null"], description: "Test name and number as printed, e.g. 'Novice 24'." },
          organiser: { type: ["string", "null"], description: "Governing body or organiser if shown, e.g. 'British Dressage'." },
          printed_max_total: { type: ["number", "null"], description: "Maximum possible marks printed on the sheet." },
        },
        required: ["test_name", "organiser", "printed_max_total"],
      },
      movements: { type: "array", items: markRow },
      collectives: { type: "array", items: markRow, description: "Collective marks section (paces, impulsion, submission, rider, etc.)." },
      penalties: {
        type: "object",
        properties: {
          errors_of_course: { type: ["number", "null"], description: "Number of errors of course recorded." },
          marks_deducted: { type: ["number", "null"], description: "Total marks deducted as written on the sheet." },
          percentage_deducted: { type: ["number", "null"], description: "Percentage points deducted, if the sheet deducts in percent." },
          notes: { type: ["string", "null"] },
        },
        required: ["errors_of_course", "marks_deducted", "percentage_deducted", "notes"],
      },
      totals: {
        type: "object",
        properties: {
          printed_total: { type: ["number", "null"], description: "Final total marks as written." },
          printed_percentage: { type: ["number", "null"], description: "Final percentage as written, e.g. 68.25." },
          printed_placing: { type: ["string", "null"] },
        },
        required: ["printed_total", "printed_percentage", "printed_placing"],
      },
      general_comments: { type: ["string", "null"], description: "Judge's overall remarks, verbatim." },
      extraction_notes: { type: ["string", "null"], description: "Anything that made reading hard: glare, folds, crossings-out, missing parts." },
    },
    required: ["competition", "test", "movements", "collectives", "penalties", "totals", "general_comments", "extraction_notes"],
  },
};

export const EXTRACTION_PROMPT = `This is a photo or scan of a dressage test score sheet.

Transcribe it into the record_score_sheet tool.

Rules:
- Copy what is written. Do not calculate, correct or infer marks or totals.
- One entry per numbered movement, in printed order. Put collective marks in "collectives".
- Read the coefficient for every row. Use 1 where no coefficient is printed.
- Half marks (e.g. 6.5) are valid. If a mark has been crossed out and rewritten, use the final mark and mention it in extraction_notes.
- If a mark is unreadable, set it to null and legibility to "illegible". If you are unsure, give your best reading and set legibility to "uncertain".
- Transcribe judges' comments verbatim. Mark unreadable words as [?]. Do not tidy the wording.
- Labels must be short (8 words or fewer). Do not reproduce the printed test directions.
- Use null for anything not on the sheet.`;
