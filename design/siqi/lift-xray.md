# Lift X-ray and Overview - Si Qi

Three additions that answer questions the Defects list does not:

- **Lift X-ray:** where is this lift failing, and what keeps coming back?
- **Fix first:** which repairs should EMS chase?
- **Company bars:** which lift company is furthest behind?

| | Lift X-ray | Fix first | Company bars |
|---|---|---|---|
| Where | Defects page: `/defects?view=xray` | Overview, under the four counts | Overview, under Fix first |
| Roles | Inspector, admin | Admin | Admin |
| Features | F02.8 search, F02.9 overdue, F02.10 history | F02.9 overdue, F08.1 open, F08.2 overdue | F08.1 open, F08.2 overdue, F08.3 by company |

![Lift X-ray on desktop](images/lift-xray.png)

![Overview with Fix first and the company bars](images/overview.png)

On a phone:

![Lift X-ray on a phone](images/lift-xray-phone.png)

---

## Why we built it

| Need | Source | How this answers it |
|---|---|---|
| Repeated faults feed EMS's evaluation of each lift company | [ems-drive-review.md](../ems-drive-review.md) (kickoff transcript, gap 8) | A part that fails again after a fix is counted and shown first |
| The official A4 form is mandatory | [ems-clarification-call.md](../ems-clarification-call.md) | The form's three sections are the three zones of the drawing, and each of its 25 items has a place on it |
| Unfinished work must not be forgotten | [ems-clarification-call.md](../ems-clarification-call.md) | The Overview lists what is overdue and what is due next |
| Fewer pages, no analytics dashboards | [problem-statement.md](../problem-statement.md) | No new page or menu item. Pins and rows open real defects; the bars only repeat the open and overdue counts beside them |

---

## How it works

**Lift X-ray**

1. **Choose a lift.** Search by lift code, block, company or part ("apex brake"), or pick a company. Lifts where the same part keeps failing come first.
2. **See what is broken.** Numbered pins on the drawing match the numbered list beside it. The headline says what matters most, e.g. "Door sensor: broken again after 2 repairs".
3. **Read what happened.** Open a row for that part's story in dates: failed, fixed, failed again. A button opens the full defect.

The List / Lift X-ray switch keeps the search and company, because they are in the URL.

**Fix first**

Open defects in three lists: **Overdue**, **Due in the next 7 days** and **Due later**. Each shows its 4 most urgent, with "See all" for the rest. Tapping one opens it on the X-ray.

**Company bars**

Each company has a bar. Its length is the number of open defects compared with the company that has the most, and the red part is overdue. The most overdue company is first. Tapping a company shows its defects by status.

### What we changed after feedback

| Feedback on the first version | Change |
|---|---|
| Dark panel looked out of place | Uses the app's own cards, controls and theme colours |
| Not intuitive: checklist codes, "x3" and unlabelled dots had to be decoded | Numbered pins, part names and plain sentences |
| Too many controls for a lift with one or two defects | Removed the part filters and coloured timeline bars |
| The 90-day slider and replay repeated the dated history, felt odd to drag, and 90 days was an arbitrary limit | Removed. The full history is written out by date |
| The Overview drew each defect as a lift rising to its due date, and nobody could tell what it meant | Replaced with three plain lists by due date |
| The Overview was too wordy | Shorter headings, no subtitles, and company bars instead of the summary sentence (kept for screen readers) |
| The List / Lift X-ray switch changed size and moved | Equal halves, in the same place on both views |

---

## Rules

The X-ray rules are in `frontend/src/pages/defects/liftMap.js`. The Overview rules are in `pages/overview/DueList.jsx` and `OverviewPage.jsx`. All have tests.

| Rule | Definition |
|---|---|
| Repeat fault | The same checklist item fails on the same lift **after** the earlier defect was closed. Two open defects on one item are not a repeat |
| "Broken again after 2 repairs" | The number of earlier defects on that part that were closed |
| History | Everything on record for the lift, with no time limit. The newest 3 fixed parts show first |
| Overdue | Past the due date and not closed, the same as `defectService.isOverdue()` |
| Due in the next 7 days | Due today up to and including day 7. Anything after that is Due later |
| Company order | Most overdue first, then most open |
| Period menu | Changes the counts and company bars. Fix first always shows every open defect |
| Colours | The app's theme colours. Pins: red critical, orange major, grey minor, like the severity labels in the list. Overview: red means overdue, teal means open but not overdue |

---

## How it is built

| File | Job |
|---|---|
| `pages/defects/liftMap.js` | The rules above, and where each checklist item sits on the drawing |
| `pages/defects/LiftXray.jsx` | The SVG drawing only |
| `pages/defects/LiftXrayView.jsx` | The X-ray view: loading, list and part history |
| `pages/defects/LiftFinder.jsx` | Search, company menu and lift cards |
| `pages/defects/DefectViewSwitch.jsx` | List / X-ray switch |
| `pages/overview/DueList.jsx` | Fix first |
| `pages/overview/OverviewPage.jsx` | The Overview, including the company bars |

- **No new library.** The drawing is SVG, moved with CSS.
- **Same look as the rest of the app.** It uses the shared cards and theme colours, so it follows light and dark mode.
- **No new endpoint or table.** The X-ray and Fix first use `GET /api/defects`; the bars use `GET /api/overview`.
- **Accessible:** every pin has a matching row that works by keyboard, and every bar has its numbers as text. Animation is off for people who ask their device for reduced motion.
- **Offline:** uses the same saved copy and banner as the other EMS pages.

---

## Limits

- **Prototype data only for now.** `GET /api/defects` and `GET /api/overview` still answer `501` on the backend. The defects list must return `checklistItem.code`, `createdAt` and `closedAt` for these views to work.
- **The demo data is made up** (`prototype/mockData.js`). It has 11 lifts with defects, 18 open and 22 fixed, including 5 parts that failed again after a repair.
- **Due dates use placeholder rules** (critical 1 day, major 7, minor 14) until EMS confirms them.
- **The drawing is a simplified lift**, not a plan of a real one.
- The X-ray loads every defect at once. With thousands of defects, the backend should filter by lift first.

---

## Demo script (about 2 minutes)

Sign in as Admin. The demo data is relative to today, so the day counts stay the same but dates change.

1. **Overview.** "This tells me what to chase first: what is overdue, and what is due this week."
2. **Point at the company bars.** "Red is overdue. Apex has the most, so I would call them first."
3. **Tap an overdue defect**, such as the machine brake at Blk 208 Lift B. "It takes me to the lift, with a pin on the broken part."
4. **Choose Blk 512 Lift A.** "The door sensor isn't overdue, so a normal list would not flag it. But it has been repaired twice and has failed again."
5. **Point at the dates.** "Failed, fixed, failed, fixed, failed. That is what EMS needs when it evaluates a lift company."
6. **Search "apex brake".** "I can find any lift by code, block, company or part."
7. **Open the defect.** "And this is its full history."

**Likely questions**

| Question | Answer |
|---|---|
| What is the point of the X-ray? | The list tells you what is broken. The X-ray tells you what keeps breaking after it was repaired |
| Is this just decoration? | No. It shows the part to go to, and that a repaired part has failed again, which a status list hides |
| Isn't this the analytics you said to avoid? | It has no scores or predictions. It shows real defects and two counts |
| How do you know it is a repeat? | Same lift, same checklist item, and the earlier defect was closed first |
