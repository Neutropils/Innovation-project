// F07.5 Data integrity: "Inspections, defects, lifts and sign-offs reference valid records,
// and duplicate identifiers are rejected." No database in CI, so migrations run against a fake
// queryInterface that records what they would do.
const Sequelize = require('sequelize')
const { UniqueConstraintError, ForeignKeyConstraintError, DatabaseError } = Sequelize
const request = require('supertest')
const jwt = require('jsonwebtoken')
const { User } = require('../../src/models')
const liftService = require('../../src/services/liftService')
const { createOrResetUser } = require('../../src/services/userService')
const spotCheckTables = require('../../migrations/20261113000000-create-spot-check-tables')
const integrityRules = require('../../migrations/20270103000000-add-integrity-constraints')

process.env.DEV_JWT_SECRET = process.env.DEV_JWT_SECRET || 'test-secret'
const app = require('../../src')
const asAdmin = { Authorization: `Bearer ${jwt.sign({ sub: 1, name: 'A', email: 'a@ems.example', role: 'admin', contractorId: null }, process.env.DEV_JWT_SECRET)}` }

afterEach(() => jest.restoreAllMocks())

// A stand-in for Sequelize's queryInterface: records every call; `answers` gives the rows a
// SELECT returns, matched by a piece of its SQL.
function fakeQueryInterface(answers = {}) {
  const calls = { tables: {}, columns: {}, constraints: [], sql: [] }
  const qi = {
    createTable: async (table, columns) => { calls.tables[table] = columns },
    addColumn: async (table, column, spec) => { calls.columns[`${table}.${column}`] = spec },
    addIndex: async () => {},
    addConstraint: async (table, spec) => { calls.constraints.push({ table, ...spec }) },
    sequelize: {
      transaction: async (fn) => fn('tx'),
      query: async (sql) => {
        calls.sql.push(sql.replace(/\s+/g, ' ').trim())
        const match = Object.keys(answers).find((piece) => sql.includes(piece))
        return [match ? answers[match] : []]
      },
    },
  }
  return { qi, calls }
}

// ─── The schema: every link is a required foreign key, every identifier unique ──

describe('schema (migration 20261113000000)', () => {
  let tables
  let calls
  beforeAll(async () => {
    const fake = fakeQueryInterface()
    await spotCheckTables.up(fake.qi, Sequelize)
    calls = fake.calls
    tables = calls.tables
  })

  // [table.column, parent table, ON DELETE]: a child can't point at a record that isn't there,
  // and a parent with children can't be deleted (RESTRICT) or takes them with it (CASCADE)
  it.each([
    ['lifts.contractor_id', 'contractors', 'RESTRICT'],
    ['inspections.lift_id', 'lifts', 'RESTRICT'],
    ['inspections.inspector_id', 'users', 'RESTRICT'],
    ['inspection_results.inspection_id', 'inspections', 'CASCADE'],
    ['inspection_results.checklist_item_id', 'checklist_items', 'RESTRICT'],
    ['defects.inspection_id', 'inspections', 'RESTRICT'],
    ['defects.inspection_result_id', 'inspection_results', 'RESTRICT'],
    ['defects.lift_id', 'lifts', 'RESTRICT'],
    ['defects.contractor_id', 'contractors', 'RESTRICT'],
    ['signoffs.defect_id', 'defects', 'CASCADE'],
    ['signoffs.signed_by', 'users', 'RESTRICT'],
  ])('%s must point at an existing %s', (path, parent, onDelete) => {
    const [table, column] = path.split('.')
    expect(tables[table][column]).toMatchObject({ allowNull: false, references: { model: parent, key: 'id' }, onDelete })
  })

  it.each([
    ['lifts', 'lift_code'],
    ['contractors', 'name'],
    ['checklist_items', 'code'],
    ['defects', 'inspection_result_id'], // one defect per failed checklist answer
  ])('%s.%s is a unique identifier', (table, column) => {
    expect(tables[table][column]).toMatchObject({ allowNull: false, unique: true })
  })

  it('allows one answer per checklist item per inspection', () => {
    expect(calls.constraints).toContainEqual(expect.objectContaining({
      table: 'inspection_results', type: 'unique', fields: ['inspection_id', 'checklist_item_id'],
    }))
  })
})

// ─── New rules (migration 20270103000000) ────────────────────────────────────

