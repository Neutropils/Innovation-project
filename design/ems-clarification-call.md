# EMS Clarification Call - Lift Spot-Check Changes

**Lift Spot-Check V2 (EMS problem statement 12b)**
Source: `EMS x NYP Problem Statement Clarification.txt` (recording of the follow-up Zoom call). Attendees: Cherry Jiang Zhao Qi (EMS), Faris Malik (NYP), Kwan for the lift team, plus the horticulture teams. Only the lift parts of the call are covered here.

> **Status: proposal.** The requirement docs ([problem-statement.md](problem-statement.md), [feature_list.md](feature_list.md), [feature-dependencies.md](feature-dependencies.md)) are updated to match this call. **No code has changed yet.** The code changes below touch every member's slice, so the team agrees on them first (see [Next steps](#next-steps)).

---

## Summary

1. **Contractors will not use the system.** It is for EMS staff only. The contractor login, inbox and contractor-side sign-off go away.
2. **Team leaders give officers a weekly list of lifts to check**, and EMS wants to see how many were done and how many were missed.
3. **Unfinished lifts must not be forgotten.** The system should alert the officer, ask for a remark, and **carry the missed lifts into next week automatically**. This was the main thing EMS asked for.
4. **There is an official A4 checklist and we must use it.** It was described as "only a few items", but the form in the EMS Drive has 25 items in 3 sections. It is now in the code - see [ems-drive-review.md](ems-drive-review.md).
5. **There is now a WhatsApp group with the lift manager.** Send screenshots there during the build so the design suits the real users.

---

## What EMS Told Us

