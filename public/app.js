const $ = (id) => document.getElementById(id);
const MAX_EDGE = 2400; // px; keeps photos well under the API's image size limit

let current = null; // { id, sheet, validation }

// ---- pilot key (remembered per browser where storage works) ----
try { $("pilot-key").value = localStorage.getItem("pilotKey") ?? ""; } catch {}
$("pilot-key").addEventListener("change", (e) => {
  try { localStorage.setItem("pilotKey", e.target.value); } catch {}
});
const headers = (extra = {}) => ({ "x-pilot-key": $("pilot-key").value, ...extra });

// ---- upload ----
async function shrinkImage(file) {
  if (!file.type.startsWith("image/")) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 4_000_000) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.88));
  return new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" });
}

$("file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const status = $("upload-status");
  status.textContent = "Preparing image…";
  try {
    const prepared = await shrinkImage(file);
    const body = new FormData();
    body.append("file", prepared);
    status.textContent = "Reading the sheet. This usually takes 20–60 seconds…";
    const res = await fetch("/api/sheets", { method: "POST", headers: headers(), body });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? `Upload failed (${res.status})`);
    status.textContent = "";
    await showReview(data);
  } catch (err) {
    status.textContent = `Error: ${err.message}`;
  } finally {
    e.target.value = "";
  }
});

// ---- review ----
async function showReview(data) {
  current = data;
  $("upload-panel").hidden = true;
  $("review-panel").hidden = false;
  $("review-status").textContent = "";
  $("confirm").disabled = false;

  const img = await fetch(`/api/sheets/${data.id}/image`, { headers: headers() });
  const url = URL.createObjectURL(await img.blob());
  $("sheet-img").src = url;
  $("sheet-link").href = url;

  renderDetails(data.sheet);
  renderRows("movements", data.sheet.movements ?? []);
  renderRows("collectives", data.sheet.collectives ?? []);
  renderTotals(data.sheet);
  $("general-comments").value = data.sheet.general_comments ?? "";
  renderValidation(data.validation);
}

const DETAIL_FIELDS = [
  ["competition", "date", "Date"], ["competition", "venue", "Venue"], ["competition", "class_name", "Class"],
  ["competition", "horse_name", "Horse"], ["competition", "rider_name", "Rider"],
  ["competition", "judge_name", "Judge"], ["competition", "judge_position", "Judge at"],
  ["test", "test_name", "Test"], ["test", "organiser", "Organiser"],
];
const TOTAL_FIELDS = [
  ["test", "printed_max_total", "Max marks", "number"], ["totals", "printed_total", "Total marks", "number"],
  ["totals", "printed_percentage", "Percentage", "number"], ["totals", "printed_placing", "Placing"],
  ["penalties", "errors_of_course", "Errors of course", "number"],
  ["penalties", "marks_deducted", "Marks deducted", "number"],
  ["penalties", "percentage_deducted", "% deducted", "number"],
];

function fieldInput(sheet, [group, field, label, type = "text"]) {
  const value = sheet[group]?.[field] ?? "";
  return `<label>${label}<input data-group="${group}" data-field="${field}" type="${type}" step="any" value="${escapeHtml(value)}"></label>`;
}
function renderDetails(sheet) { $("details").innerHTML = DETAIL_FIELDS.map((f) => fieldInput(sheet, f)).join(""); }
function renderTotals(sheet) { $("totals").innerHTML = TOTAL_FIELDS.map((f) => fieldInput(sheet, f)).join(""); }

