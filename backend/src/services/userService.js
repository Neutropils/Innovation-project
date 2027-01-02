const crypto = require('crypto')
const bcrypt = require('bcryptjs')
const { UniqueConstraintError } = require('sequelize')
const sequelize = require('../config')
const { User, Contractor, ROLES } = require('../models')
const { logEvent, describeUpdate } = require('./auditService')
const { revokeSessions } = require('./sessionService')
const { appError } = require('../utils')

const BCRYPT_ROUNDS = 12

// Readable random password: 4 groups of 4 characters without look-alikes (0/O, 1/l/I).
function generatePassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const bytes = crypto.randomBytes(16)
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
  return chars.match(/.{4}/g).join('-')
}

function toPublic(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role, isActive: user.isActive }
}

// Creates an account, or with { reset: true } updates the name/role/password of an existing one.
// Used by the db:create-user script and the seed. `contractorId` is the lift company of a
// contractor account: required for that role and cleared for every other (F07.5 - the database
// refuses a contractor with no company, or anyone else with one).
async function createOrResetUser({ name, email, role, password, reset = false, contractorId = null }) {
  if (!ROLES.includes(role)) {
    const err = new Error(`Role must be one of: ${ROLES.join(', ')}`)
    err.status = 422
    throw err
  }
  if (password && password.length < 8) {
    const err = new Error('Password must be at least 8 characters')
    err.status = 422
    throw err
  }
  if (role === 'contractor' && !contractorId) {
    const err = new Error('A contractor account belongs to a lift company: add --contractor-id <id of the company>')
    err.status = 422
    throw err
  }
  const company = role === 'contractor' ? Number(contractorId) : null
  const normalisedEmail = email.trim().toLowerCase()
  const plainPassword = password || generatePassword()
  const hash = await bcrypt.hash(plainPassword, BCRYPT_ROUNDS)

  const existing = await User.findOne({ where: { email: normalisedEmail } })
  if (existing && !reset) {
    const err = new Error(`An account for ${normalisedEmail} already exists (use --reset to change it)`)
    err.status = 409
    throw err
  }
  const user = existing
    ? await existing.update({ name, role, contractorId: company, password: hash, isActive: true })
    : await User.create({ name, email: normalisedEmail, role, contractorId: company, password: hash })

  return { user: toPublic(user), password: plainPassword, created: !existing }
}

// ─── User management for the Admin page (F04.3) - owner: Kwan ────────────────

const CONTRACTOR_INCLUDE = { model: Contractor, as: 'contractor', attributes: ['id', 'name'] }

function toApi(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    contractorId: user.contractorId ?? null,
    contractorName: user.contractor?.name ?? null,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt ?? null,
  }
}

const notFound = () => appError(404, 'NOT_FOUND', 'That account no longer exists.')

// Fields named in an audit note when an account is updated (F07.3). The password is never
// listed: the log says an account changed, not its secrets.
const AUDIT_FIELDS = { name: 'Name', email: 'Email', role: 'Role', contractorId: 'Lift company' }

async function contractorNames(ids, transaction) {
  const rows = await Contractor.findAll({ where: { id: ids.filter(Boolean) }, attributes: ['id', 'name'], raw: true, transaction })
  return new Map(rows.map((c) => [c.id, c.name]))
}

async function findUser(id) {
  const user = await User.findByPk(id, { include: [CONTRACTOR_INCLUDE] })
  if (!user) throw notFound()
  return user
}

async function assertEmailFree(email, exceptId) {
  const clash = await User.findOne({ where: { email }, attributes: ['id'] })
  if (clash && clash.id !== exceptId) throw appError(409, 'DUPLICATE_EMAIL', `An account for ${email} already exists.`)
}

// A contractor account must belong to a lift company in the register; every other role has none.
async function contractorFor(role, contractorId) {
  if (role !== 'contractor') return null
  const contractor = contractorId ? await Contractor.findByPk(contractorId, { attributes: ['id'] }) : null
  if (!contractor) throw appError(422, 'CONTRACTOR_REQUIRED', 'Choose the lift company this account belongs to.')
  return contractor.id
}

