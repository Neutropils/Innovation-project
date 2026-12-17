# EMS Drive Review - Official Checklist and Missing Requirements

**Lift Spot-Check V2 (EMS problem statement 12b)**
Review of the shared EMS Drive folder ("12. EM Services") against our design docs, 1 Dec 2026. It follows the [EMS clarification call](ems-clarification-call.md) and corrects one thing that call got wrong: the official checklist is **25 items**, not "only a few".

> **Status:** the official checklist is now in the code (seed and prototype). Everything else below is a gap list for the team to agree on. Nothing outside the checklist has changed in code.

---

## Sources Reviewed

| File (Drive) | What it is | Useful for 12b |
|--------------|------------|----------------|
| `12_EM_Services_EMS.pdf` | The nine EMS problem statements | The 12b brief (already in [problem-statement.md](problem-statement.md)) |
| `EM_Services_Briefing_for_Students (Additional Context).pdf` | NYP briefing on EMS: what they track and how they judge solutions | Lift records kept **up to 5 years**; Microsoft fit; structured input over free text |
| `EMS_Event_Transcript_6_Nov_2026.txt` | Kickoff event transcript, 12b section from 00:15:15 | Microsoft fit; **quality of the check** (photo evidence, audit trail); repeated faults feed the contractor evaluation |
| `QNA during client meeting` (Google Doc) | Shared Q&A doc; section "12B: Lift Inspection Spot-Check, Version 2" holds EMS's answers | Same points as the transcript. Our own PS 12b questions are in the doc, unanswered |
| `EM Services Data/EM Problem Statement - Digitising Lift Servicing.pdf` | Daniel Koh's deck, 10 Jun 2026 (our 12b owner) | Current workflow, design considerations and, on pages 4-5, **two filled-in scans of the official A4 form** |
| `Archive/` | Last semester's material (prototype tracker, older transcript) | Not reviewed again here; the tracker is already a source in problem-statement.md |

---

## The Official Checklist

Title on the form: **"Spot-Check on Lift Company Servicing"**. Each item has a ✓ / X box and a Remarks column.

Codes are the section letter and item number printed on the form, so an inspector can match the app to the paper. "&" on the form is written as "and".

| Code | Section | Item |
|------|---------|------|
| A1 | Motor room | Motor room cleanliness - any debris? |
| A2 | Motor room | Cleanliness of traction machine - any leakage? |
| A3 | Motor room | Controller contactors and relays - any humming? |
| A4 | Motor room | Bearings - any abnormal noise? |
| A5 | Motor room | Wire ropes (main rope and governor rope) and sheaves - any wear or red dust? |
| A6 | Motor room | Brake drum and lining - sign of wearing off? Oily? |
| A7 | Motor room | Governor machine - any abnormal noise? |
| A8 | Motor room | Anti-crime device - functioning? |
| A9 | Motor room | ARD and EBOPS - functioning? Replacement date? |
| B1 | Lift car | COB buttons and CPI - functioning? |
| B2 | Lift car | Car fan and grille - any abnormalities? |
| B3 | Lift car | Car lights and diffuser - lighted up and clear? |
| B4 | Lift car | Car door operation - any noise? |
| B5 | Lift car | Door side gaps - less than 10 mm? |
| B6 | Lift car | Sill to sill clearance - less than 35 mm? |
| B7 | Lift car | Safety edge and sensor - functioning? |
| B8 | Lift car | Travelling - any jerkiness? |
| C1 | Hoistway and lift pit | Hall buttons and HPI - functioning? |
| C2 | Hoistway and lift pit | All landing door locks adjustment - any noise? |
| C3 | Hoistway and lift pit | All landing door shoes, tracks and eccentric rollers clearance - any sign of wear and tear? |
| C4 | Hoistway and lift pit | All landing door self-closing devices - self-closing? |
| C5 | Hoistway and lift pit | Levelling at each landing - level? |
| C6 | Hoistway and lift pit | Car top safety and cleanliness - any safety netting? |
| C7 | Hoistway and lift pit | All safety switches - functioning? |
| C8 | Hoistway and lift pit | Lift pit cleanliness - any debris? |

Abbreviations are the trade terms on the form: COB = car operating board, CPI = car position indicator, HPI = hall position indicator, ARD = automatic rescue device, EBOPS = emergency battery-operated power supply. Confirm these with the lift manager before showing them in tooltips.

### How it compares with our old placeholder

The placeholder (from Prototype 2) also had 25 items in 3 sections, but fewer than half matched the form:

| Official items | Count | Codes |
|----------------|-------|-------|
| Close match in the placeholder | 10 | A5, A6, B1, B2, B3, B4, B7, C1, C5, C8 |
| Only partly covered (different check on the same part) | 8 | A2, A3, A4, A7, A9, C2, C4, C7 |
| Not in the placeholder at all | 7 | A1, A8, B5, B6, B8, C3, C6 |

Eight placeholder items are not on the form and are retired: motor room lighting, motor room door and signage, alarm and intercom, emergency light, lift licence notice, buffers, pit lighting and counterweight guard.

### What changed in code

