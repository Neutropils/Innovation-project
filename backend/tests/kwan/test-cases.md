# Backend Test Cases - Kwan

Lift, contractor and user API (`backend/src/services/liftService.js`, `contractorService.js`, `userService.js`) and the official EMS checklist in the seed (`backend/src/seed.js`).

## Lift, contractor and user API

| # | Test File | What is Tested | Expected Outcome |
|---|-----------|---------------|-----------------|
| 1 | registerRoutes.test.js | Every lift, contractor and user endpoint without a token | 401 |
| 2 | registerRoutes.test.js | Each endpoint with a role it does not allow | 403 |
| 3 | registerRoutes.test.js | Each endpoint with an allowed role | Built (not 501) |
| 4 | registerRoutes.test.js | List lifts with `?q=` | 200, search passed to the service |
| 5 | registerRoutes.test.js | Create a lift from form values | 201; code upper-cased, blank town stored as null, contractor id as a number, unknown fields dropped |
| 6 | registerRoutes.test.js | Lift with a bad code, blank street, no contractor | 422 `VALIDATION_ERROR` listing every problem; service not called |
| 7 | registerRoutes.test.js | Postal code that is not 6 digits | 422 |
| 8 | registerRoutes.test.js | Duplicate lift code from the service | 409 `DUPLICATE_LIFT_CODE` passed through |
| 9 | registerRoutes.test.js | PATCH with one field; PATCH blanking a required field | Only that field sent to the service; blank refused with 422 |
| 10 | registerRoutes.test.js | Unknown lift id; id that is not a number | 404; service not called for the bad id |
| 11 | registerRoutes.test.js | Lift export | CSV with a dated attachment filename |
| 12 | registerRoutes.test.js | Import with no `dryRun`; import with no file | Dry run by default; 422 without a file |
| 13 | registerRoutes.test.js | Import over 100 KB | Accepted (body limit raised to 1 MB) |
| 14 | registerRoutes.test.js | Unexpected service error | Plain 500 `INTERNAL_ERROR`, no details leaked |
| 15 | registerRoutes.test.js | Create a contractor with blank contact boxes; bad email and phone | Blanks stored as null; 422 naming both problems |
| 16 | registerRoutes.test.js | Deactivating a contractor that has lifts; unknown contractor | 409 `CONTRACTOR_HAS_LIFTS`; 404 |
| 17 | registerRoutes.test.js | Create a user | 201 with `temporaryPassword`; email lower-cased |
| 18 | registerRoutes.test.js | User with role member and a bad email | 422 |
| 19 | registerRoutes.test.js | Admin deactivating themselves; non-numeric user id | Signed-in user passed to the service, 409 passed through; 404 |
| 20 | liftImport.test.js | CSV reader | Quoted cells, doubled quotes, CRLF, BOM and blank lines handled |
| 21 | liftImport.test.js | Clean rows; rows needing tidying | Ready with contractor id; lift code and block fixed, each fix listed |
| 22 | liftImport.test.js | Missing street, bad code, unknown or inactive contractor, existing lift, bad postal code, over-long block | Row rejected with a plain reason |
| 23 | liftImport.test.js | Same code twice in one file | Second row rejected, naming the first |
| 24 | liftImport.test.js | Empty file, headings only, missing columns | Whole file refused with `EMPTY_FILE` / `MISSING_COLUMNS` naming the columns |
| 25 | registerServices.test.js | Lift list | Last check as a Singapore date; open, overdue (via `defectService.isOverdue`) and to-verify counts |
| 26 | registerServices.test.js | Create lift: existing code, unknown or inactive contractor, simultaneous save | 409 / 422 / 409 |
| 27 | registerServices.test.js | Update lift | 404 when unknown; may keep its inactive contractor but not move to one; code clash checked only when the code changes |
| 28 | registerServices.test.js | Lift CSV export | Commas and quotes quoted; cells starting with `=` defused |
| 29 | registerServices.test.js | Import | Dry run saves nothing; real run saves only ready rows in one transaction; bad file 422; race 409 |
| 30 | registerServices.test.js | Contractor list, detail, duplicate name, deactivation | Active lift counts; lifts listed; 409 ignoring case; 409 while it has active lifts, allowed with none |
| 31 | registerServices.test.js | Create user | Password hashed, returned once, never in the response otherwise; contractor id dropped for non-contractors |
| 32 | registerServices.test.js | Duplicate email; contractor account without a company | 409 `DUPLICATE_EMAIL`; 422 `CONTRACTOR_REQUIRED` |
| 33 | registerServices.test.js | Admin edits own account; contractor becomes inspector; name-only change | Deactivate and role change refused; company unlinked; company kept |

