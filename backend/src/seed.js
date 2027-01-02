// Loads demo data into the database in DATABASE_URL so every teammate can build their
// part without waiting for anyone else's screens:
//   npm run db:seed
//
// - 3 contractors, 8 lifts, the official EMS 25-item checklist
// - demo logins: an admin, an inspector, and one contractor user per company
// - 6 submitted inspections, each with one defect - one defect in every status, two of them overdue
//
// Safe to run more than once: contractors, lifts and users that already exist are left alone,
// and the demo inspections are only created if none exist yet. Checklist items are kept in step
// with CHECKLIST below, and any item not on it is retired (isActive = false, never deleted).
// Run it AFTER npm run db:migrate. The database is shared, so one person runs it and shares
// the printed passwords privately.
//
// All names, addresses and companies are made up. The checklist is the real EMS form.
require('dotenv').config()
const { Op } = require('sequelize')
const sequelize = require('./config')
const {
  Contractor, Lift, ChecklistItem, User, Inspection, InspectionResult,
  Defect, DefectUpdate, Signoff, DefectEvent,
} = require('./models')
const { createOrResetUser } = require('./services/userService')
const { dueDateFor } = require('./services/defectService')

const SEED_MARKER = '[seed] demo inspection'

const CONTRACTORS = [
  { name: 'Apex Lift Engineering', contactName: 'Daniel Lim', contactEmail: 'ops@apex-lifts.example', contactPhone: '6123 4567' },
  { name: 'Summit Elevators', contactName: 'Priya Nair', contactEmail: 'service@summit.example', contactPhone: '6234 5678' },
  { name: 'Northline Lifts', contactName: 'Marcus Teo', contactEmail: 'help@northline.example', contactPhone: '6345 6789' },
]

// [liftCode, block, street, town, postalCode, contractor index]
const LIFTS = [
  ['LIFT-0427', '512', 'Hougang Avenue 10', 'Hougang', '530512', 0],
  ['LIFT-0428', '512', 'Hougang Avenue 10', 'Hougang', '530512', 0],
  ['LIFT-0311', '208', 'Tampines Street 21', 'Tampines', '520208', 0],
  ['LIFT-0512', '33', 'Bedok North Road', 'Bedok', '460033', 1],
  ['LIFT-0513', '33', 'Bedok North Road', 'Bedok', '460033', 1],
  ['LIFT-0640', '715', 'Yishun Street 71', 'Yishun', '760715', 1],
  ['LIFT-0702', '120', 'Bukit Batok Central', 'Bukit Batok', '650120', 2],
  ['LIFT-0703', '120', 'Bukit Batok Central', 'Bukit Batok', '650120', 2],
]

// The official EMS "Spot-Check on Lift Company Servicing" A4 form (EMS Drive: EM Services Data >
// "EM Problem Statement - Digitising Lift Servicing.pdf", pages 4-5). Codes are the section
// letter and item number printed on the form, so an inspector can match them to the paper.
// Wording follows the form; "&" is written as "and". Abbreviations are the trade terms on the form:
// COB = car operating board, CPI = car position indicator, HPI = hall position indicator,
// ARD = automatic rescue device, EBOPS = emergency battery-operated power supply.
// Keep frontend/src/prototype/inspectionRecords.js CHECKLIST_ROWS identical to this list.
const CHECKLIST = [
  ['Motor room', 'A1', 'Motor room cleanliness - any debris?'],
  ['Motor room', 'A2', 'Cleanliness of traction machine - any leakage?'],
  ['Motor room', 'A3', 'Controller contactors and relays - any humming?'],
  ['Motor room', 'A4', 'Bearings - any abnormal noise?'],
  ['Motor room', 'A5', 'Wire ropes (main rope and governor rope) and sheaves - any wear or red dust?'],
  ['Motor room', 'A6', 'Brake drum and lining - sign of wearing off? Oily?'],
  ['Motor room', 'A7', 'Governor machine - any abnormal noise?'],
  ['Motor room', 'A8', 'Anti-crime device - functioning?'],
  ['Motor room', 'A9', 'ARD and EBOPS - functioning? Replacement date?'],
  ['Lift car', 'B1', 'COB buttons and CPI - functioning?'],
  ['Lift car', 'B2', 'Car fan and grille - any abnormalities?'],
  ['Lift car', 'B3', 'Car lights and diffuser - lighted up and clear?'],
  ['Lift car', 'B4', 'Car door operation - any noise?'],
  ['Lift car', 'B5', 'Door side gaps - less than 10 mm?'],
  ['Lift car', 'B6', 'Sill to sill clearance - less than 35 mm?'],
  ['Lift car', 'B7', 'Safety edge and sensor - functioning?'],
  ['Lift car', 'B8', 'Travelling - any jerkiness?'],
  ['Hoistway and lift pit', 'C1', 'Hall buttons and HPI - functioning?'],
  ['Hoistway and lift pit', 'C2', 'All landing door locks adjustment - any noise?'],
  ['Hoistway and lift pit', 'C3', 'All landing door shoes, tracks and eccentric rollers clearance - any sign of wear and tear?'],
  ['Hoistway and lift pit', 'C4', 'All landing door self-closing devices - self-closing?'],
  ['Hoistway and lift pit', 'C5', 'Levelling at each landing - level?'],
  ['Hoistway and lift pit', 'C6', 'Car top safety and cleanliness - any safety netting?'],
  ['Hoistway and lift pit', 'C7', 'All safety switches - functioning?'],
  ['Hoistway and lift pit', 'C8', 'Lift pit cleanliness - any debris?'],
]

