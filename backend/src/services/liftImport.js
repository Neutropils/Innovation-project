// Owner: Kwan - reading and checking a bulk lift import file (F05.1, F05.2, F05.5).
// Pure functions with no database access, so the rules are easy to test. liftService.importLifts()
// loads the register, calls checkImport() and saves the rows that passed.
// The rules match the prototype (frontend/src/prototype/registerData.js) so the Import tab
// behaves the same against the real API.

const IMPORT_COLUMNS = ['lift_code', 'block', 'lift', 'street', 'town', 'postal_code', 'contractor']
const REQUIRED_COLUMNS = ['lift_code', 'block', 'street', 'contractor']
const COLUMN_LABELS = { lift_code: 'lift code', block: 'block', street: 'street', contractor: 'contractor' }

const clean = (v) => String(v ?? '').trim().replace(/\s+/g, ' ')

// Small CSV reader: quoted cells, doubled quotes, CRLF or LF, and the BOM Excel adds.
function parseCsv(text) {
  const src = String(text ?? '').replace(/^﻿/, '')
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') {
      quoted = true
    } else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

// Checks an import file against the register without saving anything.
//   register  { liftCodes: Set of codes already in the register (active or not),
//               contractors: [{ id, name, isActive }] }
// Returns { error: { code, message } } when the file itself is unusable, otherwise:
//   total     data rows in the file
//   ready     rows that can be imported (after fixes)
//   fixes     values corrected automatically, each shown to the admin: { row, field, from, to }
//   rejected  rows that cannot be imported: { row, liftCode, reason, values }
// `row` is the row number as the admin sees it in the spreadsheet (headings are row 1).
function checkImport(csv, register) {
  const rows = parseCsv(csv)
  if (rows.length === 0) {
    return { error: { code: 'EMPTY_FILE', message: 'This file has nothing in it. Download the template to see the layout.' } }
  }
  const header = rows[0].map((h) => clean(h).toLowerCase().replace(/ /g, '_'))
  const missing = REQUIRED_COLUMNS.filter((c) => !header.includes(c))
  if (missing.length > 0) {
    return {
      error: {
        code: 'MISSING_COLUMNS',
        message: `The file is missing ${missing.length === 1 ? 'this column' : 'these columns'}: ${missing.join(', ')}. Download the template to see the layout.`,
      },
    }
  }
  if (rows.length === 1) {
    return { error: { code: 'EMPTY_FILE', message: 'The file has column headings but no lifts under them.' } }
  }

  const ready = []
  const fixes = []
  const rejected = []
  const seen = new Map()   // lift code -> row number of its first use in this file

  rows.slice(1).forEach((cells, index) => {
    const row = index + 2
    const values = Object.fromEntries(header.map((h, i) => [h, clean(cells[i])]))
    const reject = (reason) => rejected.push({ row, liftCode: values.lift_code, reason, values })
    const fix = (field, to) => {
      fixes.push({ row, field, from: values[field], to })
      return to
    }

    const blank = REQUIRED_COLUMNS.filter((c) => !values[c])
    if (blank.length > 0) return reject(`Missing ${blank.map((c) => COLUMN_LABELS[c]).join(' and ')}`)

    // "lift-427", "LIFT 0427", "lift_427" -> "LIFT-0427"
    const codeMatch = values.lift_code.match(/^LIFT[-_ ]?(\d{1,4})$/i)
    if (!codeMatch) return reject(`Lift code "${values.lift_code}" is not recognised (expected LIFT-0000)`)
    const tidyCode = `LIFT-${codeMatch[1].padStart(4, '0')}`
    const liftCode = tidyCode === values.lift_code ? tidyCode : fix('lift_code', tidyCode)

    // "Blk Blk 5", "Block 512" -> "5", "512"
    const tidyBlock = values.block.replace(/^(?:(?:blk|block)\.?\s*)+/i, '')
    if (!tidyBlock) return reject('Missing block')
    const block = tidyBlock === values.block ? tidyBlock : fix('block', tidyBlock)

    // Lengths the lifts table can hold - a clear reason beats a database error for the whole file
    if (block.length > 20) return reject('Block is longer than 20 characters')
    if ((values.lift ?? '').length > 20) return reject('Lift label is longer than 20 characters')
    if (values.street.length > 150) return reject('Street is longer than 150 characters')
    if ((values.town ?? '').length > 60) return reject('Town is longer than 60 characters')
    if (values.postal_code && !/^\d{6}$/.test(values.postal_code)) return reject(`Postal code "${values.postal_code}" is not 6 digits`)

    const contractor = register.contractors.find((c) => c.name.toLowerCase() === values.contractor.toLowerCase())
    if (!contractor) return reject(`Contractor "${values.contractor}" is not in the register - add it under Contractors first`)
    if (!contractor.isActive) return reject(`Contractor "${contractor.name}" is inactive`)

    if (register.liftCodes.has(liftCode)) return reject(`${liftCode} is already in the register`)
    if (seen.has(liftCode)) return reject(`Same lift code as row ${seen.get(liftCode)}`)
    seen.set(liftCode, row)

    ready.push({
      row, liftCode, block,
      label: values.lift || null, street: values.street, town: values.town || null, postalCode: values.postal_code || null,
      contractorId: contractor.id, contractorName: contractor.name,
    })
  })

  return { total: rows.length - 1, ready, fixes, rejected }
}

module.exports = { IMPORT_COLUMNS, parseCsv, checkImport }
