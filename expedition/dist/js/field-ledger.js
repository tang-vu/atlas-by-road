export const reportPrefix = "atlas-field-report-v1-";
export const groupPrefix = "atlas-field-group-v1-";
export const groupPattern = /^[A-Z0-9]{4,12}$/;
export function parseAssignment(raw) {
  const parts = typeof raw === "string" ? raw.split(".") : [];
  const [place, group, parent] = parts;
  if ((parts.length !== 2 && parts.length !== 3) ||
      !/^[a-z0-9-]+$/.test(place) || !groupPattern.test(group) ||
      (parts.length === 3 && !groupPattern.test(parent))) return null;
  return { place, group, parent: parent || null };
}
const targets = { car: 55, boat: 70, plane: 230 };
export const surveyTarget = (scene) => targets[scene.vehicle];

export function parseReport(raw, catalog, scenes) {
  if (typeof raw !== "string" || raw.length > 120) return null;
  const parts = raw.split(".");
  const [version, place, group, id, meters, answer, prediction] = parts;
  const p = catalog.get(place);
  if (
    !((version === "1" && parts.length === 6) ||
      (version === "2" && parts.length === 7 && /^[012]$/.test(prediction))) ||
    !p ||
    !groupPattern.test(group) ||
    !/^[0-9A-F]{10}$/.test(id) ||
    !/^(0|[1-9]\d{0,2})$/.test(meters) ||
    Number(meters) > surveyTarget(scenes[place]) ||
    !/^[012]$/.test(answer)
  )
    return null;
  return { raw, p, group, id, manual: Number(meters), answer: Number(answer),
    prediction: version === "2" ? Number(prediction) : null };
}

const reportKey = (r) => reportPrefix + r.group + "-" + r.id;

function reportFromToken(token, parse) {
  // Only read the fragment. Pasted links never trigger a network request.
  try {
    const fragment = token.startsWith("#") ? token : new URL(token).hash;
    return fragment.startsWith("#report=") ? parse(fragment.slice(8)) : null;
  } catch {
    return null;
  }
}

export function reviewReports(text, parse, storage, filter = "") {
  const ready = [],
    issues = [],
    candidates = new Map();
  let duplicates = 0;
  for (const [offset, line] of text.split(/\r\n?|\n/).entries()) {
    if (!line.trim()) continue;
    const number = offset + 1;
    const tokens =
      line.match(/(?:https?:\/\/|#report=)[^\s<>"'()\[\]]+/gi) || [];
    if (!tokens.length)
      issues.push({ line: number, reason: "Chưa thấy liên kết phiếu." });
    for (const token of tokens) {
      const report = reportFromToken(token.replace(/[.,;!]+$/, ""), parse);
      if (!report) {
        issues.push({ line: number, reason: "Liên kết phiếu chưa hợp lệ." });
        continue;
      }
      if (filter && report.group !== filter) {
        issues.push({
          line: number,
          reason: "Phiếu thuộc chuyến " + report.group + ".",
        });
        continue;
      }
      const key = reportKey(report);
      if (!candidates.has(key)) candidates.set(key, []);
      candidates.get(key).push({ number, report });
    }
  }
  for (const [key, entries] of candidates) {
    const { report } = entries[0];
    const existing = storage.getItem(key);
    const assigned = storage.getItem(groupPrefix + report.group);
    let reason;
    const assignment = parseAssignment(assigned);
    if (assigned && (assignment?.place !== report.p.id || assignment.group !== report.group))
      reason = "Địa danh khác với chuyến đã giao.";
    if (
      entries.some((e) => e.report.raw !== report.raw) ||
      (existing !== null && existing !== report.raw)
    )
      reason = "Mã " + report.id + " có nhiều nội dung khác nhau.";
    if (reason) {
      for (const e of entries) issues.push({ line: e.number, reason });
    } else if (existing === report.raw) {
      duplicates += entries.length;
    } else {
      ready.push(report);
      duplicates += entries.length - 1;
    }
  }
  return { ready, duplicates, issues: issues.sort((a, b) => a.line - b.line) };
}

// Serialize every writer (including individual report saves) across supported
// tabs. Re-read under the lock, since a preview can outlive another import.
export async function saveReports(text, parse, storage, filter = "") {
  const write = () => {
    const review = reviewReports(text, parse, storage, filter);
    let saved = 0;
    for (const report of review.ready) {
      try {
        storage.setItem(reportKey(report), report.raw);
        saved++;
      } catch {
        break;
      }
    }
    return {
      saved,
      pending: review.ready.length - saved,
      duplicates: review.duplicates,
      issues: review.issues,
    };
  };
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request(reportPrefix, write) : write();
}

export function pairedAnswers(rows, bank) {
  const result = { pairedAttempts: 0, initiallyCorrect: 0, finallyCorrect: 0,
    correctedAttempts: 0, lostCorrectAttempts: 0 };
  for (const row of rows) {
    if (row.prediction == null) continue;
    const answer = bank[row.p.id].answer;
    const before = row.prediction === answer;
    const after = row.answer === answer;
    result.pairedAttempts++;
    if (before) result.initiallyCorrect++;
    if (after) result.finallyCorrect++;
    if (!before && after) result.correctedAttempts++;
    if (before && !after) result.lostCorrectAttempts++;
  }
  return result;
}

export function summarizeReports(rows, bank, points) {
  let sum = 0,
    correct = 0;
  const questions = new Map();
  for (const r of rows) {
    const note = bank[r.p.id];
    const { navigation, observation } = points(r, note);
    sum += navigation + observation;
    if (r.answer === note.answer) correct++;
    if (!questions.has(r.p.id))
      questions.set(r.p.id, { place: r.p, note, votes: [0, 0, 0], misses: 0 });
    const q = questions.get(r.p.id);
    q.votes[r.answer]++;
    if (r.answer !== note.answer) q.misses++;
  }
  return {
    count: rows.length,
    correct,
    average: rows.length ? Math.round((sum / rows.length) * 10) / 10 : 0,
    questions: [...questions.values()].sort(
      (a, b) =>
        b.misses - a.misses || a.place.name.localeCompare(b.place.name, "vi"),
    ),
  };
}
