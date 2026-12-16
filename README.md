# UniPilot

UniPilot is an extension for the **Uni Students** app. Uni Students shows which courses a student passed or failed each semester. UniPilot reads those grades and adds AI guidance, with Emile as its mascot:

- **The real AUEB Computer Science programme** (Studies Guide 2026–27): all 68 courses with their codes, semesters, ECTS, type (compulsory, restricted elective, elective), the 8 modules and the prerequisites. UniPilot follows the degree rules:
  - all **22 compulsory** courses;
  - at least **4 restricted electives** (orange in the guide);
  - at least **64 ECTS** from restricted electives and electives, and **240 ECTS** in total (courses from other departments count up to 24);
  - a **C2 certificate or English IV**;
  - a course with prerequisites needs **one** of them passed in an earlier semester.
- **Course recommender** (Overview, Course explorer, AI advisor):
  - Ranks the courses taught **next term** (spring courses for Spring 2027) by a *fit score*, computed from the student's grades in related courses, their chosen pathway and their interests.
  - Every score is broken down and explained.
  - Courses whose prerequisites the student hasn't passed are listed last, with the reason; courses that open if the student passes a course they are taking now come just before them.
- **Exam readiness model** (Exam coach):
  - Covers every course the student has an exam in, including resits.
  - A 12-question check-in (easy, medium and hard) on the topics that appear most in past papers feeds a regression model trained on past students' results.
  - It predicts **readiness**, a **likely grade if the exam were today** and the **chance to pass**.
  - It shows what to revise for each weak topic, and keeps a history of past check-ins.