function renderRows(section, rows) {
  const table = $(section);
  table.innerHTML = `<thead><tr><th>No.</th><th>Movement</th><th>Mark</th><th>Coef.</th><th>Max</th><th>Comment</th></tr></thead>`;
  const tbody = document.createElement("tbody");
  rows.forEach((r, i) => {
    const tr = document.createElement("tr");
    tr.dataset.section = section;
    tr.dataset.index = i;
    tr.innerHTML = `
      <td class="no">${escapeHtml(r.number)}</td>
      <td><input data-k="label" value="${escapeHtml(r.label ?? "")}"><div class="problems"></div></td>
      <td class="num"><input data-k="mark" type="number" step="0.5" min="0" value="${r.mark ?? ""}"></td>
      <td class="num"><input data-k="coefficient" type="number" step="any" min="0" value="${r.coefficient ?? 1}"></td>
      <td class="num"><input data-k="max_mark" type="number" step="any" min="0" value="${r.max_mark ?? 10}"></td>
      <td><textarea data-k="comment" rows="1">${escapeHtml(r.comment ?? "")}</textarea></td>`;
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
}

function renderValidation(v) {
  const summary = $("summary");
  summary.className = `summary ${v.status}`;
  summary.textContent = v.status === "reconciled"
    ? `Sums reconcile: ${v.computed.total} / ${v.computed.max_marks} marks (${v.computed.percentage}%)`
    : `Needs review — computed ${v.computed.total} / ${v.computed.max_marks} marks (${v.computed.percentage}%)`;
  $("checks").innerHTML = v.checks
    .map((c) => `<li class="${c.pass ? "pass" : ""}">${escapeHtml(c.name.replaceAll("_", " "))}: ${escapeHtml(c.detail)}</li>`)
    .join("");

  document.querySelectorAll("tr[data-section]").forEach((tr) => {
    tr.classList.remove("flagged");
    tr.querySelector(".problems").textContent = "";
  });
  for (const f of v.flagged_rows) {
    const tr = document.querySelector(`tr[data-section="${f.section}"][data-index="${f.index}"]`);
    if (!tr) continue;
    tr.classList.add("flagged");
    const box = tr.querySelector(".problems");
    box.textContent = f.problems.join("; ") + " ";
    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "link";
    ok.textContent = "Reading is correct";
    ok.addEventListener("click", () => { tr.dataset.checked = "1"; $("recheck").click(); });
    box.appendChild(ok);
  }
}

// ---- gather edits back into a sheet object ----
const num = (s) => (s === "" || s === null ? null : Number(s));
function collectSheet() {
  const sheet = structuredClone(current.sheet);
  document.querySelectorAll("#details input, #totals input").forEach((input) => {
    const { group, field } = input.dataset;
    sheet[group] ??= {};
    sheet[group][field] = input.type === "number" ? num(input.value) : input.value.trim() || null;
  });
  for (const section of ["movements", "collectives"]) {
    document.querySelectorAll(`tr[data-section="${section}"]`).forEach((tr) => {
      const row = sheet[section][Number(tr.dataset.index)];
      const val = (k) => tr.querySelector(`[data-k="${k}"]`).value;
      const markChanged = num(val("mark")) !== row.mark;
      row.label = val("label").trim();
      row.mark = num(val("mark"));
      row.coefficient = num(val("coefficient"));
      row.max_mark = num(val("max_mark"));
      row.comment = val("comment").trim() || null;
      // A human has checked this row if they changed the mark or pressed "Reading is correct".
      if (markChanged || tr.dataset.checked === "1") row.legibility = row.mark === null ? "illegible" : "clear";
    });
  }
  sheet.general_comments = $("general-comments").value.trim() || null;
  return sheet;
}

async function save(confirm) {
  const sheet = collectSheet();
  const res = await fetch(`/api/sheets/${current.id}${confirm ? "/confirm" : ""}`, {
    method: confirm ? "POST" : "PUT",
    headers: headers({ "content-type": "application/json" }),
    body: JSON.stringify({ sheet }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `Save failed (${res.status})`);
  current.sheet = sheet;
  current.validation = data.validation;
  renderValidation(data.validation);
  return data;
}

$("recheck").addEventListener("click", async () => {
  try { await save(false); $("review-status").textContent = "Re-checked."; }
  catch (err) { $("review-status").textContent = `Error: ${err.message}`; }
});

$("confirm").addEventListener("click", async () => {
  try {
    await save(false); // re-check the latest edits first
    if (current.validation.status !== "reconciled" &&
        !confirm("The sums still don't reconcile. Save anyway?")) return;
    await save(true);
    $("review-status").textContent = "Saved to the horse's record.";
    $("confirm").disabled = true;
  } catch (err) { $("review-status").textContent = `Error: ${err.message}`; }
});

$("another").addEventListener("click", () => {
  $("review-panel").hidden = true;
  $("upload-panel").hidden = false;
});

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
