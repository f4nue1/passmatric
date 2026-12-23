# Data format

All study content lives in `data/` as JSON files. To add or fix content, edit these
files only: the pages read them and never need to change.

## Rules that apply everywhere

- **IDs** use lowercase letters, numbers and dashes only (`mathematics`, `physics-friction`).
  Never change an ID once students use the site: progress is saved against IDs.
- **Years** are Ethiopian Calendar (E.C.) years, for example `2016`.
- **Images** go in `assets/images/` and are written as paths from the site root,
  for example `"assets/images/papers/physics/2016-q12.png"`.
- **Text** is plain text. For maths, write it as you would type it (`x² + 3x − 4 = 0`).
  A line break is written `\n`; a list item can start with `• `.
- Fields marked *optional* can be left out entirely.
- **Notes are written in our own words.** The textbooks are only used to check what
  to cover; never copy their text, tables or pictures.
- **After any change, run** `python3 tools/check-content.py`. It finds mistakes,
  confirms every textbook section is covered, and updates the content index the site uses.

## How content is organised

Each subject is split into **topics** (in the order to learn them), and each topic
into **subtopics**. A subtopic gathers the textbook sections from every grade that
teach the same idea, for example "Friction" draws on Grade 9 section 4.3 and Grade 11
section 4.2. Notes, flashcards and practice questions belong to a subtopic.

| File | What it holds |
| --- | --- |
| `data/streams.json` | The two streams and which subjects belong to each |
| `data/subjects.json` | Every subject's name and which grades it has |
| `data/subjects/<subject>/grade-<n>.json` | The units and sections of one grade's textbook |
| `data/subjects/<subject>/topics.json` | Topics in learning order, their subtopics, and which textbook sections each subtopic covers |
| `data/subjects/<subject>/subtopics/<subtopic>.json` | Notes, flashcards and practice questions of one subtopic |
| `data/subjects/<subject>/subtopics/index.json` | Made by the check script: which subtopics have content. Don't edit |
| `data/papers/<subject>/index.json` | The list of past and mock papers for one subject |
| `data/papers/<subject>/<paper>.json` | One paper with its questions |

How they connect:

```
streams.json ──▶ subject IDs ──▶ subjects.json
                                     │
             ┌───────────────────────┼─────────────────────────────┐
             ▼                       ▼                             ▼
  grade-N.json (book)  ◀──── topics.json ────▶ subtopics/<id>.json    papers/<id>/…
  units → sections      sources   topics → subtopics   notes, cards,     questions tagged
                                       ▲               questions         with a subtopic
                                       └──────────── subtopic ID ──────────────┘
```

The subject page has two views: **By topic** (topics.json) and **By book**
(grade-N.json, where each section links to the subtopic that covers it).

---

## `data/streams.json`

A subject belongs to a stream only because it is listed here. To move a subject,
move its ID.