| Time | What was said | What it means for us |
|------|---------------|----------------------|
| 10:12:51 | Each town council has a lift department that spot-checks lifts **after the lift company finishes its servicing**. Lifts come from different brands and companies. | Confirms the inspector-led spot-check. Defects are still grouped by lift company. |
| 10:15:03 - 10:15:56 | "You all should follow the one" - EMS has a **mandated A4 paper checklist** with "only a few items". It went to the last batch through Joel; Cherry will resend it if needed. | Replace our 25-item placeholder (from Prototype 2) with the official items. **Done:** the form (25 items, codes A1-C8) was already in the EMS Drive - see [ems-drive-review.md](ems-drive-review.md). |
| 10:16:02 - 10:16:34 | Today the team lead **emails an officer a list of blocks to check by the end of the week**. The officer fills in paper on site, scans it and emails it back. | The real workflow starts with an **assignment**, not with an officer searching for any lift. |
| 10:16:34 - 10:17:07 | There is **no overview of how many blocks were checked and how many were left out**. Missed blocks get forgotten when next week's list arrives. "If really things happen, we want to keep track." | We need a progress view (assigned / done / outstanding) and a permanent record of what was missed and why. |
| 10:17:10 - 10:17:59 | Example: the team lead assigns 20 lifts and the officer does 15. The system should send a **notification or alert** about the 5 left, the officer **puts in a remark**, and the system **automatically brings the 5 forward to next week**. | New P0 feature: outstanding alerts, a required remark, and automatic carry-forward. |
| 10:18:02 - 10:18:57 | The lift manager is very keen but busy with tenders. Cherry made a **WhatsApp group** (link sent to Faris). Send screenshots there for quick comments, so we don't build something "very nice to the students" that end users can't use. | Process change: review screenshots with the lift manager after each wave. |
| 10:19:30 - 10:19:48 | **Several officers per town council, maybe 5.** It is a team, not one person. | Assignments are per officer. The overview needs a per-officer breakdown. |
| 10:20:02 - 10:20:09 | **The team leader checks whether the staff have finished** their checks. | The team lead is a user. Our `admin` role takes on this job (see [Roles](#roles)). |
| 10:32:04 - 10:32:18 | "Our contractors are not using this system. Just for our side." | Remove contractor accounts and every contractor-facing screen and action. |
| 10:12:05 (not answered) | Kwan asked whether rectification due dates come from severity or from the lift company's contract. The answer moved on to the overall workflow and never came back to this. | Still open. Ask in the WhatsApp group. Keep the placeholder day counts until then. |

---

## Impact at a Glance

| Area | Before the call | After the call |
|------|-----------------|----------------|
| Users | Inspector, contractor, EMS admin | Inspector (lift officer) and team lead (`admin`) only |
| How an inspection starts | Inspector searches any lift | Inspector works through **this week's assigned lifts** (search stays for ad-hoc checks) |
| What is tracked | Defects only | Defects **and** weekly assignment completion |
| Missed checks | Not modelled | Alert, required remark, automatic carry-forward to next week |
| Checklist | 25 placeholder items from Prototype 2 | Official EMS A4 form: 25 items, A1-A9 motor room, B1-B8 lift car, C1-C8 hoistway and lift pit |
| Defect rectification | Contractor acknowledges, updates, uploads proof and e-signs in the app | EMS sends defects to the lift company outside the app. EMS staff record the lift company's reported fix, and an inspector verifies it |
| Inbox page | Contractor home | Removed. Its slot becomes the **Assignments** page, so the page count stays at 8 plus login |
| Biggest risk | Defect status loop | Defect status loop **and** carry-forward correctness (nothing silently dropped) |

---

## What to Add

### New feature group F09 - Weekly Assignments and Carry-Forward

| Subfeature | Functional requirement | Acceptance criteria | Priority |
|------------|------------------------|---------------------|----------|
| F09.1 Assign checks | The team lead assigns lifts, or whole blocks, to an inspector for a week with a due date. | Each assigned lift appears once in that inspector's list for that week. Assigning a block adds all of its lifts. | P0 |
| F09.2 My week | The inspector's home lists this week's assigned lifts with done / outstanding status and a Start inspection button. | Submitting an inspection for an assigned lift marks the assignment done without extra steps. | P0 |
| F09.3 Team progress | The team lead sees assigned, done and outstanding counts per inspector for a selected week. | Counts match the underlying assignment records. | P0 |
| F09.4 Outstanding alert | The app warns the inspector, and shows the team lead, when assigned lifts are still outstanding near or past the due date. | An in-app banner and badge appear from the configured day (placeholder: 1 day before due) until every assignment is done or remarked. | P0 (in-app) / P2 (email or push) |
| F09.5 Remark for missed checks | An outstanding assignment past its due date needs a remark before it can be carried over. | The inspector cannot dismiss the alert without entering a remark. The remark is stored against that assignment. | P0 |
| F09.6 Automatic carry-forward | Outstanding assignments move into the next week automatically. | Each missed lift appears in next week's list marked "Carried over from week of ...", with its remark. No lift is dropped or duplicated. | P0 |
| F09.7 Assignment history and export | Keep and export the full record of assignments, completions, remarks and carry-overs. | The team lead can export a week or date range to CSV, including carried-over items and remarks. | P1 |
| F09.8 Bulk assign | Assign from a CSV list (the same list the team lead emails today). | Valid rows are assigned, and each rejected row is reported with a reason (unknown lift, duplicate). | P1 |

### Other additions

| Item | Why | Priority |
|------|-----|----------|
| Official checklist items in the seed and in `checklist_items` | EMS mandates its form (10:15:24). | P0 - **done** in the seed and prototype ([ems-drive-review.md](ems-drive-review.md)) |
| "Record lift company's fix" action on Defect detail | The lift company no longer signs off in the app, so EMS staff log what the company reported (note plus their service report or photo). This keeps the "contractor sign-off" in the 12b brief as a record, entered by EMS. | P0 |
| Defect list per lift company (PDF or CSV) | Replaces the contractor inbox: this is what EMS emails to each lift company. Builds on F05.4 defect export. | P0 |
| Assignment counts on Overview | "How many blocks have been conducted and how many have been left out" (10:16:34). | P0 |
| Optional: say "lift company" instead of "contractor" in the UI | Matches how EMS talks. Copy-only change; table names stay. | P2 |

### New table (proposed)

```
assignments
  id                SERIAL PK
  lift_id           FK -> lifts
  inspector_id      FK -> users
  assigned_by_id    FK -> users        team lead
  week_start        DATE               Monday of the week
  due_date          DATE
  status            ENUM pending, done, carried_over
  inspection_id     FK -> inspections  set when done (nullable)
  remark            TEXT               required before carry-over (nullable)
  carried_from_id   FK -> assignments  previous week's row (nullable)
  created_at, updated_at
  UNIQUE (lift_id, inspector_id, week_start)
```

Carry-forward without a cron job (we have no worker process): one idempotent service function, `assignmentService.rollOver(today)`, runs whenever a week's list is read. Every `pending` row past its due date that has a remark becomes `carried_over`, and a new `pending` row is created for the next week with `carried_from_id` set. A missed row with no remark still carries over, flagged "no remark" for the team lead, so nothing is silently lost. The unique index stops duplicates if two requests run it at the same time.

---

## What to Remove or Re-Scope

| Item | Current state | Change | Why |
|------|---------------|--------|-----|
| `contractor` role | In `User.js`, `ROLE_HOMES`, `ROLE_META`, seed logins, prototype demo accounts | Stop creating contractor accounts and remove the role from UI, nav and seed. Leave the enum value in the database (no destructive migration on the shared DB). | 10:32:11 |
| Contractor Inbox (`/inbox`, F03.2) | Built in `pages/contractor/` (Figma design, PR #8) | Remove the page and nav entry. The route slot becomes `/assignments`. | No contractor users |
| Acknowledge (F03.3) | `POST /api/defects/:id/acknowledge`, contractor only | Remove. | No contractor users |
| Contractor progress updates (F03.5) | `POST /api/defects/:id/updates`, contractor only | Re-role to inspector and admin as plain notes ("Lift company says parts arrive Friday"). | EMS still wants a history |
| Contractor e-sign (F03.7) | Checkbox plus `POST /api/defects/:id/signoff` | Becomes "Record lift company's fix" by inspector or admin, with the company's report attached. No e-signature. | The lift company is outside the app |
| Contractor auth (F03.1) and data isolation (risk 6.5, `users.contractor_id`, own-company filters) | Built into routes and tests | Remove the contractor checks. Keep the column unused for now (no destructive migration). | No contractor users |
| Statuses `acknowledged` and `in_progress` | In `TRANSITIONS` and the seed | Proposed: drop them. Map existing rows to `open` in a new migration. | Nobody left to set them |
| 25-item placeholder checklist | `seed.js` `CHECKLIST` | **Done:** replaced with the official form; old items are retired, not deleted. | 10:15:24 |
| Open question "typed or drawn signature?" | feature-dependencies.md | Closed - no contractor signature. | Answered by 10:32:11 |
| Contractor actor in the architecture diagram | `architecture-diagram.md` | Remove. | No contractor users |

**What stays:** the `contractors` table (lift companies), lift-to-company links, defects grouped by lift company, due dates, overdue flag, inspector verification before closing (F03.8, F03.9), `defect_events` history, the photo upload service, bulk lift import and the 390px mobile layout.

---

## Proposed Defect Workflow

```mermaid
stateDiagram-v2
    [*] --> open : inspection submitted (system)
    open --> pending_verification : EMS records the lift company's reported fix (inspector or admin)
    pending_verification --> closed : inspector approves after re-check
    pending_verification --> open : inspector or admin rejects (reason required)
    closed --> [*]
```

| From | To | Who | Must include |
|------|----|-----|--------------|
| (new) | `open` | System, on inspection submit | Failed item, lift's company, due date |
| `open` | `open` (note) | Inspector or admin | Note, for example the lift company's reply |
| `open` | `pending_verification` | Inspector or admin | What the lift company reported, plus their report or photo |
| `pending_verification` | `closed` | Inspector or admin | Approval |
| `pending_verification` | `open` | Inspector or admin | Rejection reason |
| Any except `closed` | Same status, new company | Admin | Reassignment reason |

The rule that a defect only closes after an EMS check (F03.9) stays.

## Proposed Weekly Assignment Workflow

```mermaid
flowchart TB
    T1["Team lead assigns lifts or blocks<br/>to each officer for the week"]
    O1["Officer opens My week<br/>assigned lifts, done and outstanding"]
    O2["Officer runs the checklist<br/>for an assigned lift"]
    D1["Assignment marked done<br/>defects created as before"]
    A1{"Due date near or passed<br/>with lifts outstanding?"}
    O3["Alert: X lifts outstanding<br/>officer enters a remark"]
    C1["System carries missed lifts<br/>into next week, remark kept"]
    T2["Team lead sees progress<br/>per officer, exports the record"]

    T1 --> O1 --> O2 --> D1 --> A1
    A1 -->|no| T2
    A1 -->|yes| O3 --> C1 --> O1
    C1 -.-> T2
```

## Pages After the Change

The count stays at 8 pages plus login.

| Page | Route | Roles | Change |
|------|-------|-------|--------|
| Assignments | `/assignments` | inspector (own week, **new home**), admin (whole team) | **New** - takes the Inbox slot |
| Lifts | `/lifts` | inspector, admin | No longer the inspector home. Kept for search and ad-hoc checks |
| Inspection checklist | `/inspections/:id` | inspector | Official items. Shows "Assigned this week" when relevant |
| Inspection history and report | `/inspections` | inspector, admin | Unchanged |
| Defects | `/defects` | inspector, admin | Adds "Export for lift company" |
| Defect detail | `/defects/:id` | inspector, admin | Contractor panel replaced by "Record lift company's fix". Verify stays |
| Overview | `/overview` | admin (home) | Adds assigned / done / outstanding for the week |
| Admin | `/admin` | admin | Users tab drops contractor accounts |
| ~~Inbox~~ | ~~`/inbox`~~ | ~~contractor~~ | **Removed** |

---

## Roles

| Role | Before | After |
|------|--------|-------|
| `inspector` | EMS property officer | Lift officer: works through their weekly list |
| `admin` | EMS officer or manager: records, follow-up | **Team lead / lift manager:** assigns weekly checks, watches progress, plus the existing record and import work |
| `contractor` | Lift company user | Removed from the app |
| `member` | Self sign-up, no workflow role | Unchanged (flag 2 still open) |

Recommendation: reuse `admin` for the team lead instead of adding a `team_lead` role. A new role touches four shared files (see AGENTS.md "Roles"), and in a team of about 5 officers the team lead and the records admin are likely the same person. Add `team_lead` only if the lift manager says they are different people.

---

## Code Changes per Owner (not done yet)

The ownership changes below are a proposal for the team to agree on. Jerald's contractor slice mostly disappears, so F09 balances the load.

| Owner | Change |
|-------|--------|
| **Kwan** | Remove `contractor` from `ROLE_HOMES` and `ROLE_META`, the Users tab and the seed logins. Set the inspector home to `/assignments`. Swap the `/inbox` nav entry for `/assignments` in `routes.js` and `App.jsx`. Seed demo assignments, including one carried-over row. ~~Load the official checklist into the seed~~ (done). Update the prototype demo accounts in `frontend/src/prototype/`. |
| **Kandha** | The official checklist is in the seed (still 25 items in 3 sections, so "All Pass per section" stays). Before anyone re-seeds the shared database, make the inspection detail also list retired items the inspection answered ([ems-drive-review.md](ems-drive-review.md#what-changed-in-code)). On submit, call `assignmentService.markDone(liftId, inspectorId, inspectionId)` in the same transaction as `createFromInspection`. Show "Assigned this week" on the checklist header. |
| **Si Qi** | Change `TRANSITIONS` to the [proposed workflow](#proposed-defect-workflow) and add a migration mapping `acknowledged` / `in_progress` to `open`. Remove contractor checks from `GET /api/defects/:id` and `/history`. Add "Export for lift company" (per-company PDF or CSV). Add assignment counts to Overview from `assignmentService.getWeekSummary()`. |
| **Jerald** | Remove `pages/contractor/InboxPage.jsx`, `ContractorDefectView.jsx` and the contractor-only routes (`/api/inbox`, `acknowledge`). Re-role `updates` and `signoff` to inspector and admin ("Record lift company's fix"). Keep verify, PhotoUpload and `attachmentService`. **Proposed new scope: F09** - `assignments` table, `assignmentService` (`assign`, `markDone`, `rollOver`, `getWeekSummary`), `/api/assignments` routes and the `/assignments` page. The scan feature (F05.7, P2) can instead scan the paper checklist or the lift company's signed service report. |
| **Group** | Update `tests/shared/skeletonRoutes.test.js` for the removed and added routes. Re-run the whole loop on a phone: assign, check, defect, record fix, verify, close, then a missed lift carrying over. |

---

## Questions Still Open

Ask these in the EMS WhatsApp group. Attach screenshots where you can.

1. **Due dates:** set by severity, or by each lift company's contract? What are the day counts? (Asked at 10:12, not answered. The official form says defects are cleared within 2 weeks - confirm whether that applies to every defect.)
2. ~~**Official checklist:** please send the A4 form.~~ Found in the EMS Drive ("Digitising Lift Servicing.pdf", pages 4-5). Questions about the form's other fields are in [ems-drive-review.md](ems-drive-review.md#questions-for-daniel-ems-whatsapp-group).
3. **Sending defects to the lift company:** how is it done today (email, a form)? Is a per-company PDF or CSV export enough?
4. **Recording the fix:** how does the lift company report that a defect is fixed (service report, photo, phone call)? Must an officer re-check on site before closing, and is that the same officer or anyone?
5. **Assigning:** by block or by individual lift? Which day does the week start and end? Does every lift need a spot-check after every monthly servicing?
6. **Remarks:** free text, or a fixed list of reasons (no access, lift under maintenance, ran out of time)?
7. **Alerts:** is an in-app alert enough, or do officers and team leads need email or phone notifications?
8. **Team lead:** is the team lead the same person who maintains the lift records? Does the team lead also do inspections?
9. **Scope:** one town council or several? Should a team lead see only their own team?
10. **Still open from before:** mobile signal in motor rooms (offline need), and a sample Excel file for bulk lift import.

---

## Next Steps

| # | Action | Who |
|---|--------|-----|
| 1 | Join the EMS WhatsApp group (link via Faris) | Everyone |
| 2 | ~~Get the official A4 checklist from Faris, Joel or Cherry~~ Done - found in the EMS Drive and loaded into the seed | Kwan |
| 3 | Post questions 1-9 above in the WhatsApp group | Kwan |
| 4 | Team agrees on the ownership change and the proposed defect workflow before anyone changes code | Group |
| 5 | Each owner makes their code changes from the table above on their own branch | Each owner |
| 6 | After each wave, post screenshots of the changed pages to the WhatsApp group | Page owner |

---

## Docs Updated With This Report

- [ems-drive-review.md](ems-drive-review.md) - the official checklist and the other gaps found in the EMS Drive (added later, 1 Dec 2026)
- [problem-statement.md](problem-statement.md) - users, workflows, risks, scope and success criteria
- [feature_list.md](feature_list.md) - new F09, F03 re-scoped, F01.3 official checklist
- [feature-dependencies.md](feature-dependencies.md) - open questions ticked, new review rows and a team flag
- [workflow-diagram.md](workflow-diagram.md), [screens.md](screens.md) - notice that a change is pending (diagrams are redrawn once the team agrees)
