# Backend Test Cases - Si Qi

Defect list, report, detail, rectification history, reassignment and Overview counts (F02.2-F02.5, F02.8-F02.10, F05.4, F05.6, F08.1-F08.4). Every file mocks the database; the route tests also mock `defectService`, and the service tests mock Kwan's `auditService`, so CI passes without a database.

| # | Test File | What is Tested | Expected Outcome |
|---|-----------|---------------|-----------------|
| 1 | defectRoutes.test.js | Detail, history and assign without a token | 401 |
| 2 | defectRoutes.test.js | Member on detail and history; inspector, contractor and member on assign | 403 FORBIDDEN |
| 3 | defectRoutes.test.js | GET /defects/:id as inspector, admin and contractor | 200 with the service's defect |
| 4 | defectRoutes.test.js | GET /defects/abc | 404 without calling the service |
| 5 | defectRoutes.test.js | Service throws 404 / an unexpected error | 404 passed through / 500 with no internal detail |
| 6 | defectRoutes.test.js | GET /defects/:id/history as a contractor | 200 with the events; the contractor's company is passed to the service |
| 7 | defectRoutes.test.js | PATCH assign with a string id, padded reason and an extra `status` field | Id coerced, reason trimmed, `status` stripped |
| 8 | defectRoutes.test.js | PATCH assign with no contractor, a non-numeric one, no reason, a blank reason or a reason over 500 characters | 422 VALIDATION_ERROR |
| 9 | defectRoutes.test.js | PATCH assign on a closed defect | 409 DEFECT_CLOSED |
| 10 | defectService.test.js | getDefect | DEF-000088, lift code and name, checklist item, contractor name, overdue flag |
| 11 | defectService.test.js | getDefect by the defect's own contractor / another contractor | 200 / 404 |
| 12 | defectService.test.js | getDefect or getHistory for a missing defect | 404 |
| 13 | defectService.test.js | getHistory | Events oldest first with actor id, name and role only; system events have `actor: null` |
| 14 | defectService.test.js | getHistory by another company's contractor | 404, events never read |
| 15 | defectService.test.js | reassign | Locks the row, changes only the contractor, keeps the status, logs `reassigned` with "From A to B. Reason: ..." |
| 16 | defectService.test.js | reassign a closed defect | 409 DEFECT_CLOSED, nothing changed or logged |
| 17 | defectService.test.js | reassign to the same contractor, a missing one or a deactivated one | 422 |
| 18 | defectService.test.js | reassign with an empty, blank or missing reason | 422 before any database work |
| 19 | defectService.test.js | Lift name with a label | "Blk 512 Lift A"; the street is used when there is no label |
| 20 | defectService.test.js | "Defect raised" history entry | Inspection, checklist item, severity, due date; company only while it has not been reassigned |
| 21 | defectRoutes.test.js | List, export and overview: no token; contractor or member; inspector on overview | 401; 403 FORBIDDEN |
| 22 | defectRoutes.test.js | List filters as text, empty or unknown | Converted, ignored, stripped |
| 23 | defectRoutes.test.js | Bad id, status, severity, overdue, date (31 Feb) or a search over 200 characters | 422 VALIDATION_ERROR, service not called |
| 24 | defectRoutes.test.js | GET /defects/export | CSV file named defects-YYYY-MM-DD.csv, same filters as the list |
| 25 | defectRoutes.test.js | GET /overview with dates | Range passed to the service; 422 for a date that does not exist |
| 26 | defectList.test.js | Due date and overdue at 2am in Singapore | Singapore day used, not UTC |
| 27 | defectList.test.js | Each list filter, "active", overdue and raised dates | The right database conditions, both ends of a date range included |
| 28 | defectList.test.js | Search | Every word must match; finds defect, checklist and inspection codes |
| 29 | defectList.test.js | Export | Right columns, filters and search applied, quotes escaped, formulas disarmed |
| 30 | defectList.test.js | Overview counts | Open, overdue, to verify, inspections; company rows add up to the totals |
| 31 | defectList.test.js | Deactivated companies on the Overview | Shown only while they have open defects |
| 32 | defectList.test.js | Overview with dates | Defects by day raised, inspections by day submitted |
