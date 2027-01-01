// Owner: Si Qi - the admin Overview counts (F08.1-F08.4). Read only.
//
// `from` / `to` are inclusive Singapore dates. They narrow defects by the day they were raised
// and inspections by the day they were submitted. Leave both out for everything.
const { Op } = require('sequelize')
const { Defect, Contractor, Inspection } = require('../models')
const { isOverdue, dayRange } = require('./defectService')

// The not-closed statuses, in workflow order
const ACTIVE_STATUSES = ['open', 'acknowledged', 'in_progress', 'pending_verification']

const emptyCounts = () => ({
  open: 0,
  overdue: 0,
  byStatus: Object.fromEntries(ACTIVE_STATUSES.map((s) => [s, 0])),
})

async function getOverview({ from, to } = {}) {
  const raised = dayRange(from, to)
  const [defects, contractors, inspections] = await Promise.all([
    Defect.findAll({
      where: { status: { [Op.ne]: 'closed' }, ...(raised && { createdAt: raised }) },
      attributes: ['contractorId', 'status', 'dueDate'],
      raw: true,
    }),
    Contractor.findAll({ attributes: ['id', 'name', 'isActive'], order: [['name', 'ASC']], raw: true }),
    Inspection.count({ where: { status: 'submitted', ...(raised && { submittedAt: raised }) } }),
  ])

  // Overdue is decided by isOverdue(), so the Overview always agrees with the defect list
  const counts = new Map()
  for (const d of defects) {
    if (!counts.has(d.contractorId)) counts.set(d.contractorId, emptyCounts())
    const c = counts.get(d.contractorId)
    c.open += 1
    c.byStatus[d.status] += 1
    if (isOverdue(d)) c.overdue += 1
  }

  return {
    from: from ?? null,
    to: to ?? null,
    open: defects.length,
    overdue: defects.filter((d) => isOverdue(d)).length,
    pendingVerification: defects.filter((d) => d.status === 'pending_verification').length,
    inspections,
    // A deactivated company still shows while it has open defects, so the rows add up to the total
    byContractor: contractors
      .filter((c) => c.isActive || counts.has(c.id))
      .map((c) => ({ contractorId: c.id, name: c.name, ...(counts.get(c.id) ?? emptyCounts()) })),
  }
}

module.exports = { ACTIVE_STATUSES, getOverview }
