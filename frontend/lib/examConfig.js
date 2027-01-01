export const DEFAULT_EXAM_CONFIG = {
  mode: "classic",
  timing: "none",
  batch_minutes: 30,
  question_seconds: 60,
  question_order: "serial",
  option_order: "original",
  count: 0,
  answer_mode: "editable",
  feedback: "final",
  negative_marking: true,
};

/** Normalize old collection/API shapes and new structured settings. */
export function makeExamConfig(source = {}, { durationMinutes = 0 } = {}) {
  const input = source || {};
  const legacyDuration = Number(durationMinutes) || 0;
  const batchMinutes = input.batch_minutes ?? (legacyDuration || DEFAULT_EXAM_CONFIG.batch_minutes);
  const legacyShuffle = typeof input.shuffle === "boolean" ? input.shuffle : undefined;
  return {
    mode: input.mode || DEFAULT_EXAM_CONFIG.mode,
    timing: input.timing || (legacyDuration ? "batch" : DEFAULT_EXAM_CONFIG.timing),
    batch_minutes: Number(batchMinutes) || 0,
    question_seconds: Number(input.question_seconds) || DEFAULT_EXAM_CONFIG.question_seconds,
    question_order: input.question_order || (legacyShuffle ? "random" : DEFAULT_EXAM_CONFIG.question_order),
    option_order: input.option_order || (legacyShuffle ? "random" : DEFAULT_EXAM_CONFIG.option_order),
    count: Number(input.count) || 0,
    answer_mode: input.answer_mode || DEFAULT_EXAM_CONFIG.answer_mode,
    feedback: input.feedback || DEFAULT_EXAM_CONFIG.feedback,
    negative_marking: input.negative_marking !== false,
  };
}

export function examConfigFromCollection(collection = {}) {
  return makeExamConfig(collection.exam_config || {}, {
    durationMinutes: collection.duration_minutes || 0,
  });
}

export function examConfigPayload(config) {
  const value = makeExamConfig(config);
  return {
    ...value,
    batch_minutes: Number(value.batch_minutes) || 0,
    question_seconds: Number(value.question_seconds) || DEFAULT_EXAM_CONFIG.question_seconds,
    count: Number(value.count) || 0,
  };
}