// One demo defect per status, so every screen has something to show.
// [lift index, checklist code, severity, status, description, daysAgo]
const DEMO_DEFECTS = [
  [0, 'B7', 'major', 'open', 'Door sensor does not reopen the doors', 1],
  [3, 'A1', 'minor', 'acknowledged', 'Rubbish and old parts left in the motor room', 2],
  [1, 'A9', 'critical', 'in_progress', 'ARD does not bring the car to the nearest floor during a power cut', 3],   // overdue
  [4, 'C8', 'minor', 'pending_verification', 'Water and rubbish in the lift pit', 6],
  [6, 'C5', 'major', 'closed', 'Car stops about 3 cm below level 5', 12],
  [2, 'A6', 'critical', 'open', 'Brake lining worn past the limit', 5],   // overdue: critical is due after 1 day
]

function daysAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000)
}

async function seedReferenceData() {
  const contractors = []
  for (const c of CONTRACTORS) {
    const [row] = await Contractor.findOrCreate({ where: { name: c.name }, defaults: c })
    contractors.push(row)
  }

  const lifts = []
  for (const [liftCode, block, street, town, postalCode, ci] of LIFTS) {
    const [row] = await Lift.findOrCreate({
      where: { liftCode },
      defaults: { liftCode, block, street, town, postalCode, contractorId: contractors[ci].id },
    })
    lifts.push(row)
  }

  const { items, retired } = await seedChecklist()

  console.log(`Contractors: ${contractors.length}, lifts: ${lifts.length}, checklist items: ${Object.keys(items).length}` +
    (retired ? ` (${retired} old items retired)` : ''))
  return { contractors, lifts, items }
}

// Makes checklist_items match CHECKLIST: creates missing items, brings wording, section and order
// up to date, and retires every other item (for example the old MR-/LC-/HP- placeholder list).
// Retired rows are kept, not deleted, because past inspection results still point at them.
async function seedChecklist() {
  const items = {}
  for (const [i, [section, code, description]] of CHECKLIST.entries()) {
    const values = { section, description, sortOrder: i + 1, isActive: true }
    const [row] = await ChecklistItem.findOrCreate({ where: { code }, defaults: { code, ...values } })
    await row.update(values)   // no-op when nothing changed
    items[code] = row
  }
  const [retired] = await ChecklistItem.update(
    { isActive: false },
    { where: { code: { [Op.notIn]: CHECKLIST.map(([, code]) => code) }, isActive: true } },
  )
  return { items, retired }
}

