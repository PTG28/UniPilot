# UniPilot

UniPilot is an extension for the **Uni Students** app. Uni Students shows which courses a student passed or failed each semester. UniPilot reads those grades and adds AI guidance, with Emile as its mascot:

- **Course recommender** (Overview, Course explorer, AI advisor): ranks next term's electives by a *fit score* computed from the student's grades in related courses, their chosen pathway and their interests. Every score is broken down and explained.
- **Exam readiness model** (Exam coach): a short check-in on the topics that appear most in past papers feeds a regression model trained on past students' results. It predicts **readiness**, a **likely grade if the exam were today** and the **chance to pass**, and shows which topic would raise the grade most.
- **Claude-written guidance**: Claude (Anthropic's model) turns those computed facts into a personal explanation of each recommended course and a day-by-day study plan. Without an API key, the app still works and shows rule-based text instead.
- **Semester planner**: add and remove courses, see the ECTS total against the 24–30 range, time clashes, missing prerequisites and courses still owed. The plan is saved in the browser.

This is the working version of the HW1 clickable mockup. The static mockup (open `index.html`, no server) is kept in the git history, up to commit `a787cfc`.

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

runs 21 tests: the recommender, the regression model, and the server (validation, rate limits, path traversal, AI routes with a fake AI).

## How the AI works

### 1. Recommender (`src/recommender.js`)

For each course:

| Part | Weight (grades on) | Weight (grades off) | How it is scored (0–1) |
| --- | --- | --- | --- |
| Pathway | 0.45 | 0.60 | How central the course is to the chosen path (`pathways` in `data/courses.json`) |
| Grades | 0.35 | 0 | Weighted average of the student's grades in the courses it builds on (`basedOn`), 5/10 → 0, 10/10 → 1 |
| Interests | 0.20 | 0.40 | Share of the chosen interests the course matches |

`fit = 100 × weighted sum`. The Overview's "next direction" is the pathway whose top three courses have the highest average fit.

### 2. Exam readiness model (`src/predictor.js`)

- **Readiness** = share of typical exam content answered correctly. Each question is weighted by how many of the last 10 papers asked about its topic.
- **Predicted grade**: an ordinary least-squares regression trained when the server starts on `data/exam-history.json` (160 past students):
  `grade = b0 + b1·readiness + b2·GPA + b3·average grade in related courses`.
  On the sample data it explains about 67% of the variance (R² ≈ 0.67).
- **Chance to pass** = P(grade ≥ 5), assuming the model's errors are normally distributed with the standard deviation left over after fitting (≈ 1 grade point).
- **What would move your grade most**: the model's prediction if each missed topic were answered correctly.

The exam page has a "How this prediction works" section showing the fitted formula.

### 3. Claude (`src/ai.js`)

- The server builds the facts itself (scores, grades, missed topics, days left); the browser only sends its choices or its answers, which are validated. Claude is told to use only those facts.
- Model: `claude-opus-5-5` (change with `ANTHROPIC_MODEL`), effort `low`, JSON output that must match a schema, server-side refusal fallback turned on.
- All AI text is HTML-escaped before it is shown.
- Answers are cached in memory, so the same question doesn't cost twice. Limits: `AI_REQUESTS_PER_10_MIN` per visitor (default 8) and `AI_DAILY_LIMIT` for the whole site (default 200).

## API

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/health` | Server and AI status |
| GET | `/api/profile` | Dashboard data computed from the transcript |
| GET | `/api/recommendations?pathway=security&interests=puzzles,systems&grades=1` | Ranked courses with fit breakdown |
| POST | `/api/ai/advisor` | `{pathway, interests, useGrades}` → Claude's explanations |
| GET | `/api/exams/networks` | Check-in questions (answers stay on the server) |
| POST | `/api/exams/networks/check` | `{answers: [..]}` → readiness, predicted grade, pass chance |
| POST | `/api/ai/study-plan/networks` | `{answers: [..]}` → Claude's study plan |

## Project structure

```
server.js            entry point (Hostinger "Entry file")
src/app.js           routes
src/recommender.js   course fit scores
src/predictor.js     regression model and check-in grading
src/ai.js            Claude calls, cache and daily limit
src/data.js          loads data/ and computes GPA, progress, owed courses
src/http.js          security headers, JSON body limit, static files, rate limiter
src/validate.js      strict input validation
public/              front end (index.html, app.js, styles.css, favicon, Emile images)
data/                sample data: student transcript, course catalog, exam bank, past results
scripts/             generator for the sample past-results file
test/                node:test tests
```

## Sample data

Everything in `data/` is sample content for the demo: the transcript stands in for the Uni Students sync, and `exam-history.json` is synthetic (seeded, reproducible: `npm run generate:history`). Edit the JSON files to change the student, courses, exam date or questions; the server picks up changes on restart.

## Deploy to Hostinger

1. The code is on GitHub at `github.com/PTG28/UniPilot`. Hostinger redeploys on every push to `main`, and Dependabot opens weekly update PRs from `.github/dependabot.yml`. Commit `package-lock.json`; never commit `.env`.
2. The site must run as a **Node.js Web App**: the pages are in `public/` and are served by `server.js`. A static website (repo files copied to `public_html`) can't be switched to Node.js in place. To reuse its domain:
   1. In the static website's dashboard, Advanced → GIT → **Disconnect from repository**, so pushes stop copying files into `public_html`.
   2. Download a backup of that website if you want to keep anything from it.
   3. If the domain is the plan's main domain, set another domain as main first.
   4. Remove that website (leave "Delete email service" unticked). This can't be undone; the domain and its DNS records stay in the account.
   5. Websites → Create site (or Add website) → **Web App** → choose the same domain (or "Continue with temporary domain" to try it first) → **Import your Git repository** → GitHub → `PTG28/UniPilot`, branch `main`.
3. Build settings: Framework preset **Other**, Node.js version **24** (Hostinger's default is 22; the app needs 24), package manager **npm**, root directory the repo root, entry file **`server.js`**, no build command or output directory. Auto-deploy on push is turned on automatically.
4. Environment variables:

   | Name | Value |
   | --- | --- |
   | `ANTHROPIC_API_KEY` | your Claude API key |
   | `ANTHROPIC_MODEL` | `claude-opus-5-5` |
   | `TRUST_PROXY` | `true` |
   | `SITE_ORIGINS` | your site's address, e.g. `https://unipilot.example.com` |
   | `AI_DAILY_LIMIT` | `200` (or lower to cap spending) |
   | `AI_REQUESTS_PER_10_MIN` | `8` |

   Hostinger pre-fills the names from `.env.example`: fill in the values above, and change `TRUST_PROXY` from `false` to `true`. Leave `PORT` and `HOST` unset; Hostinger provides the port.
5. After deploying, open the site, run the exam check-in once and press "Ask Emile" in the advisor to confirm the AI works. Watch the runtime logs for `[ai]` errors.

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