function rethrowDuplicate(err, email) {
  if (err instanceof UniqueConstraintError) throw appError(409, 'DUPLICATE_EMAIL', `An account for ${email} already exists.`)
  throw err
}

async function listUsers() {
  const users = await User.findAll({ include: [CONTRACTOR_INCLUDE], order: [['name', 'ASC']] })
  return users.map(toApi)
}

// Creates an account with a one-time password. The password is returned once, for the admin to
// pass on privately - it is never stored or shown again.
// `actor` is req.user - who is recorded in the audit log. The account and its audit entry are
// one transaction.
async function createUser({ name, email, role, contractorId, isActive = true }, actor) {
  await assertEmailFree(email)
  const linkedContractor = await contractorFor(role, contractorId)
  const temporaryPassword = generatePassword()
  const password = await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS)
  const user = await sequelize.transaction(async (transaction) => {
    const saved = await User.create({ name, email, role, contractorId: linkedContractor, isActive, password }, { transaction })
      .catch((err) => rethrowDuplicate(err, email))
    const company = linkedContractor ? (await contractorNames([linkedContractor], transaction)).get(linkedContractor) : null
    await logEvent({
      actorId: actor?.sub,
      action: 'created',
      recordType: 'user',
      recordId: saved.id,
      recordLabel: saved.email,
      note: `Role: ${role}${company ? ` (${company})` : ''}`,
    }, { transaction })
    return saved
  })
  return { ...toApi(await findUser(user.id)), temporaryPassword }
}

// `actor` is req.user. Admins cannot deactivate or demote their own account, so there is always
// someone left who can manage the others.
async function updateUser(id, changes, actor) {
  const user = await findUser(id)
  const isSelf = user.id === actor?.sub
  if (isSelf && changes.isActive === false) {
    throw appError(409, 'CANNOT_DEACTIVATE_SELF', 'You can’t deactivate the account you’re signed in with.')
  }
  if (isSelf && changes.role !== undefined && changes.role !== user.role) {
    throw appError(409, 'CANNOT_CHANGE_OWN_ROLE', 'You can’t change the role of the account you’re signed in with.')
  }
  if (changes.email !== undefined && changes.email !== user.email) await assertEmailFree(changes.email, user.id)

  const role = changes.role ?? user.role
  const contractorId = await contractorFor(role, changes.contractorId !== undefined ? changes.contractorId : user.contractorId)
  const { name, email, isActive } = changes
  const values = Object.fromEntries(Object.entries({ name, email, role, contractorId, isActive }).filter(([, v]) => v !== undefined))

  const before = { name: user.name, email: user.email, role: user.role, contractorId: user.contractorId ?? null, isActive: user.isActive }
  await sequelize.transaction(async (transaction) => {
    await user.update(values, { transaction }).catch((err) => rethrowDuplicate(err, values.email ?? user.email))
    const movedCompany = values.contractorId !== before.contractorId
    const names = movedCompany ? await contractorNames([before.contractorId, values.contractorId], transaction) : new Map()
    const event = describeUpdate(before, values, AUDIT_FIELDS, (field, value) => (field === 'contractorId' ? names.get(value) ?? value : value))
    if (event) {
      await logEvent({ actorId: actor?.sub, ...event, recordType: 'user', recordId: user.id, recordLabel: user.email }, { transaction })
    }
  })

  // F07.4: their token still says the old role or company (or that they may sign in at all),
  // so end their sessions now instead of when the token expires. Done after the commit, so a
  // failed save leaves them signed in.
  const lostAccess = (values.isActive === false && before.isActive) || values.role !== before.role || values.contractorId !== before.contractorId
  if (lostAccess) revokeSessions(user.id)

  return toApi(await findUser(user.id))
}

module.exports = { createOrResetUser, generatePassword, BCRYPT_ROUNDS, listUsers, createUser, updateUser }