- **Claude-written guidance**: Claude (Anthropic's model) turns those computed facts into a personal explanation of each recommended course and a day-by-day study plan. Without an API key, the app still works and shows rule-based text instead.
- **Semester planner**:
  - A **plan for next term that follows the degree rules**: compulsory courses the student owes, then compulsory courses not taken yet, then restricted electives until there are 4, then the best-fitting electives. Each course says why it is there. "Use this plan" copies it.
  - Add and remove courses; warnings for the yearly ECTS limit, more than 6 courses, missing prerequisites and compulsory courses left out.
  - A **degree requirements** card: each rule now, after this term, and after the plan.
  - A Monday–Friday timetable, plus a suggestion of **which lecture to attend when two clash**, based on past students' feedback.
  - A **what-if GPA** calculator (AUEB's GPA is the plain average of course grades).
- **Emile's tips**: Emile pops up in the bottom corner with one next step at a time: take a 10-minute break after 45 minutes of active use (or 3 check-ins in an hour), take a check-in for an upcoming exam (again a week later when the exam is within 30 days), add an owed compulsory course back to the plan, or look at next term's plan. To stay helpful rather than annoying: nothing in the first 20 seconds, at most one tip every 4 minutes, each tip once a day per student, never during a check-in or over an open course, and "Not today" silences Emile until tomorrow. Time only counts while the tab is visible and the student clicked, typed or scrolled in the last 2 minutes. These are fixed rules in the browser (`public/emile.js`), not AI calls.
- **English and Greek**: an **EN | ΕΛ** switch in the top bar translates the whole app instantly, including course names and descriptions, exam questions, dates (Greek month names) and numbers (decimal comma). The first visit opens in Greek when the browser lists Greek among its languages; after that the choice is remembered. Claude writes its explanations and study plans in the chosen language.
- **Three accounts** (open the menu from the profile or the avatar): **Petros** and **Markellos**, two team members whose real transcripts were copied from Uni Students with their agreement, and **Eleni**, a sample student. In the real product, students would sign in through Uni Students.

Each student's choices, plan and check-in history, and the chosen language, are saved in the browser.

**Versions:**
- **V2 (HW2)** is this version, live at **https://unipilot.eu**. The reviewers' feedback, and what we changed and why, are in **[REPORT.md](REPORT.md)**.
- **V1 (HW1)** was a static clickable mockup (open `index.html`, no server). It is still online at https://cool-lightslategray-cobra-06.hostingersite.com (a separate static Hostinger site), and its code is in the git history up to commit `a787cfc`.

## Why this idea: go-to-market strategy

We chose to build UniPilot as an **extension of Uni Students** rather than as a standalone app. The main reason is distribution.

- **No cold start.** A new app normally spends a lot of time and money on marketing before it has enough users. UniPilot would launch inside an app that hundreds of students already use, so it has an audience from day one.
- **Partnership instead of an ad budget.** Instead of paying for promotion, we would offer Uni Students a **share of UniPilot's profits**. They get a new revenue stream and a more useful app, and we get their existing user base.
- **The data is already there.** Uni Students already holds each student's passed and failed courses and grades. These are exactly the inputs our recommender and predictive models need, so students don't have to enter anything by hand.
- **Better models, faster.** More users from the start means more grades, quiz results and feedback from students who passed. That improves our course recommendations and pass predictions much sooner than a standalone app could.

## Run it locally

Needs Node.js 24 (`node -v`).

```bash
npm ci
```

```bash
cp .env.example .env
```

Optional: put your Claude API key in `.env` as `ANTHROPIC_API_KEY=...` (create one at https://platform.claude.com). Never paste the key into code or chat.

```bash
npm run dev
```

Open **http://unipilot.localhost:4317**. The dev server restarts when you change a file. Stop it with Ctrl+C.

```bash
npm test
```

runs 41 tests: the degree rules and the suggested plan, the recommender, the regression model, the clash rule, and the server (validation, rate limits, path traversal, per-student data, the Greek fields, AI routes with a fake AI in both languages).

## How the AI works

### 1. Recommender (`src/recommender.js`)

For each course:

| Part | Weight (grades on) | Weight (grades off) | How it is scored (0–1) |
| --- | --- | --- | --- |
| Pathway | 0.45 | 0.60 | How central the course is to the chosen path: the best of its modules (`pathwayModules` in `data/courses.json`; e.g. Cybersecurity → module 8 = 1, Systems and Networks = 0.6) |
| Grades | 0.35 | 0 | Weighted average of the student's grades in the courses it builds on (`basedOn`), 5/10 → 0, 10/10 → 1 |
| Interests | 0.20 | 0.40 | Share of the chosen interests the course matches |

`fit = 100 × weighted sum`.

Courses that build on a prerequisite (`requires`) use it with double weight in the grades part.

The Overview's "next direction" is the pathway whose top three non-compulsory courses have the highest average fit. Only courses taught in the planning term are ranked; courses the student has passed or is taking now are never suggested, while a compulsory course they owe is suggested again (marked "You owe it"). Courses are grouped: prerequisites met first, then "opens if you pass a course you are taking now", then blocked.

### 2. Degree rules and the suggested plan (`src/degree.js`)

The rules come from the guide and live in `programme.rules` in `data/courses.json`:

| Rule | Value |
| --- | --- |
| Compulsory courses | all 22 |
| Restricted electives | at least 4 of 10 |
| ECTS from restricted electives + electives | at least 64 |
| Total ECTS | at least 240 (other departments' courses count up to 24) |
| Language | C2 certificate or English IV |
| Most ECTS a term | 38 / 46 / 54 / 60 in years 1 / 2 / 3 / 4+ |
| Courses a term | at most 6 advised |
| Module | 5 of its courses (optional; a course counts for one module) |

`degreeProgress` works out each rule now and after the current term. `suggestPlan` picks next term's courses in this order: owed compulsory, other compulsory, restricted electives while fewer than 4, then the best fits. It only takes courses whose prerequisites are met, skips timetable clashes and courses without lectures (thesis, project), and stays within 6 courses and the yearly ECTS limit. The target is 30 ECTS, or everything left to graduate when that fits in one term.

### 3. Exam readiness model (`src/predictor.js`)

- **Readiness** = share of typical exam content answered correctly. Each question is weighted by how many of the last 10 papers asked about its topic. There are 12 questions per course: 2 per topic, marked easy, medium or hard.
- **Predicted grade**: one ordinary least-squares regression per course, trained when the server starts on `data/exam-history.json`:
  `grade = b0 + b1·readiness + b2·GPA + b3·average grade in related courses`.
  - Communication Networks: 160 past students, R² ≈ 0.67.
  - Theory of Computation: 140 past students, R² ≈ 0.62.
- **Chance to pass** = P(grade ≥ 5), assuming the model's errors are normally distributed with the standard deviation left over after fitting (≈ 1 grade point).
- **What would move your grade most**: the model's prediction if each weak topic were fully mastered. Each weak topic also names the textbook section to read (`read` in `data/exams.json`).

The exam page has a "How this prediction works" section showing the fitted formula.

### 4. Which lecture to attend (`src/planner.js`)

When two planned courses meet at the same time, each gets an "attend in person" score:
- start from the share of past students who say its lectures are essential;
- subtract 20 points if its lectures are recorded.

The planner suggests attending the course with the higher score; a tie goes to the course with the higher fit. It also says how to catch up on the other course (recordings, notes rating). The feedback figures are in `attendance` in `data/courses.json`.

### 5. Claude (`src/ai.js`)

- The server builds the facts itself (scores, grades, missed topics, days left); the browser only sends its choices or its answers, which are validated. Claude is told to use only those facts.
- Model: `claude-opus-5-5` (change with `ANTHROPIC_MODEL`), effort `low`, JSON output that must match a schema, server-side refusal fallback turned on.
- **Language:** the browser sends `lang` (`en` or `el`, anything else is a 400). For Greek, the server gives Claude the Greek course names, pathways and topics, and tells it to write natural Modern Greek, addressing the student informally and keeping technical terms and book titles as they are. The language is part of the cache key.
- All AI text is HTML-escaped before it is shown.
- Answers are cached in memory, so the same question doesn't cost twice. Limits: `AI_REQUESTS_PER_10_MIN` per visitor (default 8) and `AI_DAILY_LIMIT` for the whole site (default 200).

## API

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/health` | Server and AI status |
| GET | `/api/students` | The accounts to choose from |
| GET | `/api/profile?student=petros` | Dashboard data and degree progress computed from the transcript, the student's exams, and the degree rules |
| GET | `/api/recommendations?student=petros&pathway=security&interests=puzzles,systems&grades=1` | Next term's courses ranked, with type, modules, fit breakdown, prerequisites and lecture feedback, plus the suggested `plan` |
| POST | `/api/ai/advisor` | `{student, pathway, interests, useGrades, lang}` → Claude's explanations |
| GET | `/api/exams/communication-networks` | Check-in questions (answers stay on the server); also `/api/exams/theory-of-computation` |
| POST | `/api/exams/communication-networks/check` | `{student, answers: [..]}` → readiness, predicted grade, pass chance, per-topic results |
| POST | `/api/ai/study-plan/communication-networks` | `{student, answers: [..], lang}` → Claude's study plan |

`student` is optional everywhere; without it the first student is used. An unknown student id is rejected with 400. `lang` is optional (`en` by default).

Every response carries both languages: next to each English text field there is a Greek one ending in `El` (`name` / `nameEl`, `description` / `descriptionEl`, `prompt` / `promptEl` and so on), so the page can switch language without asking the server again.

## Project structure

```
server.js            entry point (Hostinger "Entry file")
src/app.js           routes
src/recommender.js   course fit scores and prerequisite ordering
src/degree.js        AUEB degree rules, prerequisites, progress and the suggested plan
src/predictor.js     regression model and check-in grading
src/planner.js       which lecture to attend when two courses clash
src/ai.js            Claude calls, cache and daily limit
src/data.js          loads data/ and computes GPA, degree progress, owed courses
src/http.js          security headers, JSON body limit, static files, rate limiter
src/validate.js      strict input validation
public/              front end (index.html, app.js, emile.js for Emile's pop-up tips, i18n.js with every interface text in English and Greek, styles.css, favicon, Emile images)
data/                sample data: course catalog, exam bank, past results
data/students/       one transcript per student
scripts/             generator for the sample past-results file
test/                node:test tests
```

## Sample data

`data/courses.json` is the **real** AUEB Computer Science programme from the Undergraduate Studies Guide 2026–27 (pages 24–27, 31 and 33): course codes, Greek and English names, semesters, ECTS, type, modules, prerequisites and the degree rules.

The rest is sample content for the demo:

- `data/students/` stands in for the Uni Students sync. `petros.json` and `markellos.json` are the real records of two team members, copied from Uni Students with their agreement (first name and initial only, no student ID). `eleni.json` is made up;
- in `courses.json`, the descriptions, skills, interests, the weekly time of each spring course and the lecture feedback (`attendance`) are made up;
- `exam-history.json` is synthetic (seeded, reproducible: `npm run generate:history`).

Greek text sits next to the English in the same files: the `el` block and `descriptionEl` in `courses.json`, the `…El` fields in `exams.json`, and `nameEl`, `firstNameEl`, `vocativeEl` (the Greek greeting form, e.g. "Πέτρο") and `aboutEl` in each student file. A course from another department carries its own `nameEl`. A student file may also list `notRetaking`: electives the student failed and won't take again, which are never suggested.

Edit the JSON files to change the students, courses, exam dates or questions. A new file in `data/students/` adds a student. The server picks up changes on restart.

## Deploy to Hostinger

The code is on GitHub at `github.com/PTG28/UniPilot`. Dependabot opens weekly update PRs from `.github/dependabot.yml`. Commit `package-lock.json`; never commit `.env`.

V2 runs as its own **Node.js Web App** on Hostinger. It is separate from the static website that still serves V1: the pages are in `public/` and are served by `server.js`, which a static website can't run.

1. **Create the Web App.** In Hostinger: Websites → Add website → **Web App** → **Import your Git repository** → GitHub → `PTG28/UniPilot`, branch `main`. Hostinger then redeploys on every push to `main`.
2. **Build settings:**
   - Framework preset: **Other**
   - Node.js version: **24** (Hostinger's default is 22; the app needs 24)
   - Package manager: **npm**
   - Root directory: the repo root
   - Entry file: **`server.js`**
   - No build command or output directory
3. **Environment variables:**

   | Name | Value |
   | --- | --- |
   | `ANTHROPIC_API_KEY` | your Claude API key |
   | `ANTHROPIC_MODEL` | `claude-opus-5-5` |
   | `TRUST_PROXY` | `true` |
   | `SITE_ORIGINS` | `https://unipilot.eu,https://www.unipilot.eu` (add the temporary Hostinger address too, while you still use it) |
   | `AI_DAILY_LIMIT` | `200` (or lower to cap spending) |
   | `AI_REQUESTS_PER_10_MIN` | `8` |

   Hostinger pre-fills the names from `.env.example`. Fill in the values above, and change `TRUST_PROXY` from `false` to `true`. Leave `PORT` and `HOST` unset; Hostinger provides the port.

   `SITE_ORIGINS` must list every address the site is opened at. A visit from an address that isn't listed gets "Requests from other sites are not allowed." on the check-in and the AI buttons. Restart or redeploy the app after changing a variable.
4. **Connect the domain.** `unipilot.eu` is registered at Namecheap.
   1. In Hostinger: the Web App's dashboard → **Connect domain** → `unipilot.eu`. Hostinger shows the nameservers (or the IP address) to use.
   2. In Namecheap: Domain List → `unipilot.eu` → Manage → Nameservers → **Custom DNS**, and enter Hostinger's nameservers.
      - Alternative: keep Namecheap's DNS and, under Advanced DNS, replace the parking records with an `A` record for `@` pointing to the IP Hostinger shows, plus a `CNAME` for `www` pointing to `unipilot.eu`.
   3. Changes can take up to 24 hours to spread. Hostinger adds the HTTPS certificate once the domain points to it.
5. **Check it works.** Open https://unipilot.eu, run the exam check-in once and press "Ask Emile" in the advisor to confirm the AI works. Watch the runtime logs for `[ai]` errors.

Before uploading, you can record file fingerprints so injected files can be spotted later (keep the file outside the project):

```bash
find . -type f -not -path './node_modules/*' -not -path './.git/*' -not -name '.env' -print0 | sort -z | xargs -0 shasum -a 256 > ../unipilot-manifest.sha256
```

## Security notes

- One runtime dependency (`@anthropic-ai/sdk`); the server uses only built-in Node modules. `npm audit --omit=dev`: 0 vulnerabilities.
- Strict validation on every route (unknown fields, wrong types and unknown values → 400), 4 KB body limit, `Content-Type` and `Content-Length` required.
- Rate limits: 120 API requests/minute and 8 AI requests/10 minutes per visitor, plus a daily AI cap for the whole site.
- Only files inside `public/` can be served (they are loaded into memory at start-up; there are no path lookups).
- Security headers: Content-Security-Policy (no inline scripts or styles), nosniff, frame denial, HSTS, strict referrer policy.
- The API key is read from the environment only and never sent to the browser.
- App-level limits don't stop a real DDoS; that needs the host's or a CDN's protection.

## Machine setup

Nothing was installed or changed outside this folder. The dev server uses port **4317** at `http://unipilot.localhost:4317` (recorded in `.claude/launch.json`). `../.claude/launch.json` in the assignment folder points to the same dev server, so the preview also starts from there.