describe('integrity rules migration', () => {
  it('adds the rules, and makes companies and defects undeletable while records use them', async () => {
    const { qi, calls } = fakeQueryInterface({ 'FROM pg_constraint': [{ name: 'users_contractor_id_fkey' }] })
    await integrityRules.up(qi)
    const sql = calls.sql.join('\n')
    expect(sql).toContain('CREATE UNIQUE INDEX contractors_name_lower_unique ON contractors (LOWER(name))')
    expect(sql).toContain("ALTER TABLE users ADD CONSTRAINT users_contractor_has_company CHECK ((role = 'contractor') = (contractor_id IS NOT NULL))")
    expect(sql).toContain("ALTER TABLE defect_events ADD CONSTRAINT defect_events_known_record_type CHECK (record_type IN ('defect', 'lift', 'contractor', 'user', 'import'))")
    expect(sql).toContain("ALTER TABLE defect_events ADD CONSTRAINT defect_events_defect_has_defect CHECK (record_type <> 'defect' OR defect_id IS NOT NULL)")
    expect(sql).toContain('ALTER TABLE users DROP CONSTRAINT "users_contractor_id_fkey"')
    expect(sql).toContain('ALTER TABLE users ADD CONSTRAINT users_contractor_id_fkey FOREIGN KEY (contractor_id) REFERENCES contractors (id) ON UPDATE CASCADE ON DELETE RESTRICT')
    expect(sql).toContain('ALTER TABLE defect_events ADD CONSTRAINT defect_events_defect_id_fkey FOREIGN KEY (defect_id) REFERENCES defects (id) ON UPDATE CASCADE ON DELETE RESTRICT')
  })

  it('stops, changing nothing, and lists the records that already break a rule', async () => {
    const { qi, calls } = fakeQueryInterface({
      'GROUP BY LOWER(name)': [{ name: 'apex lifts', n: 2 }],
      "(role = 'contractor') <> (contractor_id IS NOT NULL)": [{ id: 12, email: 'x@apex.example', role: 'contractor' }],
    })
    await expect(integrityRules.up(qi)).rejects.toThrow(
      'Cannot add the data integrity rules until these records are fixed - company names must be unique ignoring case: "apex lifts" (2 companies)'
      + ' | a contractor account needs a lift company, and no other account may have one: user 12 x@apex.example (contractor)'
    )
    expect(calls.sql.filter((s) => /^(ALTER|CREATE)/.test(s))).toEqual([])
  })

  it('undoes itself: the old delete rules back, the rules and the index gone', async () => {
    const { qi, calls } = fakeQueryInterface({ 'FROM pg_constraint': [{ name: 'users_contractor_id_fkey' }] })
    await integrityRules.down(qi)
    const sql = calls.sql.join('\n')
    expect(sql).toContain('REFERENCES contractors (id) ON UPDATE CASCADE ON DELETE SET NULL')
    expect(sql).toContain('REFERENCES defects (id) ON UPDATE CASCADE ON DELETE CASCADE')
    expect(sql).toContain('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_contractor_has_company')
    expect(sql).toContain('DROP INDEX IF EXISTS contractors_name_lower_unique')
  })
})

// ─── When the database refuses a change ──────────────────────────────────────

describe('a change the database refuses', () => {
  const postLift = () => request(app).post('/api/lifts').set(asAdmin)
    .send({ liftCode: 'LIFT-5001', block: '1', street: 'Some St', contractorId: 1 })
  const pgError = (code, message) => Object.assign(new Error(message), { code, sql: 'INSERT ...' })
  beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => {}))

  it.each([
    ['a duplicate that slipped past the checks', () => new UniqueConstraintError({}), 409, 'DUPLICATE'],
    ['a link to a record that is gone', () => new ForeignKeyConstraintError({ parent: pgError('23503', 'fk') }), 409, 'LINKED_RECORD'],
    ['a broken CHECK rule', () => new DatabaseError(pgError('23514', 'violates check constraint')), 422, 'INTEGRITY_RULE'],
  ])('answers %s with a clear %i, not a 500', async (_label, makeError, status, code) => {
    jest.spyOn(liftService, 'createLift').mockRejectedValue(makeError())
    const res = await postLift()
    expect(res.status).toBe(status)
    expect(res.body).toMatchObject({ success: false, code })
    expect(res.text).not.toMatch(/constraint|INSERT/) // no database details
  })

  it('still answers other database errors with a plain 500', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    jest.spyOn(liftService, 'createLift').mockRejectedValue(new DatabaseError(pgError('57P01', 'terminating connection')))
    const res = await postLift()
    expect(res.status).toBe(500)
    expect(res.body.code).toBe('INTERNAL_ERROR')
  })
})

// ─── Accounts made by the db:create-user script and the seed ─────────────────

describe('createOrResetUser and the lift company', () => {
  beforeEach(() => {
    jest.spyOn(User, 'findOne').mockResolvedValue(null)
    jest.spyOn(User, 'create').mockImplementation(async (v) => ({ id: 1, isActive: true, ...v }))
  })

  it('refuses a contractor account with no company, saying how to give one', async () => {
    await expect(createOrResetUser({ name: 'C', email: 'c@apex.example', role: 'contractor' }))
      .rejects.toMatchObject({ status: 422, message: expect.stringContaining('--contractor-id') })
    expect(User.create).not.toHaveBeenCalled()
  })

  it('saves the company of a contractor account as it is created', async () => {
    await createOrResetUser({ name: 'C', email: 'c@apex.example', role: 'contractor', contractorId: '2' })
    expect(User.create).toHaveBeenCalledWith(expect.objectContaining({ role: 'contractor', contractorId: 2 }))
  })

  it('gives every other role no company, even if one is passed', async () => {
    await createOrResetUser({ name: 'I', email: 'i@ems.example', role: 'inspector', contractorId: 2 })
    expect(User.create).toHaveBeenCalledWith(expect.objectContaining({ contractorId: null }))
  })

  it('clears the company when a reset turns a contractor into another role', async () => {
    const existing = { id: 5, update: jest.fn(async (v) => ({ id: 5, email: 'c@apex.example', isActive: true, ...v })) }
    User.findOne.mockResolvedValue(existing)
    await createOrResetUser({ name: 'C', email: 'c@apex.example', role: 'admin', reset: true })
    expect(existing.update).toHaveBeenCalledWith(expect.objectContaining({ role: 'admin', contractorId: null }))
  })
})