```json
{
  "streams": [
    {
      "id": "natural",
      "name": "Natural Science",
      "description": "Short line shown on the stream card",
      "subjects": ["english", "mathematics", "physics"]
    }
  ]
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `id` | text | `natural` or `social` |
| `name` | text | Shown to students |
| `description` | text | *optional* |
| `subjects` | list of subject IDs | In the order they should appear |

## `data/subjects.json`

```json
{
  "subjects": [
    { "id": "physics", "name": "Physics", "short": "Ph", "color": "#0f7f8a", "grades": [9, 10, 11, 12] }
  ]
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `id` | text | Must match the folder names in `subjects/` and `papers/` |
| `name` | text | Shown to students |
| `short` | text | *optional*, 1–2 letters shown on the subject's coloured badge |
| `color` | text | *optional*, a dark hex colour for the badge (white text sits on it) |
| `grades` | list of numbers | Which `grade-<n>.json` files exist for this subject |

## `data/subjects/<subject>/grade-<n>.json`

The table of contents of one textbook: units and their numbered sections, exactly as
the book has them. This is the checklist that makes sure nothing is missed.

```json
{
  "subject": "physics",
  "grade": 9,
  "book": "Physics Student Textbook, Grade 9 (new curriculum)",
  "units": [
    {
      "number": 1,
      "title": "Physics and Human Society",
      "sections": [
        { "number": "1.1", "title": "Definition and Nature of Physics" },
        { "number": "1.2", "title": "Branches of Physics" }
      ]
    }
  ]
}
```

## `data/subjects/<subject>/topics.json`

The learning order. Topics are listed in the order to study them; inside a topic,
subtopics go from the lowest grade to the highest.

```json
{
  "subject": "physics",
  "topics": [
    {
      "id": "physics-vectors",
      "title": "Vectors",
      "summary": "One or two sentences shown on the topic.",
      "subtopics": [
        {
          "id": "physics-vector-addition",
          "title": "Adding and subtracting vectors graphically",
          "sources": [
            { "grade": 10, "unit": 1, "sections": ["1.3", "1.4"] },
            { "grade": 11, "unit": 2, "sections": ["2.2"] }
          ]
        }
      ]
    }
  ]
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `topics[].id` | text | `<subject>-<short-name>` |
| `topics[].summary` | text | *optional* |
| `subtopics[].id` | text | `<subject>-<short-name>`; also the name of its content file |
| `subtopics[].sources` | list | Textbook sections this subtopic covers. Every section of every book must appear in exactly one subtopic; the check script tests this |

## `data/subjects/<subject>/subtopics/<subtopic>.json`

Everything a student studies for one subtopic. A subtopic without this file shows
"Notes are coming soon".

```json
{
  "id": "physics-vector-addition",
  "summary": "One sentence on what this subtopic is about.",
  "keyPoints": ["Short fact to remember", "Another"],
  "notes": [
    { "heading": "A short heading", "body": "Explanation.\n• A list item", "image": "assets/images/notes/physics/vectors-1.png" }
  ],
  "formulas": [
    { "name": "Perpendicular vectors", "formula": "R = √(A² + B²)", "where": "A, B = the two vectors" }
  ],
  "examples": [
    { "question": "A worked problem.", "solution": "Step-by-step solution." }
  ],
  "flashcards": [
    { "id": "physics-vector-addition-fc1", "front": "Term or question", "back": "Answer" }
  ],
  "questions": [
    {
      "id": "physics-vector-addition-q1",
      "text": "The question.",
      "options": { "A": "…", "B": "…", "C": "…", "D": "…" },
      "answer": "B",
      "explanation": "Why B is correct."
    }
  ]
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `summary`, `keyPoints`, `formulas`, `examples` | | *optional* |
| `notes[].image` | path | *optional* |
| `flashcards[].id` | text | `<subtopic id>-fc<n>`; add new cards with the next number, never renumber |
| `questions[].id` | text | `<subtopic id>-q<n>`; same rule |
| `questions[].answer` | text | One of the option keys. Spread correct answers evenly over A–D |
| `questions[].context` | text | *optional*. A passage, table or data set the question refers to |
| `questions[].image` | path | *optional*. Questions taken from exams keep their figures in `assets/images/questions/<subject>/`. If the whole question is in the picture, `text` is "Answer the question shown in the picture." and the options are empty |
| `questions[].source` | text | *optional*. The exam or worksheet the question was taken from, shown after the student answers. Leave it out for questions written by PassMatric |
| `questions[].answerSource` | text | *optional*. `worked` means the source had no key for this question, or its key was wrong, so PassMatric worked out the answer. Only used with `source` |

Questions taken from exams and worksheets are added to the subtopic they test, after the
subtopic's own questions. When the same question appears in more than one source, only one
copy is kept, preferring the one whose answer comes from an official key.
| `flashcards[].image`, `questions[].image` | path | *optional* |

## `data/papers/<subject>/index.json`

The practice page reads this list, so a paper appears on the site only once it is
listed here. At the moment every list is empty: questions from exams are stored in the
subtopic files instead (see above), and students practise them by topic.

```json
{
  "subject": "physics",
  "papers": [
    {
      "id": "physics-2016",
      "file": "2016.json",
      "title": "Physics Entrance Exam 2016 E.C.",
      "type": "past",
      "year": 2016
    }
  ]
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `papers[].id` | text | Must match the `id` inside the paper file |
| `papers[].file` | text | File name in the same folder |
| `papers[].title` | text | Shown in the list |
| `papers[].type` | text | `past` (a national exam), `model` (a model exam), `school` (a school or bureau exam), `worksheet` (a school worksheet or question collection) or `mock` (written by PassMatric) |
| `papers[].year` | number | *optional*; the year in E.C. Leave it out when unknown and for mock papers |
| `papers[].count` | number | Number of questions in the paper, shown in the list |

The practice page groups papers as national exams (`past`), model exams (`model`),
school exams and worksheets (`school`, `worksheet`), and PassMatric practice exams (`mock`).

File names: the paper `id` without the subject prefix, for example
`model-2017-oeb.json` for `physics-model-2017-oeb`, and `mock-<n>.json` for mock papers.

## `data/papers/<subject>/<paper>.json`

```json
{
  "id": "physics-2016",
  "subject": "physics",
  "title": "Physics Entrance Exam 2016 E.C.",
  "type": "past",
  "year": 2016,
  "durationMinutes": 120,
  "source": "Who set the paper, and where the answers came from.",
  "instructions": "Optional text shown before the exam starts.",
  "questions": [
    {
      "id": "q1",
      "subtopic": "physics-vector-addition",
      "context": "Optional passage or data shared by several questions.",
      "text": "The question.",
      "image": "assets/images/papers/physics/2016-q1.png",
      "options": {
        "A": "First option",
        "B": "Second option",
        "C": "Third option",
        "D": "Fourth option"
      },
      "answer": "B",
      "explanation": "Why B is correct.",
      "answerSource": "worked"
    }
  ]
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `durationMinutes` | number | Length of the timer |
| `source` | text | Who set the paper and where its answer key came from |
| `instructions` | text | *optional*. Also lists questions that were left out or corrected, and why |
| `questions[].id` | text | `q1`, `q2`, … unique inside the paper. Papers taken from a source keep the source's numbers, so gaps are allowed |
| `questions[].context` | text | *optional*. A passage, table or data set that the question refers to. Repeat it in each question that uses it |
| `questions[].subtopic` | subtopic ID | *optional*, but needed for the question to also appear in topic practice and weak-subtopic tracking |
| `questions[].text` | text | |
| `questions[].image` | path | *optional*. Named `<paper id>-q<n>.png`. When several questions share one figure, they may point to the same file. If the whole question (text and options) is in the image, `text` repeats only the question number or a short stem, and the options are the bare letters |
| `questions[].options` | object | Keys `A` to `D` (add `E` if a paper uses it). At least two options |
| `questions[].answer` | text | One of the option keys |
| `questions[].explanation` | text | *optional*, shown after the student answers |
| `questions[].answerSource` | text | *optional*. `worked` means PassMatric worked out the answer: the source had no key for it, or its key was wrong. Leave it out when the answer comes from the paper's own key |

---

## Saved progress

This data is not a file in `data/`. Each student's progress is stored in the
Supabase `progress` table (one row per student, in the `data` column; see
[supabase-setup.md](supabase-setup.md)). A copy is also kept in the browser's
`localStorage` under `passmatric.progress.<user id>`, so pages load instantly and
studying works offline. When the two copies differ, they are combined item by item,
keeping the newest of each (see `js/progress-merge.js`).

```json
{
  "version": 1,
  "updatedAt": "2026-12-22T11:30:00Z",
  "stream": "natural",
  "subtopics": {
    "physics-vector-addition": { "status": "done", "updatedAt": "2026-12-22T10:00:00Z" }
  },
  "flashcards": {
    "physics-vector-addition-fc1": { "box": 2, "lastReviewed": "2026-12-22T10:05:00Z" }
  },
  "attempts": [
    {
      "paperId": "physics-2016",
      "subject": "physics",
      "title": "Physics Entrance Exam 2016 E.C.",
      "startedAt": "2026-12-22T11:00:00Z",
      "durationSeconds": 5400,
      "score": 41,
      "total": 60,
      "answers": { "q1": "B", "q2": "D" },
      "bySubtopic": { "physics-vector-addition": { "correct": 3, "total": 5 } }
    }
  ]
}
```

| Field | Notes |
| --- | --- |
| `version` | Raise it if the format changes, so old saves can be upgraded |
| `updatedAt` | When anything was last changed; decides which `stream` wins when combining copies |
| `stream` | The stream the student picked: `natural` or `social` |
| `subtopics[<id>].status` | `not-started`, `studying` or `done`. Setting a subtopic back to `not-started` is saved too, so other devices see the change |
| `flashcards[<id>].box` | 1 to 5. A card moves up a box when the student knows it and back to box 1 when they miss it; low boxes are shown more often |
| `attempts` | One entry per finished test. Topic and subtopic practice are saved too, with `paperId` set to `topic:<topic id>` or `subtopic:<subtopic id>` |
| `attempts[].bySubtopic` | Correct and total answers per subtopic. The Progress page uses it to find weak subtopics |
