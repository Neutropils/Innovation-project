# Backend Test Cases - Kwan

Official EMS spot-check checklist in the seed (`backend/src/seed.js`, source: [design/ems-drive-review.md](../../../design/ems-drive-review.md)).

| # | Test File | What is Tested | Expected Outcome |
|---|-----------|---------------|-----------------|
| 1 | officialChecklist.test.js | Seed checklist codes and sections | A1-A9 Motor room, B1-B8 Lift car, C1-C8 Hoistway and lift pit, in form order |
| 2 | officialChecklist.test.js | Seed checklist wording | Sample items match the form word for word; every description fits the 255-character column |
| 3 | officialChecklist.test.js | Demo defects | Every demo defect fails an item that is on the form |
| 4 | officialChecklist.test.js | Frontend prototype checklist | `CHECKLIST_ROWS` in `frontend/src/prototype/inspectionRecords.js` is identical to the seed list |
| 5 | officialChecklist.test.js | `seedChecklist()` on an empty table | All 25 items created, active, sort order 1-25 |
| 6 | officialChecklist.test.js | `seedChecklist()` with an out-of-date item | Its section, wording, order and active flag are updated to the form |
| 7 | officialChecklist.test.js | `seedChecklist()` retiring old items | One update sets `isActive = false` on active items not on the form; nothing is deleted |
