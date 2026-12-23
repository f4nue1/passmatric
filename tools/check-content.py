#!/usr/bin/env python3
"""
Checks the study content in data/ for mistakes. Run it after adding or changing content:

    python3 tools/check-content.py

It checks that:
  * every JSON file can be read;
  * every textbook section (data/subjects/<subject>/grade-N.json) is covered by
    exactly one subtopic in topics.json, so nothing in the books is missed;
  * subtopic content files (notes, flashcards, questions) are well formed: unique ids,
    every question's answer is one of its options, and so on;
  * past-paper questions only point to subtopics that exist.

It prints a summary per subject and exits with an error if anything is wrong.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
errors = []
warnings = []


def load(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        errors.append(f"{path.relative_to(ROOT)}: not valid JSON ({exc})")
        return None


def check_question(where, q, seen_ids):
    qid = q.get("id")
    if not qid:
        errors.append(f"{where}: a question has no id")
    elif qid in seen_ids:
        errors.append(f"{where}: question id {qid} is used twice")
    seen_ids.add(qid)
    options = q.get("options") or {}
    if len(options) < 2:
        errors.append(f"{where}: question {qid} needs at least 2 options")
    if q.get("answer") not in options:
        errors.append(f"{where}: question {qid} answer {q.get('answer')!r} is not one of its options")
    if not str(q.get("text", "")).strip():
        errors.append(f"{where}: question {qid} has no text")


def check_subject(subject_dir, subject_meta):
    sid = subject_meta["id"]
    topics_path = subject_dir / "topics.json"
    if not topics_path.exists():
        warnings.append(f"{sid}: no topics.json yet")
        return
    topics = load(topics_path)
    if topics is None:
        return

    # Book sections
    sections = {}  # (grade, "3.2") -> title
    for grade in subject_meta.get("grades", []):
        book = load(subject_dir / f"grade-{grade}.json") if (subject_dir / f"grade-{grade}.json").exists() else None
        if book is None:
            warnings.append(f"{sid}: grade-{grade}.json is missing")
            continue
        for unit in book.get("units", []):
            for sec in unit.get("sections", []):
                sections[(grade, sec["number"])] = sec["title"]

    # Topics and subtopics
    covered = {}
    subtopic_ids = []
    for topic in topics.get("topics", []):
        for st in topic.get("subtopics", []):
            stid = st["id"]
            if not stid.startswith(f"{sid}-"):
                errors.append(f"{sid}: subtopic id {stid} must start with '{sid}-'")
            if stid in subtopic_ids:
                errors.append(f"{sid}: subtopic id {stid} is used twice")
            subtopic_ids.append(stid)
            for src in st.get("sources", []):
                for number in src.get("sections", []):
                    key = (src["grade"], number)
                    if key not in sections:
                        errors.append(f"{sid}: {stid} points to Grade {key[0]} section {number}, which isn't in the book file")
                    elif key in covered:
                        errors.append(f"{sid}: Grade {key[0]} section {number} is in both {covered[key]} and {stid}")
                    else:
                        covered[key] = stid

    for key in sorted(set(sections) - set(covered)):
        errors.append(f"{sid}: Grade {key[0]} section {key[1]} \"{sections[key]}\" is not in any subtopic")

    # Subtopic content files
    with_content = 0
    card_ids, question_ids = set(), set()
    index = {}
    content_dir = subject_dir / "subtopics"
    for stid in subtopic_ids:
        path = content_dir / f"{stid}.json"
        if not path.exists():
            continue
        data = load(path)
        if data is None:
            continue
        where = str(path.relative_to(ROOT))
        if data.get("id") != stid:
            errors.append(f"{where}: id should be {stid}")
        if not data.get("notes"):
            warnings.append(f"{where}: has no notes")
        for card in data.get("flashcards", []):
            cid = card.get("id")
            if not cid or cid in card_ids:
                errors.append(f"{where}: flashcard id {cid!r} is missing or used twice")
            card_ids.add(cid)
            if not card.get("front") or not card.get("back"):
                errors.append(f"{where}: flashcard {cid} needs a front and a back")
        for q in data.get("questions", []):
            check_question(where, q, question_ids)
        with_content += 1
        index[stid] = {"flashcards": len(data.get("flashcards", [])), "questions": len(data.get("questions", []))}
    if content_dir.exists():
        for path in content_dir.glob("*.json"):
            if path.name == "index.json":
                continue
            if path.stem not in subtopic_ids:
                errors.append(f"{path.relative_to(ROOT)}: no subtopic with this id in topics.json")

    # The website reads this index so it only downloads subtopic files that exist.
    if index:
        index_path = content_dir / "index.json"
        text = json.dumps({"note": "Made by tools/check-content.py. Don't edit by hand: run the script after changing content.",
                           "subtopics": index}, indent=2, ensure_ascii=False) + "\n"
        if not index_path.exists() or index_path.read_text(encoding="utf-8") != text:
            index_path.write_text(text, encoding="utf-8")
            print(f"  (updated {index_path.relative_to(ROOT)})")

    print(f"  {sid}: {len(topics.get('topics', []))} topics, {len(subtopic_ids)} subtopics, "
          f"{len(covered)}/{len(sections)} book sections covered, "
          f"{with_content}/{len(subtopic_ids)} subtopics have content, "
          f"{len(card_ids)} flashcards, {len(question_ids)} questions")
    return set(subtopic_ids)


def main():
    for path in DATA.rglob("*.json"):
        load(path)

    subjects = load(DATA / "subjects.json") or {"subjects": []}
    all_subtopics = {}
    print("Subjects:")
    for meta in subjects["subjects"]:
        ids = check_subject(DATA / "subjects" / meta["id"], meta)
        all_subtopics[meta["id"]] = ids or set()

    for index in (DATA / "papers").glob("*/index.json"):
        subject = index.parent.name
        data = load(index) or {}
        for entry in data.get("papers", []):
            paper_path = index.parent / entry.get("file", "")
            paper = load(paper_path) if paper_path.exists() else None
            if paper is None:
                errors.append(f"{index.relative_to(ROOT)}: paper file {entry.get('file')} is missing")
                continue
            seen = set()
            for q in paper.get("questions", []):
                check_question(str(paper_path.relative_to(ROOT)), q, seen)
                if q.get("subtopic") and q["subtopic"] not in all_subtopics.get(subject, set()):
                    errors.append(f"{paper_path.relative_to(ROOT)}: question {q.get('id')} points to unknown subtopic {q['subtopic']}")

    for w in warnings:
        print(f"note: {w}")
    if errors:
        print(f"\n{len(errors)} problem(s):")
        for e in errors:
            print(f"  ✗ {e}")
        sys.exit(1)
    print("\nAll good.")


if __name__ == "__main__":
    main()
