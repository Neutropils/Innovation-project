# Problem Statement

**Project:** Lift Spot-Check V2 - EM Services (EMS) problem statement 12b
**Event:** Techno Semester Hackathon, NYP School of IT x SCCCI & EM Services, Oct 2026
**Scope:** Proof of Concept, aiming for EMS's **Medium** fidelity level (see section 7)

---

## 1. Client

EM Services is one of Singapore's largest estate and property management companies, a joint venture between HDB and Keppel Land formed in 1988. It manages townships on behalf of Town Councils. Earlier NYP student teams have already built prototypes for EMS, and the 2026 problem statements build on that work.

---

## 2. Core Problem

> **The 12b challenge:** Inspectors need a faster way to run lift spot-checks and follow up on defects. Two earlier student prototypes and feedback from the EMS team are available to build on.

The earlier version of this problem (tracker item **4C.1 Lift Inspection**, EMS owner Daniel Koh) asked to *"digitalise inspection report after monthly lift servicing; automate report to contractor for follow-up"*. Two student prototypes were built. EMS never recorded a fidelity rating or feedback for either, and still asked for a version 2.

Comparing the old scope with the new brief shows what changed:

| 4C.1 (old) | 12b (new) | What it suggests |
|------------|-----------|------------------|
| Digitalise the report after monthly servicing | Inspector-led spot-check | Focus moves from recording the contractor's servicing to EMS checking it |
| Automate a report to the contractor | Defects by lift company, due dates, contractor sign-off | Sending a report was not enough; EMS wants the loop closed and contractors held accountable |
| (not mentioned) | Bulk import/export, fewer pages, mobile-first | Probably usability feedback on both prototypes |

The root failure is that **nothing closes the loop** between an inspector finding a defect and the responsible lift company fixing it. Without that loop there is no deadline, no proof of repair and no record of who signed off.

### What the 12b brief asks for

- An inspector-led checklist, with mass import and export, and fewer pages
- Defects sorted by lift company, with due dates and contractor sign-off
- Mobile-first design

### What the EMS clarification call added

The follow-up call with EMS changed the scope. Full notes: [ems-clarification-call.md](ems-clarification-call.md).

- **Contractors do not use the system.** It is for EMS staff only. "Contractor sign-off" is now a record that EMS staff enter for the lift company, and an inspector still verifies it.
- **The work starts from a weekly assignment.** The team lead gives each officer a list of blocks or lifts to check by the end of the week. Today this is done by email and paper.
- **Missed checks must not be forgotten.** The system alerts the officer about outstanding lifts, asks for a remark and carries them into next week automatically.
- **EMS mandates an official A4 checklist.** We must use it instead of our own. The form in the EMS Drive has 25 items in 3 sections (motor room, lift car, hoistway and lift pit) and is now in the seed.

### What the EMS Drive added

Full review: [ems-drive-review.md](ems-drive-review.md).

