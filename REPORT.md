# UniPilot: user feedback report and V2 (HW2)

- **V2, live:** [unipilot.eu](https://unipilot.eu)
- **V1, the HW1 mockup the reviewers used:** [cool-lightslategray-cobra-06.hostingersite.com](https://cool-lightslategray-cobra-06.hostingersite.com)
- **Code (V1 and V2):** [github.com/PTG28/UniPilot](https://github.com/PTG28/UniPilot)

This report covers what happened after HW1: other teams used our UniPilot mockup (V1), we collected their feedback, chose what to change, and built version 2 (V2). It has six parts:

1. [How we collected feedback](#1-how-we-collected-feedback)
2. [Feedback from each team](#2-feedback-from-each-team)
3. [What we decided and why](#3-what-we-decided-and-why)
4. [What changed in V2](#4-what-changed-in-v2)
5. [The real AUEB degree rules](#5-the-real-aueb-degree-rules)
6. [Real records, the Greek language and Emile's tips](#6-real-records-the-greek-language-and-emiles-tips)

The original Greek answers are in the [appendix](#appendix-original-answers-in-greek).

## 1. How we collected feedback

**What the reviewers used.** All teams reviewed **V1**, the clickable mockup we submitted for HW1. It is still online at [cool-lightslategray-cobra-06.hostingersite.com](https://cool-lightslategray-cobra-06.hostingersite.com), and its code is commit [`a787cfc`](https://github.com/PTG28/UniPilot/tree/a787cfc). V1 was a static page with fixed demo content:

- one demo student;
- six courses, with fit scores typed in by hand;
- the same "why it fits" tags for every course on a pathway;
- a 3-question Computer Networks check-in, scored with a made-up formula;
- a semester planner that only added up ECTS.

**Who took part.** Five reviewer teams were assigned to us. Four took part; the fifth did not send a review, so this report covers four teams. Each team is named by its representative from the course spreadsheet:

| Team | Representative |
| --- | --- |
| A | Georgios Plytas |
| B | Spyridon Somakos |
| C | Konstantinos-Angelos Kappos |
| D | Nikolaos Deligiannis |

**How it worked.** We sent each team the link to our GitHub repository. Each team used the app first and then answered our questions, one team at a time. We asked the four questions suggested in the assignment, plus one of our own, because UniPilot has two main features and we wanted to know which one mattered more:

1. Who do you think this app is for?
2. What did you try to do first?
3. Where did you hesitate, get stuck or give up?
4. What should be added (or removed)?
5. Which feature was more useful: the course suggestions or the Exam coach?

The answers were given in Greek. Section 2 translates them into English as closely as we could, without shortening the feedback.

## 2. Feedback from each team

### Team A: Georgios Plytas

**1. Who is the app for?**
Computer science students who already use Uni Students. It is for those who don't know which courses to choose or which direction suits them (Cybersecurity, Software, Data & AI), and also for those who want to see how ready they are for an exam period.

**2. What did you try first?**
From the Overview I pressed "Check readiness" for Networks, because the next exam was the first thing that caught my eye. I did the check-in with the 3 questions. Then I went to the AI advisor to see the course suggestions.

**3. Where did you hesitate or get confused?**
- In the AI advisor, the "why it fits you" reasons (Strong Networks results, Interested in privacy, Systems thinking) are exactly the same for different courses, so I can't tell what makes each one a better choice.
- The app says "Strong Networks results" and suggests Computer Networks at 91%, while on the home page Networks is shown as the next exam. It confused me: have I passed the course or not?
- The Exam coach gives a predicted grade (7.2) and a chance to pass (73%) from only 3 questions, which seemed too much for me to trust.

**4. What would you add or remove?**
- An Exam coach for other courses too, not only Networks, and more questions so the prediction is more reliable.
- In "Where to focus", a link to material or exercises for the topic I need to revise.
- More specific explanations for each course in the AI advisor, not the same tags everywhere.
- A weekly timetable view in the Semester planner, with a check for courses that are at the same time.
- More courses in the Course explorer (it has 6 now), with names that match a real curriculum.

**5. Most useful feature?**
The Exam coach. It is more specific and gives me something I can do right away: it shows how often each topic comes up in past exams, where to focus, and tips from students who passed, which I liked a lot. The course suggestions are useful, but because the explanations look alike, they didn't convince me as much as the Exam coach.

### Team B: Spyridon Somakos

**1. Who is the app for?**
University students who want to keep track of their courses and their GPA, and generally stay in close touch with their department.

**2. What did you try first?**
We tried to look at the app in detail: its features and how it works.

**3. Where did you hesitate or get confused?**
We know it is a mockup, but we couldn't press the buttons to change the profile and sign in with our own.

**4. What would you add or remove?**
To be able to change the username and password, so the profile is our own account and not someone else's. Also to see the courses of our own department.

**5. Most useful feature?**
Both were very interesting, but we think the Exam coach was quite useful, because it gives us a reason to revise what we found difficult.

### Team C: Konstantinos-Angelos Kappos

The team opened with: "Really excellent work! The dark-mode design is very clean and modern, navigation is very easy, and the connection to Uni Students makes it immediately very realistic for Greek students."

**1. Who is the app for?**
Clearly undergraduate students (especially from the 2nd year onward) who want to organise their studies better, choose electives and pathway courses based on their grades and interests, check their semester's ECTS and prepare for the exam period in a more targeted way.

**2. What did you try first?**
First I looked at the Overview (degree progress, GPA and next exam). Then I went through the menu tabs on the left in order (Course explorer → AI advisor → Semester planner → Exam coach) to see how the course suggestions connect to the semester plan.

**3. Where did you hesitate or get confused?**
- **Sorting in the Course explorer:** the top right says "Sorted by your fit ↓", but the list shows Database Systems (78%) first, then Cybersecurity Fundamentals (96%), then Computer Networks (91%). It confused me until I realised they are not actually sorted from highest to lowest.
- **The Cybersecurity Fundamentals icon:** on every screen where it appears (Overview, Course explorer, AI advisor), its icon box shows a very small symbol, like a broken character, instead of initials such as CF (the way DB, CN and OS have them).
- **A small inconsistency in the demo data:** the AI advisor says the student already did well in Computer Networks and Operating Systems, yet Computer Networks is enrolled this semester with an exam in 12 days, and Operating Systems is suggested as a new course.
- **Choosing a course in the Exam coach:** it only shows Computer Networks (the next exam). There is no dropdown or list to choose another course of the semester (e.g. Database Systems) for a readiness check.

**4. What would you add?**
- **A weekly timetable view in the Semester planner:** every course already has a day and time (e.g. Mon 10:00–12:00), so a visual calendar (Monday–Friday) with an automatic warning about overlapping hours would make the planner much more practical.
- **Prerequisites and course chains, and a GPA simulator:** the Course explorer should show whether a course has prerequisites, plus a small "What-if GPA calculator" so the student can see how their GPA would change.
- **A course picker in the Exam coach, linked to the syllabus and past papers:** switching between all of the semester's courses, and a short list of the main chapters to revise after the 3-minute check-in.

**5. Most useful feature?**
Not answered directly. The team closed with: "Overall one of the most complete and well-designed mockups I have seen. Very nice detail, and the mascot (Emile) gives the app a friendly tone!"

### Team D: Nikolaos Deligiannis

The team opened with: "My overall impression was very positive."

**1. Who is the app for?**
Mainly university students who want to organise their studies better and make more informed decisions about their academic path. It could be especially useful for students who haven't yet decided which field to specialise in, or who find it hard to choose courses based on their interests and performance. It is also for students who want to prepare for exams more effectively.

**2. What did you try first?**
First I browsed the Overview to understand how the student's academic data is presented. Then I tried the Course Explorer, to see the available courses and the suggestions based on interests and performance. After that I explored the Semester Planner and the Exam Coach, to see how someone can organise their semester and judge how prepared they are for an exam.

**3. Where did you hesitate or get confused?**
No real difficulty: moving between the sections is clear and the features follow a logical order. I would like more explanation in two places:
- **How the Fit Score is calculated.** Show in a little more detail how much each factor contributes (previous grades, interests, academic performance), so the user understands why a particular course is suggested.
- **How the Exam Coach reaches its readiness estimate.** A more detailed explanation would help.

**4. What would you add or remove?**
The app already covers several basic needs, but I would suggest:
- **Timetable check:** when adding courses in the Semester Planner, automatically detect overlapping teaching hours.
- **Course prerequisites:** show any prerequisite courses and take them into account in the suggestions.
- **More detailed search criteria:** filter courses by ECTS, difficulty and available hours.
- **A richer Exam Coach:** more questions per topic and different difficulty levels, so the assessment is more complete and representative.
- **Progress tracking:** keep a history of previous check-ins, so the student can follow their improvement over time.

Nothing should be removed: every existing feature serves a clear purpose.

**5. Most useful feature?**
The Exam Coach, slightly. It is very practical to answer a few questions, get an estimate of how prepared you are and find the topics that need more time. The course suggestions are also valuable, because they help a student discover specialisations that suit their interests and abilities. In my view, the combination of the two is one of the app's biggest strengths.

**General comments:**
"Overall I liked UniPilot quite a lot: a very good idea, a clear purpose and real usefulness in a student's daily life. I especially liked that the features are connected and make a complete experience, from choosing courses and planning the semester to preparing for exams. The UI is polished, modern and easy to use. My most important suggestion is to develop the personalisation and accuracy of the suggestions further, and to enrich the Exam Coach. It could be really useful if it were built into an existing university platform."

### Common themes

| Theme | Raised by | Teams |
| --- | --- | --- |
| The Exam coach was the most useful feature | A, B, D (C did not answer question 5) | 3 |
| Weekly timetable and a check for courses at the same time | A, C, D | 3 |
| Exam coach for more courses, with a course picker | A, C | 2 |
| More questions or difficulty levels; a prediction that can be trusted | A, D | 2 |
| What to revise after the check-in (material, chapters) | A, C | 2 |
| Explain why a course fits and how the scores are computed | A, D | 2 |
| Show prerequisites and use them in the suggestions | C, D | 2 |
| Demo data that contradicts itself (Networks, Operating Systems) | A, C | 2 |
| Sign in with your own account and see your own department | B | 1 |
| Check-in history to track progress | D | 1 |
| What-if GPA calculator | C | 1 |
| Filters by ECTS and available hours | D | 1 |
| More courses with real curriculum names | A | 1 |
| Sorting bug and broken icon in the Course explorer | C | 1 |

Every team understood who the app is for (students choosing courses and preparing for exams). Teams C and D praised the design and the link to Uni Students.

## 3. What we decided and why

We set priorities in this order:

1. **Fix what confused people.** Contradictory data, a list that wasn't sorted and identical explanations all make users stop trusting the advice, and trust is what an advice app depends on.
2. **Invest in the Exam coach.** Three of the four teams called it the most useful feature, so most of the new work went there.
3. **Build what several teams asked for.** For example, three teams asked for a weekly timetable with a clash check.
4. **Add single requests when they fit the product and cost little.** Check-in history and the what-if GPA calculator are examples.
5. **Leave out what needs data we don't have, or adds little.** We explain each of these below.

### Decision for every suggestion

| # | Suggestion | From | Decision |
| --- | --- | --- | --- |
| 1 | Course-specific explanations in the AI advisor instead of the same tags | A (D: more personalised suggestions) | **Done** |
| 2 | Contradictory demo data (Networks "passed" but also the next exam; Operating Systems already passed but suggested) | A, C | **Done** |
| 3 | A prediction from 3 questions is hard to trust; explain how readiness is estimated | A, D | **Done** |
| 4 | Exam coach for other courses, with a course picker | A, C | **Done** (2 courses) |
| 5 | More questions per topic and difficulty levels | A, D | **Done** |
| 6 | Links to material or exercises; a list of chapters to revise | A, C | **Partly** |
| 7 | Check-in history to track progress | D | **Done** |
| 8 | Weekly timetable with a clash check | A, C, D | **Done, and extended** with a suggestion of which lecture to attend |
| 9 | Show prerequisites and use them in the suggestions | C, D | **Done** |
| 10 | What-if GPA calculator | C | **Done** |
| 11 | Explain how the Fit Score is computed | D | **Done** |
| 12 | "Sorted by your fit" list not sorted | C | **Fixed** |
| 13 | Broken Cybersecurity icon | C | **Fixed** |
| 14 | More courses with real curriculum names | A | **Done**: the real AUEB Computer Science programme (section 5) |
| 15 | Filters by ECTS, difficulty and available hours | D | **Partly** (filters by course type and module) |
| 16 | Change the profile and sign in with your own account | B | **Not followed** as a real login; **demo accounts** instead |
| 17 | See the courses of your own department | B | **Not followed** in V2 |
| 18 | Remove nothing | D | **Kept** every feature |

Section 4 explains how each "Done" item was built. Below are the reasons for the items we only partly followed or did not follow.

### Suggestions we did not follow, or only partly, and why

**Real login and sign-up (16).** Instead, anyone can now switch between three **demo accounts**: press the profile at the bottom of the sidebar, or the avatar at the top right. We did not build real accounts for three reasons:

- **We have no access to Uni Students' data or databases.** UniPilot is designed as an **extension of Uni Students**, not a separate app. In the real product, students would sign in through Uni Students and UniPilot would receive their record from there. A separate UniPilot username and password would go against that design.
- **A sign-up page of our own could not show a student's real data.** If a 3rd-year student signed up, we would have no way to know which courses they passed or failed, or their grades. Everything UniPilot computes (fit scores, GPA, predictions) depends on that record. The student would have to type in their whole transcript by hand, unverified, which defeats the purpose of building on Uni Students.
- **Real accounts mean storing passwords and grades.** These are personal data that a course project should not hold.

The accounts make the "change profile" button work and show how the app adapts to different situations. Two of them are now real records of team members (section 6):

- **Petros** (5th year, real record): owes three compulsory courses, among them Algorithms, and still has to take Theory of Computation and Computational Mathematics. He passed Probability in the December 2026 extra exams.
- **Eleni** (3rd year, sample): strong in maths; still owes Operating Systems and is taking Statistics in Informatics, so the courses that need it open only if she passes.
- **Markellos** (5th year, real record): taking his last two compulsory courses this term, so his spring plan completes the degree.

**Courses for your own department (17).** All three accounts are Computer Science students, because our catalogue is the AUEB Computer Science programme. The app reads its catalogue from a data file, so another department only needs its own catalogue. That catalogue would come from Uni Students together with the student's record, which brings us back to the access problem above.

**Links to material and exercises (6, partly).** We have no real course materials to link to, and links we made up would be worse than none. Instead, after the check-in each weak topic now shows:

- the **textbook section to read** (for example, Kurose & Ross, ch. 3 for TCP and UDP);
- a suggestion to **practise that topic in past papers**, with how often it came up;
- the questions the student missed, with the right answer and an explanation.

The Claude-written study plan also names these sections. In the real product, links would come from each course's own e-class page.

**Filters by ECTS and available hours (15, partly).** The Course explorer has search and filters by **course type** (compulsory, restricted elective, elective) and by **module**, the groupings the study guide uses.

- **No ECTS filter:** almost every course is worth 6 to 8 ECTS, so it would barely narrow anything down. The planner shows the total against the student's yearly ECTS limit instead.
- **No "available hours" filter:** the new weekly timetable and clash check answer the same question more directly. Every suggestion in the planner already says when it meets and whether it clashes with your plan.

## 4. What changed in V2

### Sample students (feedback 16)
- A **Demo students** menu opens from the profile (sidebar) and the avatar (top right). It explains why these are demo accounts rather than real sign-ins.
- Each sample student has their own transcript, GPA, degree progress, courses still owed, exams, recommendations and suggested plan.
- Each student's preferences, plan, expected grades and check-in history are saved separately in the browser.

### Course recommendations (feedback 1, 2, 9, 11, 12, 13, 14)
- **Real, per-course fit scores.** The fit score is now computed for each course from three parts:
  - the student's grades in the courses it builds on (35%);
  - how central it is to the chosen pathway (45%);
  - how many of the student's interests it matches (20%).

  Each card shows its **own reasons** (for example "Databases 7.6" or "Key Cybersecurity course") and **bars for the three parts** (feedback 1, 11). The README explains the formula.
- **Explanations written by Claude.** "Ask Emile" asks Claude (Anthropic's AI model) to explain the top three matches. The server gives Claude the computed facts, so each explanation is specific to that course and that student. Without an AI key, the app shows its own rule-based explanation instead.
- **Consistent data.** Everything is computed from the student's transcript (feedback 2):
  - courses the student has passed or is taking now are never suggested; a compulsory course they still owe is suggested again, marked "You owe it";
  - the Exam coach lists the student's own upcoming exams, including resits;
  - the reasons quote the student's real grades.

  The Networks/Operating Systems contradiction can no longer happen.
- **Prerequisites (feedback 9).**
  - Each course shows what it requires and whether the student has passed it, is taking it now, or hasn't passed it yet. As in the study guide, passing **one** of the listed courses is enough.
  - Courses the student can't take yet are **listed last** (with the reason). The AI advisor's top three and the planner's suggestions include only courses the student can take.
  - Adding a blocked course to the plan shows a warning.
- **Fixed:**
  - The list is really sorted by fit (feedback 12).
  - The Cybersecurity and Machine Learning icons now show initials, CY and ML (feedback 13).
  - The catalogue is the real AUEB Computer Science programme, 68 courses, instead of 6 sample courses (feedback 14, section 5).

### Semester planner (feedback 8, 10)
- **Weekly timetable (Monday–Friday)** of the planned courses. Clashing courses sit side by side, outlined in amber.
- **Which lecture to attend when two courses clash.** This was our own addition. Uni Students already lets students build their timetable, so a timetable alone would add little. What it lacks is help when two lectures are at the same time.

  UniPilot now suggests which one to attend in person, based on **feedback from past students** of each course:
  - how many say attending the lectures is essential;
  - whether the lectures are recorded;
  - how good the notes are.

  For example: *"Theory of Computation and Data Mining and Data Science clash on Tuesdays, 11:00–13:00. Suggestion: attend Theory of Computation in person, because 81% of 112 past students say its lectures are essential and they aren't recorded. Data Mining and Data Science lectures are recorded and its notes are rated 4.4/5, so you can catch up from them."*

  The rule gives each course an "attend in person" score: the share of students who say its lectures are essential, minus 20 points if the lectures are recorded. The course with the higher score wins; a tie goes to the course with the better fit.
- **What-if GPA.**
  - The student enters the grade they expect in each planned course (5–10, in steps of 0.5).
  - The planner shows the new GPA, the plain average of course grades as in the AUEB guide, and the change from the current GPA.
  - The expected grades are saved.
- The planner suggests a plan for next term that follows the degree rules, and warns about missing prerequisites, compulsory courses left out and the yearly ECTS limit (section 5).

### Exam coach (feedback 3, 4, 5, 6, 7)
- **Course picker (feedback 4).**
  - The Exam coach lists every exam the student has a check-in for: courses they are enrolled in, and courses they still owe (marked **resit**).
  - We added a second course, **Theory of Computation**, with its own questions and model.
  - The code supports any number of courses; each new course needs a question bank and past results, which is data work.
- **12 questions instead of 3 (feedback 3, 5).**
  - There are 2 questions for each of the 6 most frequent exam topics, marked **easy, medium or hard**.
  - The result shows the score for each topic and for each difficulty level.
- **A prediction that can be checked (feedback 3).**
  - The predicted grade now comes from a **linear regression** trained on past students' results: 160 for Communication Networks, 140 for Theory of Computation.
  - It uses three inputs: the check-in score, the student's GPA and their average grade in related courses.
  - The chance to pass comes from the model's typical error (about ±1 grade point).
  - A **"How this prediction works"** panel shows the formula, how much of the grade variation the model explains (R² ≈ 0.67 and 0.62), and the student's own inputs.
- **What to revise (feedback 6).**
  - Each weak topic shows the textbook section to read, past-paper practice, and the missed questions with explanations.
  - "What would move your grade most" ranks the weak topics by how much mastering each would raise the predicted grade.
  - Claude can write a day-by-day study plan that names the sections and, for a resit, focuses on what to do differently this time.
- **Check-in history (feedback 7).**
  - Every check-in is saved with its readiness and predicted grade.
  - The Exam coach shows the latest check-ins, and the result compares with the previous one, for example "readiness 60% → 100% (+40)".

### Other changes in V2 (not from the interviews)
Moving from a mockup to a working app also needed work that no reviewer saw:

- **A small Node.js server.** It serves the app and computes everything on the server; the exam answers never reach the browser.
- **Claude for the explanations and study plans.** Answers are cached, and there are per-visitor and daily limits.
- **Security measures:**
  - strict checks on every input;
  - rate limits;
  - security headers;
  - the API key kept in the host's settings, never in the code.
- **41 automated tests.**
- **Hosting** on Hostinger, which redeploys the site from GitHub.

The README explains how each part works.

### What is still sample data
Everything a real launch would get from Uni Students or the department is sample data in V2:

- Eleni's transcript (Petros's and Markellos's are real, section 6);
- the weekly time of each course and the course descriptions (the codes, names, ECTS, prerequisites and degree rules are real, from the study guide);
- past students' feedback about lectures;
- the exam questions and topic frequencies;
- the past results the prediction model is trained on (generated by a seeded script, `scripts/generate-exam-history.js`);
- the tips from students who passed.

The app says "Demo accounts" in the footer, explains them in the Demo students menu, and marks the lecture feedback and the model's training data as sample data.

### How to try the V2 changes
V2 is live at **[unipilot.eu](https://unipilot.eu)**. V1 is still online at [cool-lightslategray-cobra-06.hostingersite.com](https://cool-lightslategray-cobra-06.hostingersite.com), so the two versions can be compared.

1. The site opens as **Petros**. Use the **EN | ΕΛ** switch at the top right to change language at any point.
2. In the **Semester planner**:
   - "Suggested by your degree rules" starts with Algorithms, which he owes, then Theory of Computation (compulsory), then his best-fitting electives. The **Degree requirements** card shows each rule now, after this term and after the plan.
   - In the **Course explorer**, add **Data Mining and Data Science**: it clashes with Theory of Computation on Tuesday. Back in the planner, see the timetable and the suggestion of which one to attend.
   - Try different grades in **What-if GPA**.
3. In the **Exam coach**, take the 12-question Theory of Computation check-in twice to see the per-topic advice and the history. The course picker appears when a student has more than one exam with a check-in. None of the current accounts has two: Markellos, who replaced the sample student Dimitris, has passed both courses that have a check-in.
4. Open the **Demo students** menu (the profile at the bottom left, or the avatar at the top right) and pick **Eleni**. In the **Course explorer**, Data Analysis and Linear Models come near the end: they need Statistics in Informatics, which she is taking this term. Her planner starts with Operating Systems (owed) and Distributed Systems (compulsory), then two restricted electives.
5. Pick **Markellos**: his spring plan contains only electives and completes the degree, if he passes Mathematics I and Computational Mathematics this term.

## 5. The real AUEB degree rules

After V2 went live, we checked its course suggestions against the AUEB study guide. Suggestions must follow the department's rules. In the Computer Science study guide:

- the **compulsory** courses (blue) must all be passed;
- at least **4 restricted electives** (orange) must be chosen;
- the rest are electives, up to **240 ECTS** in total;
- many courses list **prerequisites**: a student must have passed **at least one** of them in an earlier semester.

We replaced the 10 sample courses with the **whole AUEB Computer Science programme** from the Undergraduate Studies Guide 2026–27: 68 courses with their real codes, Greek and English names, semesters, ECTS, type, the 8 modules and the prerequisites. The rules come from the same guide:

| Rule | Value |
| --- | --- |
| Compulsory courses | all 22 |
| Restricted electives | at least 4 of 10 |
| ECTS from restricted electives and electives | at least 64 |
| Total | at least 240 ECTS (other departments' courses count up to 24) |
| Language | C2 certificate or English IV |
| ECTS a term | at most 38 / 46 / 54 / 60 in years 1 / 2 / 3 / 4+ |
| Courses a term | at most 6 advised |

The current guide has no rule about a number of courses (such as 36); it counts ECTS.

What changed in the app:

- **Only courses taught next term.** Odd semesters are taught in winter and even ones in spring, so for Spring 2027 the app ranks spring courses only (and 7th–8th semester courses taught in both).
- **Prerequisites as in the guide.** A course opens when one of its prerequisites is passed. If the student is taking one of them now, the course is marked "opens if you pass it this term" and ranked before the blocked ones.
- **A plan that follows the rules.** The planner suggests next term's courses in this order: compulsory courses the student owes, other compulsory courses, restricted electives until there are 4, then the best-fitting electives. It skips clashes and courses whose prerequisites are missing, and keeps within 6 courses and the yearly ECTS limit. When what is left to graduate fits in one term, it plans to finish (Markellos). Each course says why it is in the plan, and "Use this plan" copies it.
- **Degree requirements card.** Each rule now, after this term (if the student passes what they are taking) and after the plan, with what is still missing.
- **Course types and modules** on every course, with filters for both. Career paths (Cybersecurity, Software development, Data & AI) now map to the guide's modules: for example, Cybersecurity weighs module 8 (Cybersecurity) most, then Systems and Networks.
- **GPA** is now the plain average of course grades, as the guide defines it, instead of an ECTS-weighted average.
- The sample students were rewritten with real courses, so each showed a different situation. Two of them were later replaced by real records (section 6).

We did not model other departments (for example Management Science and Technology, or Statistics): their rules need their own full study guides, and the app reads the rules from a data file, so adding one is data work.

## 6. Real records, the Greek language and Emile's tips

Three more changes came after the degree rules, all aimed at making UniPilot feel real to the students it is for.

**Real records instead of made-up ones.** Two team members copied their own records from Uni Students into the app, with their agreement:

| Account | Replaced | Passed | ECTS | GPA | Situation |
| --- | --- | --- | --- | --- | --- |
| Petros P. | the sample Petros | 24 courses | 164 | 6.63 | owes three compulsory courses and has two more to take; restricted electives done |
| Markellos K. | the sample Dimitris | 25 courses | 173 | 6.54 | taking his last two compulsory courses now; his spring plan completes the degree |

- Only the first name and initial are shown, and no student ID.
- Courses from other departments that they take (for example Web Analytics) are not in the Computer Science catalogue; they count as free electives (6 ECTS each), with their Greek names.
- Courses a student failed and won't take again (Markellos: Machine Learning, Web Applications) are never suggested.
- A failed elective the student no longer needs (Markellos's Statistics in Informatics) is not shown as "owed".
- A compulsory course not passed yet and taught next term now appears in the Exam coach (Petros: Theory of Computation, 8 June).
- Eleni stays a sample student.

The real records showed problems the sample data had hidden. Real students have a course failed in a resit, courses from other departments, and electives they gave up on. The app now handles all three.

**The whole app in Greek.** UniPilot is for Greek students, who read their courses in Greek on e-class and Uni Students. An **EN | ΕΛ** switch in the top bar now translates everything instantly, without reloading:

- every page, button, warning and notification;
- course names, descriptions and skills, the 8 modules and the pathways;
- the exam check-in: questions, answers, explanations, textbook sections and the tips from students who passed;
- Greek dates, a decimal comma (6,63), term names ("Εαρινό 2027", "Επαναληπτική Σεπτεμβρίου 2026", "Εμβόλιμη εξεταστική Δεκεμβρίου 2026"), the greeting in the vocative ("Καλημέρα, Πέτρο") and capitals without accents, as Greek is written;
- search ignores accents, and finds a course by its Greek or English name;
- Claude writes its explanations and study plans in the chosen language, from Greek facts.

The first visit opens in Greek when the browser lists Greek among its languages, and the choice is remembered. The server sends English and Greek side by side, so switching needs no new request. The wording avoids assuming the student's gender ("Σχεδόν εκεί", "Χρειάζεται ακόμη διάβασμα").

**Emile's tips.** Emile was only a picture. Now he speaks up, one tip at a time, in a small bubble in the bottom corner:

| When | Emile says (shortened) | Button |
| --- | --- | --- |
| 45 minutes of active use, or 3 check-ins in an hour | "Take a 10-minute break: stand up, stretch, drink some water" | Taking a break |
| An upcoming exam with no check-in yet, or none in a week when the exam is within 30 days | "Your exam is in N days. A 12-question test shows how ready you are" | Take the test |
| A compulsory course the student owes is taught next term but not in the plan | "Add it to your plan so you don't miss registration" | Add it to my plan |
| The student hasn't opened the planner yet | "Spring 2027 starts on 20 February. I've put together a plan" | See my plan |

A tip that interrupts is worse than none, so Emile waits 20 seconds after the page opens, shows at most one tip every 4 minutes and each tip once a day, never interrupts a check-in or an open course, and goes quiet until tomorrow with "Not today". The rules run in the browser; no data leaves it.

## Appendix: original answers in Greek

<details>
<summary>Team A: Georgios Plytas</summary>

**1. Σε ποιους πιστεύεις ότι απευθύνεται η εφαρμογή;**
Σε φοιτητές πληροφορικής που χρησιμοποιούν ήδη το Uni Students. Είναι για όσους δεν ξέρουν ποια μαθήματα να δηλώσουν ή ποια κατεύθυνση τους ταιριάζει (Cybersecurity, Software, Data & AI), αλλά και για όσους θέλουν να δουν πόσο έτοιμοι είναι για μια εξεταστική.

**2. Τι προσπάθησες να κάνεις πρώτα;**
Από το Overview πάτησα το «Check readiness» για τα Δίκτυα, επειδή η επόμενη εξέταση ήταν το πρώτο πράγμα που τράβηξε την προσοχή μου. Έκανα το check-in με τις 3 ερωτήσεις. Μετά πήγα στο AI advisor να δω τις προτάσεις μαθημάτων.

**3. Πού δίστασες, μπερδεύτηκες;**
- Στο AI advisor, τα «γιατί σου ταιριάζει» (Strong Networks results, Interested in privacy, Systems thinking) είναι ακριβώς ίδια για διαφορετικά μαθήματα. Έτσι δεν καταλαβαίνω τι κάνει το καθένα καλύτερη επιλογή.
- Η εφαρμογή λέει «Strong Networks results» και προτείνει τα Computer Networks με 91%, ενώ στην αρχική τα Δίκτυα εμφανίζονται ως επόμενη εξέταση. Με μπέρδεψε αν το μάθημα το έχω περάσει ή όχι.
- Το Exam coach βγάζει προβλεπόμενο βαθμό (7.2) και πιθανότητα επιτυχίας (73%) από μόλις 3 ερωτήσεις, κάτι που μου φάνηκε λίγο υπερβολικό για να το εμπιστευτώ.

**4. Τι θα ήθελες να προστεθεί ή να αφαιρεθεί;**
- Exam coach και για άλλα μαθήματα, όχι μόνο για τα Δίκτυα, και περισσότερες ερωτήσεις ώστε η πρόβλεψη να βγαίνει πιο αξιόπιστη.
- Στο «Where to focus», σύνδεσμο σε υλικό ή ασκήσεις για το θέμα που πρέπει να επαναλάβω.
- Πιο συγκεκριμένες εξηγήσεις ανά μάθημα στο AI advisor, όχι τα ίδια tags παντού.
- Προβολή εβδομαδιαίου προγράμματος στο Semester planner, με έλεγχο για μαθήματα που πέφτουν την ίδια ώρα.
- Περισσότερα μαθήματα στο Course explorer (τώρα έχει 6) και ονόματα που να αντιστοιχούν σε πραγματικό πρόγραμμα σπουδών.

**5. Ποια λειτουργία σου φάνηκε πιο χρήσιμη: οι προτάσεις μαθημάτων ή το Exam coach;**
Το Exam coach. Είναι πιο συγκεκριμένο και μου δίνει κάτι που μπορώ να κάνω αμέσως: δείχνει πόσο συχνά πέφτει κάθε θέμα στις παλιές εξετάσεις, πού να εστιάσω και tips από φοιτητές που πέρασαν, που μου άρεσαν πολύ. Οι προτάσεις μαθημάτων είναι χρήσιμες, αλλά επειδή οι εξηγήσεις μοιάζουν μεταξύ τους, δεν με έπεισαν όσο το Exam coach.

</details>

<details>
<summary>Team B: Spyridon Somakos</summary>

**1. Σε ποιους πιστεύετε ότι απευθύνεται η εφαρμογή;**
Η εφαρμογή απευθύνεται σε φοιτητές πανεπιστημίου οι οποίοι θέλουν να παρακολουθούν τα μαθήματά τους, τον μέσο όρο τους και γενικά να έχουν μια στενή επαφή με τη σχολή.

**2. Τι προσπαθήσατε να κάνετε πρώτα;**
Προσπαθήσαμε να δούμε αναλυτικά την εφαρμογή, τις λειτουργίες της, καθώς και το πως δουλεύει.

**3. Πού διστάσατε, μπερδευτήκατε;**
Ξέρουμε ότι είναι mockup αλλά δεν μπορούσαμε να πατήσουμε τα κουμπιά ώστε να αλλάξουμε προφίλ και να συνδεθούμε με το δικό μας.

**4. Τι θα θέλατε να προστεθεί ή να αφαιρεθεί;**
Nα μπορούμε να αλλάξουμε όνομα χρήστη και κωδικούς ώστε το προφίλ να απευθύνεται στον δικό μας λογαριασμό και όχι κάποιου άλλου. Επίσης να μπορούμε να βλέπουμε τα μαθήματα σύμφωνα με το δικό μας τμήμα.

**5. Ποια λειτουργία σας φάνηκε πιο χρήσιμη: οι προτάσεις μαθημάτων ή το Exam coach;**
Και τα δύο ήταν πολύ ενδιαφέροντα αλλά πιστεύουμε ότι το exam coach ήταν αρκετα χρήσιμο ώστε να έχουμε ένα κίνητρο να κάνουμε επανάληψη αυτά που μας δυσκόλεψαν.

</details>

<details>
<summary>Team C: Konstantinos-Angelos Kappos</summary>

Καλησπέρα,
Δοκίμασα την εφαρμογή σας (UniPilot) — πραγματικά εξαιρετική δουλειά! Το dark-mode design είναι πολύ καθαρό και σύγχρονο, η πλοήγηση είναι πανεύκολη και η σύνδεση με το Uni Students το κάνει αμέσως πολύ ρεαλιστικό για Έλληνες φοιτητές. Παρακάτω σας στέλνω το feedback μου με βάση τις ερωτήσεις του μαθήματος:

**1. Who did you think this app is for?**
Πιστεύω ότι απευθύνεται ξεκάθαρα σε προπτυχιακούς φοιτητές (ιδιαίτερα από το 2ο έτος και μετά) που θέλουν να οργανώσουν καλύτερα το πρόγραμμα σπουδών τους, να επιλέξουν μαθήματα επιλογής/κατεύθυνσης με βάση τις βαθμολογίες και τα ενδιαφέροντά τους, να ελέγχουν τα ECTS του εξαμήνου τους και να προετοιμάζονται πιο στοχευμένα για την εξεταστική.

**2. What did you try to do first?**
Πρώτα έριξα μια ματιά στο Overview (πρόοδος πτυχίου, μέσος όρος και επόμενη εξέταση) και στη συνέχεια πέρασα με τη σειρά από τις καρτέλες του μενού αριστερά (Course explorer → AI advisor → Semester planner → Exam coach) για να δω πώς συνδέονται οι προτάσεις μαθημάτων με το πρόγραμμα του εξαμήνου.

**3. Where did you hesitate, get stuck, or give up?**
- Ταξινόμηση στο Course explorer: Πάνω δεξιά γράφει Sorted by your fit ↓, αλλά η λίστα εμφανίζει πρώτο το Database Systems (78%), μετά το Cybersecurity Fundamentals (96%) και μετά το Computer Networks (91%) — με μπέρδεψε λίγο μέχρι να καταλάβω ότι δεν είναι όντως ταξινομημένα κατά φθίνουσα σειρά ποσοστού.
- Εικονίδιο στο «Cybersecurity Fundamentals»: Σε όλες τις οθόνες όπου εμφανίζεται (Overview, Course explorer, AI advisor), το κουτάκι του εικονιδίου του δείχνει ένα πολύ μικρό σύμβολο (σαν χαλασμένος χαρακτήρας) αντί για αρχικά όπως CF (όπως έχουν τα DB, CN, OS).
- Μικρή ασυνέπεια στα demo δεδομένα: Στο AI advisor αναφέρει ότι ο φοιτητής τα πήγε ήδη καλά στα Computer Networks και Operating Systems, ενώ ταυτόχρονα το Computer Networks είναι δηλωμένο στο τρέχον εξάμηνο με εξέταση σε 12 μέρες και το Operating Systems προτείνεται ως νέο μάθημα.
- Επιλογή μαθήματος στο Exam coach: Εμφανίζει μόνο το Computer Networks (την επόμενη εξέταση) χωρίς κάποιο dropdown ή λίστα για να διαλέξει ο φοιτητής άλλο μάθημα του εξαμήνου (π.χ. Database Systems) αν θέλει να κάνει readiness check και για εκείνο.

**4. What do you think should be added?**
- Εβδομαδιαίο Ωρολόγιο Πρόγραμμα (Timetable View) στο Semester planner: Εφόσον κάθε μάθημα έχει ήδη μέρα και ώρα (π.χ. Mon 10:00–12:00), μια οπτική προβολή ημερολογίου (Δευτέρα–Παρασκευή) με αυτόματη ειδοποίηση για τυχόν επικαλύψεις ωρών θα έκανε το planner πολύ πιο πρακτικό.
- Προαπαιτούμενα / Αλυσίδες μαθημάτων & Υπολογισμός Μέσου Όρου (GPA Simulator): Στο Course explorer θα βοηθούσε να φαίνεται αν ένα μάθημα έχει προαπαιτούμενα, καθώς και ένα μικρό «What-if GPA calculator» για να βλέπει ο φοιτητής πώς επηρεάζεται ο μέσος όρος του.
- Επιλογή μαθήματος στο Exam coach & σύνδεση με ύλη/παλιά θέματα: Δυνατότητα εναλλαγής ανάμεσα σε όλα τα μαθήματα του εξαμήνου και μια σύντομη λίστα με τα βασικά κεφάλαια που χρειάζονται επανάληψη μετά το 3-minute check-in.

Συνολικά από τα πιο ολοκληρωμένα και καλοσχεδιασμένα mockups που έχω δει — πολύ ωραία λεπτομέρεια και η μασκότ (Emile) που δίνει φιλικό τόνο στην εφαρμογή!
Καλή συνέχεια με το V2!

</details>

<details>
<summary>Team D: Nikolaos Deligiannis</summary>

Καλησπέρα σας,
Αρχικά, συγχαρητήρια για την προσπάθεια και την υλοποίηση του UniPilot! Δοκίμασα τις βασικές λειτουργίες του mockup και η συνολική μου εντύπωση ήταν ιδιαίτερα θετική. Παρακάτω σας παραθέτω το feedback μου.

**1. Σε ποιους πιστεύετε ότι απευθύνεται η εφαρμογή;**
Θεωρώ ότι απευθύνεται κυρίως σε φοιτητές πανεπιστημίων που θέλουν να οργανώσουν καλύτερα τις σπουδές τους και να λαμβάνουν πιο συνειδητές αποφάσεις σχετικά με την ακαδημαϊκή τους πορεία. Ιδιαίτερα χρήσιμη θα μπορούσε να είναι για φοιτητές που δεν έχουν αποφασίσει ακόμα σε ποιον τομέα θέλουν να εξειδικευτούν ή δυσκολεύονται να επιλέξουν μαθήματα βάσει των ενδιαφερόντων και των επιδόσεών τους. Παράλληλα, απευθύνεται και σε φοιτητές που θέλουν να οργανώσουν αποτελεσματικότερα την προετοιμασία τους για τις εξετάσεις.

**2. Τι προσπαθήσατε να κάνετε πρώτα;**
Αρχικά, περιηγήθηκα στην κεντρική σελίδα (Overview), όπου προσπάθησα να κατανοήσω πώς παρουσιάζονται τα ακαδημαϊκά δεδομένα του φοιτητή. Στη συνέχεια, δοκίμασα το Course Explorer, ώστε να δω τα διαθέσιμα μαθήματα και τις προτάσεις βάσει ενδιαφερόντων και επιδόσεων. Έπειτα, εξερεύνησα το Semester Planner και το Exam Coach, για να δω πώς μπορεί κάποιος να οργανώσει το εξάμηνό του και να αξιολογήσει την προετοιμασία του για μια εξέταση.

**3. Πού διστάσατε ή μπερδευτήκατε;**
Δεν αντιμετώπισα κάποια ιδιαίτερη δυσκολία κατά την περιήγησή μου. Η πλοήγηση μεταξύ των διαφορετικών ενοτήτων είναι αρκετά ξεκάθαρη και οι λειτουργίες έχουν λογική αλληλουχία.
Ένα σημείο στο οποίο θα ήθελα περισσότερες διευκρινίσεις είναι ο τρόπος με τον οποίο υπολογίζονται τα ποσοστά αντιστοίχισης των μαθημάτων (Fit Score). Θα ήταν ενδιαφέρον να παρουσιάζεται λίγο πιο αναλυτικά η συνεισφορά των επιμέρους παραγόντων, όπως οι προηγούμενοι βαθμοί, τα ενδιαφέροντα και οι ακαδημαϊκές επιδόσεις, ώστε ο χρήστης να καταλαβαίνει καλύτερα γιατί του προτείνεται ένα συγκεκριμένο μάθημα.
Επίσης, στο Exam Coach θα ήταν χρήσιμο να υπάρχει μια πιο αναλυτική εξήγηση για τον τρόπο με τον οποίο προκύπτουν τα αποτελέσματα της εκτίμησης ετοιμότητας.

**4. Τι θα θέλατε να προστεθεί ή να αφαιρεθεί;**
Θεωρώ ότι η εφαρμογή καλύπτει ήδη αρκετές βασικές ανάγκες. Ωστόσο, θα πρότεινα ορισμένες επιπλέον δυνατότητες:
- Έλεγχος ωρολογίου προγράμματος: Κατά την προσθήκη μαθημάτων στο Semester Planner, θα ήταν χρήσιμο να εντοπίζονται αυτόματα πιθανές επικαλύψεις στις ώρες διδασκαλίας.
- Προϋποθέσεις μαθημάτων: Να εμφανίζονται τυχόν προαπαιτούμενα μαθήματα και να λαμβάνονται υπόψη στις προτάσεις.
- Πιο αναλυτικά κριτήρια αναζήτησης: Δυνατότητα φιλτραρίσματος μαθημάτων με βάση τα ECTS, τη δυσκολία και το διαθέσιμο ωράριο.
- Εμπλουτισμός του Exam Coach: Περισσότερες ερωτήσεις ανά θεματική ενότητα και διαφορετικά επίπεδα δυσκολίας, ώστε η αξιολόγηση της προετοιμασίας να είναι πιο ολοκληρωμένη και αντιπροσωπευτική.
- Παρακολούθηση προόδου: Διατήρηση του ιστορικού των προηγούμενων αξιολογήσεων, ώστε ο φοιτητής να μπορεί να παρακολουθεί τη βελτίωσή του με την πάροδο του χρόνου.

Δεν θεωρώ ότι χρειάζεται να αφαιρεθεί κάποια από τις υπάρχουσες βασικές λειτουργίες, καθώς όλες εξυπηρετούν έναν συγκεκριμένο σκοπό.

**5. Ποια λειτουργία σας φάνηκε πιο χρήσιμη: οι προτάσεις μαθημάτων ή το Exam Coach;**
Προσωπικά, βρήκα το Exam Coach ελαφρώς πιο χρήσιμο. Θεωρώ ότι είναι ιδιαίτερα πρακτικό να μπορείς να απαντήσεις σε μερικές ερωτήσεις και να λάβεις μια εκτίμηση για το επίπεδο προετοιμασίας σου, αλλά και να εντοπίσεις τις θεματικές ενότητες στις οποίες χρειάζεται να αφιερώσεις περισσότερο χρόνο.
Παρόλα αυτά, θεωρώ ότι και οι προτάσεις μαθημάτων έχουν σημαντική αξία, καθώς μπορούν να βοηθήσουν έναν φοιτητή να ανακαλύψει τομείς εξειδίκευσης που ταιριάζουν περισσότερο στα ενδιαφέροντα και στις δυνατότητές του. Ο συνδυασμός αυτών των δύο λειτουργιών είναι, κατά τη γνώμη μου, ένα από τα μεγαλύτερα πλεονεκτήματα της εφαρμογής.

**Γενική αξιολόγηση:**
Συνολικά, μου άρεσε αρκετά το UniPilot. Θεωρώ ότι έχει πολύ καλή ιδέα, ξεκάθαρο σκοπό και ουσιαστική χρησιμότητα για την καθημερινότητα ενός φοιτητή. Μου άρεσε ιδιαίτερα το γεγονός ότι οι διαφορετικές λειτουργίες συνδέονται μεταξύ τους και δημιουργούν μια ολοκληρωμένη εμπειρία, από την επιλογή μαθημάτων και τον προγραμματισμό του εξαμήνου μέχρι την προετοιμασία για τις εξετάσεις.
Επιπλέον, θεωρώ ότι το UI είναι προσεγμένο, σύγχρονο και αρκετά εύχρηστο. Η οργάνωση των πληροφοριών στην κεντρική σελίδα βοηθά τον χρήστη να αποκτήσει γρήγορα μια συνολική εικόνα της ακαδημαϊκής του πορείας, ενώ η οπτική ταυτότητα της εφαρμογής είναι συνεπής με τον εκπαιδευτικό της χαρακτήρα.
Η σημαντικότερη πρόταση βελτίωσής μου αφορά την περαιτέρω ανάπτυξη της εξατομίκευσης και της ακρίβειας των προτάσεων, καθώς και τον εμπλουτισμό του Exam Coach.
Θεωρώ ότι πρόκειται για μια εφαρμογή με πολύ καλές προοπτικές και μια ιδέα που θα μπορούσε να έχει πραγματική χρησιμότητα εάν ενσωματωνόταν σε μια υπάρχουσα πανεπιστημιακή πλατφόρμα.
Σας ευχαριστώ για την ευκαιρία να δοκιμάσω την εφαρμογή και καλή επιτυχία με την εργασία σας!

</details>