## Official EMS checklist in the seed

Source: [design/ems-drive-review.md](../../../design/ems-drive-review.md).

| # | Test File | What is Tested | Expected Outcome |
|---|-----------|---------------|-----------------|
| 34 | officialChecklist.test.js | Seed checklist codes and sections | A1-A9 Motor room, B1-B8 Lift car, C1-C8 Hoistway and lift pit, in form order |
| 35 | officialChecklist.test.js | Seed checklist wording | Sample items match the form word for word; every description fits the 255-character column |
| 36 | officialChecklist.test.js | Demo defects | Every demo defect fails an item that is on the form |
| 37 | officialChecklist.test.js | Frontend prototype checklist | `CHECKLIST_ROWS` in `frontend/src/prototype/inspectionRecords.js` is identical to the seed list |
| 38 | officialChecklist.test.js | `seedChecklist()` on an empty table | All 25 items created, active, sort order 1-25 |
| 39 | officialChecklist.test.js | `seedChecklist()` with an out-of-date item | Its section, wording, order and active flag are updated to the form |
| 40 | officialChecklist.test.js | `seedChecklist()` retiring old items | One update sets `isActive = false` on active items not on the form; nothing is deleted |

## Audit log (F07.3) - auditLog.test.js and registerServices.test.js

| # | Test File | What is Tested | Expected Outcome |
|---|-----------|---------------|-----------------|
| 41 | auditLog.test.js | `logEvent` called the old way (only `defectId`) | Stored as a defect event with `recordId` = the defect, in the caller's transaction |
| 42 | auditLog.test.js | `logEvent` for a lift | `recordType`, `recordId`, `recordLabel` stored; no defect |
| 43 | auditLog.test.js | `logEvent` with no actor | `actorId` null (system action) |
| 44 | auditLog.test.js | Defect event written with `DefectEvent.create()` directly (the seed) | Model hook sets `recordId` to the defect |
| 45 | auditLog.test.js | Unknown record type | Refused by model validation |
| 46 | auditLog.test.js | `describeUpdate` with nothing changed (blank vs null, 1 vs "1") | null - nothing logged |
| 47 | auditLog.test.js | `describeUpdate` with changed fields | "Label: old → new" per field, (blank) for empty; unsent fields ignored |
| 48 | auditLog.test.js | `describeUpdate` with `isActive` changed | Action `deactivated` / `reactivated` |
| 49 | auditLog.test.js | `describeUpdate` with a format function | Company names instead of ids |
| 50 | auditLog.test.js | `listEvents` paging and shape | Newest first, offset from the page, defect code `DEF-000012` and its lift code, actor or null |
| 51 | auditLog.test.js | `listEvents` record type filter | Only that type |
| 52 | auditLog.test.js | `listEvents` from / to | Whole Singapore days (UTC+8 boundaries) |
| 53 | auditLog.test.js | `listEvents` search `DEF-000012` / `def-12` | That defect's events |
| 54 | auditLog.test.js | `listEvents` text search | Record name, note, actor name, and defects on a matching lift |
| 55 | auditLog.test.js | `listEvents` search with `%` and `_` | Searched for literally |
| 56 | auditLog.test.js | `GET /api/audit-events` with no login; as inspector, contractor, member | 401; 403 |
| 57 | auditLog.test.js | `GET /api/audit-events` as admin | Filters trimmed and passed on, unknown ones dropped, paging defaults 1 / 30 |
| 58 | auditLog.test.js | Bad record type, bad date, `to` before `from`, page size over 100 | 422 `VALIDATION_ERROR` naming each problem |
| 59 | registerServices.test.js | Add a lift | Lift and audit row saved in one transaction, with the admin as actor |
| 60 | registerServices.test.js | Duplicate lift code at save | 409 and nothing logged |
| 61 | registerServices.test.js | Deactivate a lift | Action `deactivated` |
| 62 | registerServices.test.js | Move a lift to another contractor and change its street | Note names both companies and both streets |
| 63 | registerServices.test.js | Save a lift without changing anything | Nothing logged |
| 64 | registerServices.test.js | Import dry run | Nothing logged |
| 65 | registerServices.test.js | Saved import | One `imported` entry with the file name, the codes added and the rows skipped |
| 66 | registerServices.test.js | Import of 23 lifts | Note lists 20 codes, then "and 3 more"; no file name -> "CSV file" |
| 67 | registerServices.test.js | Add, rename, deactivate a contractor | `created`; `updated` under the new name with the old one in the note; `deactivated` |
| 68 | registerServices.test.js | Refused contractor deactivation | Nothing logged |
| 69 | registerServices.test.js | Add a contractor account | Note "Role: contractor (Summit Elevators)"; no password or hash anywhere in the entry |
| 70 | registerServices.test.js | Contractor account becomes an inspector | Note names the role and company change |
| 71 | registerServices.test.js | Deactivate an account | Action `deactivated` |