- **Defects are cleared within 2 weeks** (note on the official form and in the 12b owner's workflow).
- **Fit with Microsoft** is the main barrier to adoption; the logic of the earlier prototypes was fine. We need a credible path to Excel, SharePoint and Power Automate.
- **Evidence of the quality of the check**, not just a tick: photos and an audit trail.
- **Lift records are kept for up to 5 years**, downloaded as a file every year.
- The paper form also records the servicing date, remarks on any item, the ARD and EBOPS replacement date, and who rectified each defect and when.

---

## 3. What the Earlier Prototypes Taught Us

We tested both deployed prototypes on 28 Oct 2026, every role, at desktop width and at phone width (390px). Neither covers the brief on its own.

| 12b requirement | Prototype 1 (Lift Servicing Digitisation) | Prototype 2 (EM Services) |
|-----------------|-------------------------------------------|---------------------------|
| Inspector-led checklist | Weak: 8 generic items set by dropdown, defaulting to "N/A" | Strong: 25 real items in 3 sections on one page |
| Bulk import/export | Export only | CSV import and export (what it imports is unclear) |
| Fewer pages | 4-step flow plus popups | One-page checklist, but about 13 pages app-wide |
| Defects by lift company, due dates | Partial | Strong |
| Contractor sign-off | Missing - staff record fixes themselves | Strong: proof upload, e-sign, inspector verifies |
| Mobile-first | Desktop tables | Works on a phone |

**Prototype 1** stays focused on lifts but is slow: inspector name and contractor are typed by hand, each defect is a second form that retypes the lift, and its demo data is messy (for example "Blk Blk 5 Hougang" and mixed lift code formats).

**Prototype 2** has the right workflow but grew into a general estate-issues platform: resident complaints, AI risk alerts, photo crack detection, Mandarin translation and cost analytics. Its numbers also contradict each other ("0 reports in 30 days" next to "90 overdue jobs").

**Our position:** Version 2 combines Prototype 1's focus on lifts with Prototype 2's checklist and sign-off loop, on far fewer screens - 8 pages plus login (see [screens.md](screens.md)).

---

## 4. User Roles

These map to the roles in `backend/src/models/User.js`.

Only EMS staff use the app. A town council's lift department has a team of about 5 officers led by a team leader (EMS clarification call).

### Inspector (`inspector`) - EMS lift officer
- Is given a weekly list of blocks or lifts to check by the team lead. Runs the spot-checks on site after the lift company's servicing, on a phone, often in motor rooms and lift pits.
- Today they write on paper, scan it and email it back. Lifts they could not get to are easily forgotten when next week's list arrives.
- **Primary need:** See this week's lifts, mark each checklist item Pass or Defect on one page, attach photos and submit. Give a remark for any lift they could not check. Later, verify the lift company's repair.

### Team lead / EMS admin (`admin`)
- Assigns each officer their weekly lifts and checks whether the staff finished them.
- Maintains the lift and lift company records, sends defects to the lift companies and follows up on late repairs.
- **Primary need:** Assign checks, see assigned / done / outstanding per officer, bulk import lift data, see defects grouped by lift company with an overdue flag, and export for reporting.

### Lift company (no account)
- Fixes defects on the lifts it maintains, but **does not log in**. EMS sends it the defect list and records its reported fix in the app.
- The `contractor` role and contractor inbox from the first design are removed (see [ems-clarification-call.md](ems-clarification-call.md#what-to-remove-or-re-scope)).

The `member` role is the default for self sign-up and has no part in the spot-check workflow (see flag 2 in [feature-dependencies.md](feature-dependencies.md#flags-for-team-discussion)).

---

## 5. End-to-End Workflows

The full diagram with owners is in [workflow-diagram.md](workflow-diagram.md). Workflows 0 and B below follow the EMS clarification call. The diagrams in workflow-diagram.md are redrawn once the team agrees on the change.

### Workflow 0 - Weekly assignment and carry-forward (Team lead -> Inspector)

```
Team lead assigns lifts or whole blocks to each officer for the week, with a due date
  -> Officer sees them on My week, with done and outstanding status
  -> Submitting an inspection for an assigned lift marks it done
  -> Near or after the due date, outstanding lifts raise an alert
  -> Officer enters a remark for each lift they could not check
  -> System carries the missed lifts into next week, with the remark kept
  -> Team lead sees assigned / done / outstanding per officer and exports the record
```

### Workflow A - Spot-check (Inspector)

```
Inspector opens an assigned lift (or searches for a lift by ID, block or street)
  -> Lift details and its contractor fill in from the lift register
  -> Inspector marks each checklist item Pass or Defect (or All Pass per section)
  -> For each Defect: description, location, severity and photos
  -> Inspector submits (or saves a draft and finishes later)
  -> System records inspector ID and timestamp and gives the inspection a unique ID
```

### Workflow B - Rectification and verification (EMS records, lift company fixes outside the app)

```
System creates one defect per failed item
  -> Defect is linked to the lift's company with a due date                          [Open]
  -> EMS exports the defect list for that lift company and sends it (email, as today)
  -> EMS staff add notes as the lift company replies                                 [Open]
  -> Lift company reports the fix; EMS records it with the company's report or photo [Pending verification]
  -> Inspector approves -> defect closes                                             [Closed]
     or rejects with a reason -> back to open                                        [Open]
```

### Workflow C - Oversight and data (EMS admin)

```
Admin bulk imports lifts and contractors from a CSV or Excel template
  -> Import summary shows accepted and rejected rows with reasons
  -> Admin views defects grouped by contractor, filtered by status, severity and overdue
  -> Admin exports inspections and defects for reporting
  -> Overview shows open, overdue and completed-inspection counts
```

---

## 6. Highest-Risk and Most Complex Areas

### 6.1 - Defect Status Loop (High Complexity)
The whole value of 12b is the closed loop. Status changes come from three roles, and a contractor's sign-off must never close a defect on its own. If any page updates `defects.status` directly, the loop can be broken silently. All changes go through one transition service with tests for every allowed and forbidden move.

### 6.2 - Mobile Use on Site (High Risk)
Inspectors work in motor rooms and pits, on phones, possibly with weak signal. Every core page must work at 390px with no sideways scrolling and touch-sized buttons. Offline drafts are costly, so they stay P2 until EMS confirms they are needed.

### 6.3 - Bulk Import Data Quality (Medium-High Risk)
Prototype 1's demo data shows what real lift data can look like: duplicate words, mixed lift code formats, lifts given unit numbers. The import must reject duplicates and missing fields with a clear reason per row, rather than loading bad records that every other feature then depends on.

### 6.4 - Scope Creep (Medium Risk)
Prototype 2 shows how a lift app turns into a 13-page estate platform. "Fewer pages" is a requirement, not a preference. AI features and analytics dashboards stay out unless EMS asks for them.

### 6.5 - Carry-Forward Correctness (Medium-High Complexity)
The point of the weekly assignments is that no lift is forgotten. When outstanding lifts move into next week, none may be dropped or duplicated, the remark must stay with the lift, and the record must show which week it was first assigned. We have no background job, so carry-forward runs as one idempotent service call with a unique index on (lift, inspector, week). It needs tests for a missed lift, a lift carried over twice, and two requests running at once.

*Removed:* "Contractor data isolation" - contractors no longer have accounts (EMS clarification call).

---

## 7. Fidelity Target

EMS rates prototypes on three levels:

| Level | Meaning |
|-------|---------|
| Low | Concept only, not connected to real data |
| **Medium (our target)** | Proof of concept, partly integrated and tested on masked or sample data |
| High | Pilot-ready, fully integrated with IEMS, TCMS and D365 |

---

## 8. Out of Scope for the PoC

- **Integration with IEMS, TCMS and D365** - this is what separates High fidelity from Medium.
- **Resident-facing features** - registration, complaints, notifications to residents and emergency contacts (Prototype 2 had these; 12b does not ask for them).
- **AI risk alerts, photo crack detection, translation and cost analytics** - same reason.
- **Scheduling the contractor's monthly servicing** - 12b moved the focus from the contractor's servicing (4C.1) to EMS's spot-checks. (Scheduling EMS's own weekly spot-checks *is* in scope - see Workflow 0.)
- **Contractor accounts** - EMS confirmed lift companies will not use the system.
- **Email or push notifications** - P2. In-app alerts cover outstanding checks first.

To confirm with EMS: offline use, scanning paper forms into the system, and whether the form's 2-week deadline applies to every defect. The questions the clarification call raised are in [ems-clarification-call.md](ems-clarification-call.md#questions-still-open). These are listed as open questions in [feature-dependencies.md](feature-dependencies.md#open-questions-for-ems).

---

## 9. Success Criteria

12b gives no numeric targets, so these come from the acceptance criteria in our feature list.

| Criterion | Target |
|-----------|--------|
| Pages in the app | 8 plus login, against about 13 in Prototype 2 |
| A spot-check on a phone | One page, usable at 390px with no sideways scrolling |
| Retyped data per inspection | None - lift, contractor and inspector fill in from records |
| Defects without a contractor and due date | 0 - assigned automatically on submit |
| Defects closed without inspector approval | 0 - enforced by the status rules |
| Assigned lifts lost between weeks | 0 - every missed lift is carried over with its remark |
| Team lead can answer "how many done, how many left?" | One screen, per officer, for any week |
| Checklist items | Match the official EMS A4 form (25 items, A1-C8) |
| Bulk import | Every rejected row reported with a reason |
| EMS fidelity rating | Medium |

---

## Sources

- `12_EM_Services_EMS.pdf` - EMS problem statements, Techno Semester Hackathon, Oct 2026
- `EMS_NYP_PS_Prototype_Tracker.xlsx` - joint NYP-EMS prototype tracker (item 4C.1)
- `Lift_SpotCheck_V2_Prototype_Review.docx` - our review of both earlier prototypes, 28 Oct 2026
- `IT Innovation Features.docx` - our feature list F01-F08 with acceptance criteria
- EMS Drive: `EM Problem Statement - Digitising Lift Servicing.pdf` (Daniel Koh, 10 Jun 2026, with the official A4 form), `EM_Services_Briefing_for_Students (Additional Context).pdf`, `EMS_Event_Transcript_6_Nov_2026.txt` and the shared Q&A doc - see [ems-drive-review.md](ems-drive-review.md)
