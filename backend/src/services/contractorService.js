// Owner: Kwan - the contractor (lift company) register (F04.2, F04.4). No req/res here;
// controllers/contractorController.js calls these.
const { Op, fn, col, UniqueConstraintError } = require('sequelize')
const sequelize = require('../config')
const { Contractor, Lift } = require('../models')
const { logEvent, describeUpdate } = require('./auditService')
const { appError } = require('../utils')

// Fields named in an audit note when a contractor is updated (F07.3)
const AUDIT_FIELDS = { name: 'Name', contactName: 'Contact person', contactEmail: 'Contact email', contactPhone: 'Contact phone' }

function toApi(contractor, liftCount = 0) {
  return {
    id: contractor.id,
    name: contractor.name,
    contactName: contractor.contactName ?? null,
    contactEmail: contractor.contactEmail ?? null,
    contactPhone: contractor.contactPhone ?? null,
    isActive: contractor.isActive,
    liftCount,   // active lifts it maintains
  }
}

// contractor id -> number of active lifts
async function activeLiftCounts(contractorIds) {
  if (contractorIds.length === 0) return new Map()
  const rows = await Lift.findAll({
    where: { contractorId: contractorIds, isActive: true },
    attributes: [[col('contractor_id'), 'contractorId'], [fn('COUNT', col('id')), 'count']],
    group: [col('contractor_id')],
    raw: true,
  })
  return new Map(rows.map((r) => [r.contractorId, Number(r.count)]))
}

const notFound = () => appError(404, 'NOT_FOUND', 'That contractor is not in the register.')
const duplicate = (name) => appError(409, 'DUPLICATE_CONTRACTOR', `${name} is already in the register.`)

async function listContractors() {
  const contractors = await Contractor.findAll({ order: [['name', 'ASC']] })
  const counts = await activeLiftCounts(contractors.map((c) => c.id))
  return contractors.map((c) => toApi(c, counts.get(c.id) ?? 0))
}

// One contractor with the lifts it maintains (active ones first, then by code).
async function getContractor(id) {
  const contractor = await Contractor.findByPk(id)
  if (!contractor) throw notFound()
  const lifts = await Lift.findAll({
    where: { contractorId: id },
    attributes: ['id', 'liftCode', 'block', 'label', 'street', 'town', 'postalCode', 'isActive'],
    order: [['isActive', 'DESC'], ['liftCode', 'ASC']],
  })
  return {
    ...toApi(contractor, lifts.filter((l) => l.isActive).length),
    lifts: lifts.map((l) => l.get({ plain: true })),
  }
}

// Names are unique ignoring case ("Apex Lifts" and "apex lifts" are the same company),
// which the import also relies on when it matches the contractor column.
async function assertNameFree(name, exceptId) {
  const clash = await Contractor.findOne({ where: { name: { [Op.iLike]: name.replace(/[\\%_]/g, (c) => `\\${c}`) } }, attributes: ['id', 'name'] })
  if (clash && clash.id !== exceptId) throw duplicate(clash.name)
}

// `actor` is req.user - who is recorded in the audit log. Each save and its audit entry
// are one transaction.
async function createContractor(values, actor) {
  await assertNameFree(values.name)
  const contractor = await sequelize.transaction(async (transaction) => {
    const saved = await Contractor.create(values, { transaction }).catch((err) => {
      if (err instanceof UniqueConstraintError) throw duplicate(values.name)
      throw err
    })
    await logEvent({ actorId: actor?.sub, action: 'created', recordType: 'contractor', recordId: saved.id, recordLabel: saved.name }, { transaction })
    return saved
  })
  return toApi(contractor, 0)
}

async function updateContractor(id, changes, actor) {
  const contractor = await Contractor.findByPk(id)
  if (!contractor) throw notFound()
  if (changes.name !== undefined) await assertNameFree(changes.name, contractor.id)

  const counts = await activeLiftCounts([contractor.id])
  const activeLifts = counts.get(contractor.id) ?? 0
  // A deactivated contractor must not be left responsible for lifts still in service
  if (changes.isActive === false && contractor.isActive && activeLifts > 0) {
    throw appError(409, 'CONTRACTOR_HAS_LIFTS',
      `${contractor.name} still maintains ${activeLifts} active lift${activeLifts === 1 ? '' : 's'}. Move them to another contractor first.`)
  }
  const before = contractor.get({ plain: true })
  await sequelize.transaction(async (transaction) => {
    await contractor.update(changes, { transaction }).catch((err) => {
      if (err instanceof UniqueConstraintError) throw duplicate(changes.name)
      throw err
    })
    const event = describeUpdate(before, changes, AUDIT_FIELDS)
    if (event) {
      await logEvent({ actorId: actor?.sub, ...event, recordType: 'contractor', recordId: contractor.id, recordLabel: contractor.name }, { transaction })
    }
  })
  return toApi(contractor, activeLifts)
}

module.exports = { listContractors, getContractor, createContractor, updateContractor }