| File | Change |
|------|--------|
| `backend/src/seed.js` | `CHECKLIST` is the official form. New `seedChecklist()` creates missing items, updates wording, section and order, and **retires** every other item (`is_active = false`, never deleted). Demo defects point at official codes |
| `frontend/src/prototype/inspectionRecords.js` | Same 25 items. Demo defects mapped to official codes |
| `frontend/src/prototype/mockData.js` | Seven demo defect descriptions reworded so each fits an item on the form |
| `frontend/src/prototype/defectRecords.js` | Section name "Hoistway and pit" is now "Hoistway and lift pit" |
| `backend/tests/kwan/`, `frontend/tests/kwan/officialChecklist.test.js` | New tests: form codes and order, wording, frontend and seed lists identical, retire-not-delete |

**Before re-running `npm run db:seed` on the shared database:** `inspectionService.formatDetail()` lists only *active* items. Once the old items are retired, inspections already in the database (answered against the old items) show all 25 official items as unanswered, and their defects lose the checklist code. Kandha should first change the detail view to also list retired items that the inspection answered. Until then, hold off on re-seeding.

---

## Form Fields We Don't Capture Yet

The paper form records more than Pass / Defect per item.

| Field on the form | Where | Our model today | Proposal | Owner |
|-------------------|-------|-----------------|----------|-------|
| Town Council | Header | `lifts.town` only (a town is not a town council) | Add `town_council` to lifts and the import template | Kwan |
| Lift Company, Block/Lift, Address | Header | Filled in from the lift record | Already covered | - |
| Remarks on **any** item | Per item | Description only when the item is a Defect | Allow an optional remark on passed items too | Kandha |
| ARD and EBOPS replacement date | A9 | Not stored | A date field on item A9 (or on the lift record) | Kandha / Kwan |
| Servicing date | Footer | Not stored | Date the lift company serviced the lift; spot-checks happen on or after it | Kandha |
| Date of spot check, Checked by | Footer | `submitted_at`, inspector | Covered | - |
| Inspector signature | Footer | Not stored | The login already identifies the inspector; ask EMS if a drawn signature is still needed | Kandha |
| Date of rectification, Rectified by, signature | Footer | Not stored | Add "rectified by" (technician name) and date to "Record lift company's fix" (F03.7) | Jerald |

---

## Other Gaps Found

| # | Finding | Source | In our docs today | Proposal |
|---|---------|--------|-------------------|----------|
| 1 | **Defects must be cleared within 2 weeks** | Form note 2; Daniel's deck, workflow step 5 | Due dates by severity: 1 / 7 / 14 days, "TBC with EMS" | Ask Daniel whether 2 weeks applies to every defect. If so, set all three to 14 days, or keep shorter days for critical as our own safety rule |
| 2 | Spot-checks happen **during or the day after** the lift company's scheduled servicing | Form note 1; Daniel's deck, workflow steps 1-3 | Weekly assignments (F09) have no link to the servicing schedule | Store the servicing date per check; later, let the team lead assign from the monthly servicing schedule |
| 3 | **Fit with Microsoft** is the main adoption barrier; the earlier logic was fine | Transcript 00:15:19-00:15:58; Q&A doc | Not mentioned | Add a "Path to Microsoft" section: Excel exports now, SharePoint / Power Automate (email defects to the lift company) later |
| 4 | The **quality of the check**: was it satisfactory, with photo evidence and an audit trail, not just a tick | Transcript 00:16:07; Q&A doc | Photos are P1 (F01.7); `attachmentService` is a stub | Raise F01.7 to P0; per-item remarks (above) cover "satisfactory" |
| 5 | Photos **limited to 100 KB each**, **no photos on minor issues** | Daniel's deck, page 3 | No size limit; photos allowed on any defect | Compress on the phone before upload; ask whether "no photos on minor" is a rule or just a storage worry |
| 6 | Lift records **kept up to 5 years**; download the records as a file every year | Briefing PDF; Daniel's deck | Nothing on retention | Yearly export (builds on F05.3 / F05.4); note 5-year retention in the data section |
| 7 | **Joint inspection** with the lift company; the technician endorses the clearing of defects | Daniel's deck, workflow step 6 | Verify has no lift company endorsement | Covered by "Rectified by" above, plus "joint inspection" as the verify note |
| 8 | Repeated or unsatisfactory repairs feed the **contractor evaluation report** | Transcript 00:18:05-00:18:48; Q&A doc | Nothing per lift company | P1: per-company counts on Overview (rejected repairs, overdue defects) |
| 9 | **Structured input over free text**; "a lift inspection is not a lift servicing" | Briefing PDF, section 6 | Free-text remarks | Preset reasons for missed checks (F09.5) and common defect descriptions |

### One conflict to settle

Daniel's June deck plans for the lift company to **acknowledge defects on the platform and submit the fix with photos and an e-signature**. The later clarification call said contractors will not use the system. We follow the later call ([ems-clarification-call.md](ems-clarification-call.md)), but Daniel owns 12b, so confirm it with him.

---

## Questions for Daniel (EMS WhatsApp group)

1. The form says defects are cleared within 2 weeks. Is that the deadline for every defect, or do serious ones need a shorter one?
2. Is the spot-check on the servicing day or the day after? Should the app know each lift's servicing date?
3. Must the inspector still sign, or is the login enough? Does the lift technician still sign the rectification part?
4. Your deck has the lift company acknowledging and signing off in the app, but the call said contractors won't use it. Which is right now?
5. Is "no photos on minor issues" a rule, or only about storage? Is 100 KB per photo still the limit?
6. Is "Town Council" on the form different from the town (for example one council covering several towns)?
7. What is the ARD and EBOPS replacement date: a date the inspector reads off a label, or one EMS keeps per lift?
