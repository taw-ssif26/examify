"""Import a classified MCQ CSV into the public question bank.

The import is idempotent per ``source`` and CSV row number. Valid rows are
public immediately; malformed rows are kept as ``review`` records and are
never returned by the public practice endpoints.
"""

import argparse
import csv
from pathlib import Path

import main


DEFAULT_CSV = Path(__file__).resolve().parent / "data" / "allyear_questions_classified.csv"
DEFAULT_SOURCE = "csv:uploaded"
# Earlier local preview imports used a more specific identifier. Recognize it
# when reconciling an existing preview database without inventing provenance.
LEGACY_SOURCE = "csv:medical_admission"


def convert_row(row, row_number, exam, source):
    year_text = (row.get("Year") or "").strip()
    try:
        year = int(year_text)
        year_error = ""
    except (TypeError, ValueError):
        year = None
        year_error = "Year is not numeric"

    question_text = (row.get("question") or "").strip()
    options = [
        {"id": letter, "text": (row.get(f"option {index}") or "").strip()}
        for index, letter in enumerate(("A", "B", "C", "D"), start=1)
    ]
    raw_answer = (row.get("answer") or "").strip()
    answer = raw_answer.upper()
    raw_subject = (row.get("subject") or "").strip()
    raw_topic = (row.get("topic") or "").strip()
    sub_topic = (row.get("sub topic") or "").strip()
    subject = raw_subject or "General"
    topic = raw_topic or subject
    payload = {
        "type": "mcq",
        "question": question_text,
        "options": options,
        "answer": answer,
        "accepted": [],
        "tolerance": 0,
        "explanation": (row.get("exact point") or "").strip(),
        "reference": f"{exam} · {year}" if year else exam,
        "topic": topic,
        "marks": 1,
        "negative_marks": 0,
    }
    errors = [year_error] if year_error else []
    if not raw_subject:
        errors.append("Subject is required")
    if not raw_topic:
        errors.append("Topic is required")
    # The upload contains explicit extraction placeholders. They are not
    # approved public classifications, even when the MCQ itself is well formed.
    if subject.casefold() == "unclassified":
        errors.append("Subject is unclassified")
    elif subject.casefold() == "needs review":
        errors.append("Subject needs review")
    if topic.casefold() == "needs review":
        errors.append("Topic needs review")
    elif topic.casefold() == "unclassified":
        errors.append("Topic is unclassified")
    if sub_topic.casefold() == "insufficient subject-specific wording in extracted row":
        errors.append("Sub topic needs review")
    try:
        parsed = main.Question.model_validate(payload)
    except Exception as exc:  # Keep malformed source rows visible to moderators.
        parsed = None
        errors.append(str(exc)[:1200])

    return {
        "exam": exam,
        "year": year,
        "subject": subject,
        "topic": topic,
        "sub_topic": sub_topic or None,
        "question": question_text,
        "options": options,
        # Invalid values remain visible only to authorized reviewers.
        "answer": (parsed.answer if parsed else raw_answer)[:500],
        "explanation": (parsed.explanation if parsed else payload["explanation"])[:5000],
        "reference": (parsed.reference if parsed else payload["reference"])[:300],
        "question_kind": (row.get("type") or "mcq").strip()[:60],
        "status": "public" if parsed and not errors else "review",
        "source": source,
        "source_row": row_number,
        "contributor": None,
        "review_note": "" if parsed and not errors else "CSV validation: " + " | ".join(errors),
    }


def import_csv(path=DEFAULT_CSV, exam="Medical Admission", source=DEFAULT_SOURCE):
    main.Base.metadata.create_all(main.engine)
    counts = {"public": 0, "review": 0, "skipped": 0}
    aliases = [source]
    if source == DEFAULT_SOURCE:
        aliases.append(LEGACY_SOURCE)
    with open(path, encoding="utf-8-sig", newline="") as handle, main.Session(main.engine) as session:
        existing_rows = session.scalars(
            main.select(main.QuestionBankEntry).where(main.QuestionBankEntry.source.in_(aliases))
        ).all()
        existing = {}
        for entry in existing_rows:
            if entry.source_row is None:
                continue
            current = existing.get(entry.source_row)
            # Prefer the neutral source if a preview contains both identifiers.
            if current is None or (current.source != source and entry.source == source):
                existing[entry.source_row] = entry
        for row_number, row in enumerate(csv.DictReader(handle), start=2):
            values = convert_row(row, row_number, exam, source)
            entry = existing.get(row_number)
            if entry is None:
                session.add(main.QuestionBankEntry(**values))
                counts[values["status"]] += 1
                continue
            counts["skipped"] += 1
            # Reconcile rows owned by the importer, but never overwrite a
            # moderator's explicit decision or review note.
            csv_managed = entry.status in {"public", "review"} and (
                not entry.review_note or entry.review_note.startswith("CSV validation:")
            )
            if csv_managed:
                for key in (
                    "exam", "year", "subject", "topic", "sub_topic", "question",
                    "options", "answer", "explanation", "reference", "question_kind",
                    "status", "review_note",
                ):
                    setattr(entry, key, values[key])
            entry.source = source
        session.commit()
    return counts


def main_cli():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--path", type=Path, default=DEFAULT_CSV)
    parser.add_argument("--exam", default="Medical Admission")
    parser.add_argument("--source", default=DEFAULT_SOURCE)
    args = parser.parse_args()
    counts = import_csv(args.path, args.exam, args.source)
    print(f"Imported {counts['public']} public and {counts['review']} review rows; skipped {counts['skipped']} existing rows.")


if __name__ == "__main__":
    main_cli()
