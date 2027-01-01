export const MAX_BULK_QUESTIONS = 5000;
export const MAX_JSON_BYTES = 25 * 1024 * 1024;

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const clean = (value) => value == null ? "" : String(value).trim();
const letter = (index) => String.fromCharCode(65 + index);

function normalizeOptions(value, rowNumber) {
  if (Array.isArray(value)) {
    return value.map((option, index) => {
      if (typeof option === "string" || typeof option === "number") {
        return { id: letter(index), text: clean(option) };
      }
      if (!isRecord(option)) throw new Error(`Question ${rowNumber}: each option must be text or an object.`);
      return { id: clean(option.id) || letter(index), text: clean(option.text ?? option.label ?? option.value) };
    });
  }
  if (isRecord(value)) {
    return Object.entries(value).map(([id, option]) => ({
      id: clean(id),
      text: clean(isRecord(option) ? option.text ?? option.label ?? option.value : option),
    }));
  }
  throw new Error(`Question ${rowNumber}: options must be an array or an object.`);
}

function normalizeContribution(row, shared, index) {
  const rowNumber = index + 1;
  if (!isRecord(row)) throw new Error(`Question ${rowNumber}: expected a JSON object.`);
  const nested = isRecord(row.question) ? row.question : null;
  const question = nested || row;
  const metadata = { ...shared, ...row };
  const exam = clean(metadata.exam);
  const subject = clean(metadata.subject);
  const topic = clean(metadata.topic);
  const year = Number(metadata.year);
  const options = normalizeOptions(question.options, rowNumber);
  const normalized = {
    exam,
    year,
    subject,
    topic,
    sub_topic: clean(metadata.sub_topic),
    question: {
      type: clean(question.type) || "mcq",
      question: clean(question.question),
      options,
      answer: clean(question.answer),
      accepted: Array.isArray(question.accepted) ? question.accepted.map(clean) : [],
      tolerance: Number(question.tolerance ?? 0),
      explanation: clean(question.explanation),
      reference: clean(question.reference) || null,
      topic: clean(question.topic) || topic,
      marks: Number(question.marks ?? 1),
      negative_marks: Number(question.negative_marks ?? 0),
    },
  };

  const fail = (message) => { throw new Error(`Question ${rowNumber}: ${message}`); };
  if (!exam) fail("exam is required.");
  if (!Number.isInteger(year) || year < 1900 || year > 2100) fail("year must be between 1900 and 2100.");
  if (!subject) fail("subject is required.");
  if (!topic) fail("topic is required.");
  if (normalized.question.type !== "mcq") fail("only MCQ questions are accepted for community review.");
  if (!normalized.question.question) fail("question text is required.");
  if (options.length < 2) fail("at least two options are required.");
  if (options.some((option) => !option.id || !option.text)) fail("every option needs an id and text.");
  const ids = options.map((option) => option.id);
  if (new Set(ids).size !== ids.length) fail("option ids must be unique.");
  if (!ids.includes(normalized.question.answer)) fail("answer must match one option id.");
  if (!Number.isFinite(normalized.question.tolerance) || normalized.question.tolerance < 0) fail("tolerance must be a non-negative number.");
  if (!Number.isFinite(normalized.question.marks) || normalized.question.marks <= 0) fail("marks must be a positive number.");
  if (!Number.isFinite(normalized.question.negative_marks) || normalized.question.negative_marks < 0) fail("negative_marks must be a non-negative number.");
  return normalized;
}

/** Accept either a complete-contribution array or shared metadata + questions. */
export function normalizeContributionBank(input) {
  let rows;
  let shared = {};
  if (Array.isArray(input)) {
    rows = input;
  } else if (isRecord(input) && Array.isArray(input.questions)) {
    rows = input.questions;
    shared = {
      exam: input.exam,
      year: input.year,
      subject: input.subject,
      topic: input.topic,
      sub_topic: input.sub_topic,
    };
  } else {
    throw new Error("Use an array of complete questions, or an object with exam metadata and a questions array.");
  }
  if (!rows.length) throw new Error("The JSON file does not contain any questions.");
  if (rows.length > MAX_BULK_QUESTIONS) throw new Error(`A file can contain at most ${MAX_BULK_QUESTIONS.toLocaleString()} questions.`);
  return rows.map((row, index) => normalizeContribution(row, shared, index));
}