## Data protection (F07.4) - dataProtection.test.js and loginLimiter.test.js

| # | Test File | What is Tested | Expected Outcome |
|---|-----------|---------------|-----------------|
| 72 | dataProtection.test.js | Routing table | More than 30 API routes found, including users and audit events |
| 73 | dataProtection.test.js | Routes without `authenticate` | Only `POST /api/auth/register` and `POST /api/auth/login` |
| 74 | dataProtection.test.js | Roles on every other route | Every route names its roles; none allows `member` |
| 75 | dataProtection.test.js | Valid token | 200 |
| 76 | dataProtection.test.js | Token signed with another secret, expired, altered to claim admin, or unsigned (`alg: none`) | 401 `TOKEN_EXPIRED`; the service is never called |
| 77 | dataProtection.test.js | Signed token | HS256, 8-hour lifetime, claims are only sub, name, email, role, contractorId |
| 78 | dataProtection.test.js | Production with no or a short `JWT_SECRET` | Refuses to sign or check tokens |
| 79 | dataProtection.test.js | Production given a token signed with the shared dev secret | 401 |
| 80 | dataProtection.test.js | Token issued before the account lost access | 401 `SESSION_REVOKED`; a newer token and other people's tokens still work |
| 81 | dataProtection.test.js | Admin deactivates an account, or changes its role | Its sessions end |
| 82 | dataProtection.test.js | Only the name changes, or the save fails | Sessions kept |
| 83 | dataProtection.test.js | Start-up | Deactivated accounts' older tokens refused |
| 84 | dataProtection.test.js | `GET /api/users` when the row has a password hash | Hash not in the response |
| 85 | dataProtection.test.js | Response headers | nosniff, `X-Frame-Options: DENY`, `no-referrer`, no `X-Powered-By`; `/api` answers `Cache-Control: no-store` |
| 86 | dataProtection.test.js | Production | `Strict-Transport-Security` set |
| 87 | dataProtection.test.js | Broken JSON body | 400 `INVALID_JSON`, no parser details |
| 88 | dataProtection.test.js | Database error during login | 500 with a plain message; details only in the server log |
| 89 | loginLimiter.test.js | 5 wrong passwords, then the right one | 429 `TOO_MANY_ATTEMPTS` "Try again in 15 minutes", `Retry-After` header |
| 90 | loginLimiter.test.js | Sign-in while locked | Password not even checked |
| 91 | loginLimiter.test.js | Another email from the same place; same email in other letter case | Other email unaffected; case ignored |
| 92 | loginLimiter.test.js | Successful sign-in | Count starts again |
| 93 | loginLimiter.test.js | 15 minutes later | Allowed again |
| 94 | loginLimiter.test.js | Requests refused for a missing field (422) | Not counted |

## Data integrity (F07.5) - dataIntegrity.test.js

| # | Test File | What is Tested | Expected Outcome |
|---|-----------|---------------|-----------------|
| 95 | dataIntegrity.test.js | Schema: lifts, inspections, inspection results, defects and sign-offs | Every link is a required foreign key to the right table, with RESTRICT (or CASCADE for a record's own parts) |
| 96 | dataIntegrity.test.js | Schema: identifiers | `lift_code`, contractor `name`, checklist `code` and a defect's `inspection_result_id` are unique and required |
| 97 | dataIntegrity.test.js | Schema: answers | One answer per checklist item per inspection |
| 98 | dataIntegrity.test.js | Integrity migration on clean data | Case-insensitive unique company names; CHECK contractor role = has company; CHECKs on audit record types; company and defect deletes become RESTRICT |
| 99 | dataIntegrity.test.js | Integrity migration with rows that break a rule | Stops before any change and lists each record to fix |
| 100 | dataIntegrity.test.js | Integrity migration undo | Old delete rules back; rules and index removed |
| 101 | dataIntegrity.test.js | Database refuses: duplicate, missing link, CHECK rule | 409 `DUPLICATE`, 409 `LINKED_RECORD`, 422 `INTEGRITY_RULE`; no database details in the answer |
| 102 | dataIntegrity.test.js | Other database error | Plain 500 |
| 103 | dataIntegrity.test.js | `createOrResetUser` contractor with no company | 422 naming `--contractor-id`; nothing saved |
| 104 | dataIntegrity.test.js | Contractor with a company; other role given one; reset to another role | Company saved; null for other roles; cleared on reset |
