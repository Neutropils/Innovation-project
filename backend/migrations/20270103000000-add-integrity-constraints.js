'use strict'

// Owner: Kwan - F07.5 Data integrity: rules the database itself enforces, on my tables, so a
// bug, a script or two requests at the same moment can't leave records that contradict each
// other. The services already check these; this is the last line of defence.
//
//   contractors    company names unique ignoring letter case ("Apex Lifts" = "apex lifts")
//   users          a contractor account has a lift company, and no other role has one
//   users          a lift company can't be deleted while accounts belong to it
//                  (was SET NULL, which would leave contractor accounts with no company)
//   defect_events  a defect's history can't be wiped by deleting the defect (was CASCADE)
//   defect_events  record_type is one of the known kinds; a defect event names its defect
//
// Before changing anything it looks for rows that already break a rule and stops with a list
// of them, instead of deleting or changing data: a person should decide how to fix each one.
// Needs 20270102000000 (record_type on defect_events).

const RECORD_TYPES = ['defect', 'lift', 'contractor', 'user', 'import']

// Existing rows that would break each rule: [rule, SQL that finds them, how to describe one]
const CHECKS = [
  [
    'company names must be unique ignoring case',
    'SELECT LOWER(name) AS name, COUNT(*) AS n FROM contractors GROUP BY LOWER(name) HAVING COUNT(*) > 1',
    (r) => `"${r.name}" (${r.n} companies)`,
  ],
  [
    'a contractor account needs a lift company, and no other account may have one',
    "SELECT id, email, role FROM users WHERE (role = 'contractor') <> (contractor_id IS NOT NULL)",
    (r) => `user ${r.id} ${r.email} (${r.role})`,
  ],
  [
    'audit events need a known record type, and defect events their defect',
    `SELECT id, record_type FROM defect_events
     WHERE record_type NOT IN (${RECORD_TYPES.map((t) => `'${t}'`).join(', ')}) OR (record_type = 'defect' AND defect_id IS NULL)`,
    (r) => `event ${r.id} (${r.record_type})`,
  ],
]

// The foreign keys whose ON DELETE changes: [table, column, parent table, new rule, old rule]
const FOREIGN_KEYS = [
  ['users', 'contractor_id', 'contractors', 'RESTRICT', 'SET NULL'],
  ['defect_events', 'defect_id', 'defects', 'RESTRICT', 'CASCADE'],
]

const CONSTRAINTS = [
  ['users', 'users_contractor_has_company', "CHECK ((role = 'contractor') = (contractor_id IS NOT NULL))"],
  ['defect_events', 'defect_events_known_record_type', `CHECK (record_type IN (${RECORD_TYPES.map((t) => `'${t}'`).join(', ')}))`],
  ['defect_events', 'defect_events_defect_has_defect', "CHECK (record_type <> 'defect' OR defect_id IS NOT NULL)"],
]

const NAME_INDEX = 'contractors_name_lower_unique'

// Replaces a foreign key with one that has the given ON DELETE rule. The old constraint's
// name was chosen by Postgres when the column was created, so it is looked up, not guessed.
async function setOnDelete(q, [table, column, parent], onDelete) {
  const [found] = await q(
    `SELECT con.conname AS name FROM pg_constraint con
     JOIN pg_class rel ON rel.oid = con.conrelid
     JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY (con.conkey)
     WHERE con.contype = 'f' AND rel.relname = '${table}' AND att.attname = '${column}'`
  )
  for (const { name } of found) await q(`ALTER TABLE ${table} DROP CONSTRAINT "${name}"`)
  await q(`ALTER TABLE ${table} ADD CONSTRAINT ${table}_${column}_fkey FOREIGN KEY (${column})
           REFERENCES ${parent} (id) ON UPDATE CASCADE ON DELETE ${onDelete}`)
}

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const q = (sql) => queryInterface.sequelize.query(sql, { transaction })

      const problems = []
      for (const [rule, sql, describe] of CHECKS) {
        const [rows] = await q(sql)
        if (rows.length > 0) problems.push(`${rule}: ${rows.map(describe).join('; ')}`)
      }
      if (problems.length > 0) {
        throw new Error(`Cannot add the data integrity rules until these records are fixed - ${problems.join(' | ')}`)
      }

      await q(`CREATE UNIQUE INDEX ${NAME_INDEX} ON contractors (LOWER(name))`)
      for (const [table, name, rule] of CONSTRAINTS) await q(`ALTER TABLE ${table} ADD CONSTRAINT ${name} ${rule}`)
      for (const fk of FOREIGN_KEYS) await setOnDelete(q, fk, fk[3])
    })
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const q = (sql) => queryInterface.sequelize.query(sql, { transaction })
      for (const fk of FOREIGN_KEYS) await setOnDelete(q, fk, fk[4])
      for (const [table, name] of CONSTRAINTS) await q(`ALTER TABLE ${table} DROP CONSTRAINT IF EXISTS ${name}`)
      await q(`DROP INDEX IF EXISTS ${NAME_INDEX}`)
    })
  },
}