async function seedUsers(contractors) {
  const accounts = [
    { name: 'Demo Admin', email: 'admin.demo@example.com', role: 'admin' },
    { name: 'Demo Inspector', email: 'inspector.demo@example.com', role: 'inspector' },
    ...contractors.map((c, i) => ({
      name: `${c.name} (demo)`,
      email: `contractor${i + 1}.demo@example.com`,
      role: 'contractor',
      contractorId: c.id,
    })),
  ]

  const users = {}
  for (const { contractorId, ...account } of accounts) {
    let user = await User.findOne({ where: { email: account.email } })
    if (!user) {
      // The company is set as the account is created: the database refuses a contractor without one
      const result = await createOrResetUser({ ...account, contractorId })
      console.log(`Created ${account.role.padEnd(10)} ${account.email}  password: ${result.password}`)
      user = await User.findOne({ where: { email: account.email } })
    }
    if (contractorId && user.contractorId !== contractorId) await user.update({ contractorId })
    users[account.email] = user
  }
  return users
}

async function seedDemoInspections({ lifts, items }, users) {
  if (await Inspection.count({ where: { remarks: SEED_MARKER } })) {
    console.log('Demo inspections already exist - skipped.')
    return
  }
  const inspector = users['inspector.demo@example.com']
  const contractorUser = (contractorId) => Object.values(users).find((u) => u.contractorId === contractorId)

  await sequelize.transaction(async (transaction) => {
    for (const [liftIndex, failedCode, severity, status, description, ago] of DEMO_DEFECTS) {
      const lift = lifts[liftIndex]
      const when = daysAgo(ago)
      const inspection = await Inspection.create({
        liftId: lift.id, inspectorId: inspector.id, status: 'submitted', remarks: SEED_MARKER, submittedAt: when,
      }, { transaction })

      let failedResult
      for (const item of Object.values(items)) {
        const isDefect = item.code === failedCode
        const result = await InspectionResult.create({
          inspectionId: inspection.id,
          checklistItemId: item.id,
          result: isDefect ? 'defect' : 'pass',
          defectDescription: isDefect ? description : null,
          severity: isDefect ? severity : null,
        }, { transaction })
        if (isDefect) failedResult = result
      }

      const defect = await Defect.create({
        inspectionId: inspection.id,
        inspectionResultId: failedResult.id,
        liftId: lift.id,
        contractorId: lift.contractorId,
        description,
        severity,
        status,
        dueDate: dueDateFor(severity, when),
        closedAt: status === 'closed' ? daysAgo(1) : null,
      }, { transaction })

      await DefectEvent.create({ defectId: defect.id, actorId: inspector.id, action: 'created', toStatus: 'open' }, { transaction })
      if (status !== 'open') {
        await DefectEvent.create({
          defectId: defect.id, actorId: null, action: 'status_change', fromStatus: 'open', toStatus: status, note: 'Demo data',
        }, { transaction })
      }

      const contractor = contractorUser(lift.contractorId)
      if (['in_progress', 'pending_verification', 'closed'].includes(status)) {
        await DefectUpdate.create({ defectId: defect.id, userId: contractor.id, note: 'Parts ordered, repair scheduled.' }, { transaction })
      }
      if (['pending_verification', 'closed'].includes(status)) {
        await Signoff.create({
          defectId: defect.id,
          signedBy: contractor.id,
          signedAt: daysAgo(2),
          confirmationText: 'I confirm the repair is complete.',
          verifiedBy: status === 'closed' ? inspector.id : null,
          verifiedAt: status === 'closed' ? daysAgo(1) : null,
          decision: status === 'closed' ? 'approved' : null,
        }, { transaction })
      }
    }
  })
  console.log(`Demo inspections: ${DEMO_DEFECTS.length}, one defect each (every status, two overdue)`)
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set - add it to backend/.env')
  const reference = await seedReferenceData()
  const users = await seedUsers(reference.contractors)
  await seedDemoInspections(reference, users)
  console.log('Seed complete. Passwords are printed only when an account is first created - share them privately, never commit them.')
}

if (require.main === module) {
  main()
    .catch((err) => {
      console.error('Seed failed:', err.message)
      process.exitCode = 1
    })
    .finally(() => sequelize.close())
}

module.exports = { CHECKLIST, CONTRACTORS, LIFTS, DEMO_DEFECTS, seedChecklist }
