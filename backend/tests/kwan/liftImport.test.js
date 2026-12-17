// Reading and checking a bulk lift import file - pure functions, no database.
const { parseCsv, checkImport, IMPORT_COLUMNS } = require('../../src/services/liftImport')

const CONTRACTORS = [
  { id: 1, name: 'Apex Lifts', isActive: true },
  { id: 2, name: 'Summit Elevators', isActive: true },
  { id: 4, name: 'Meridian Vertical', isActive: false },
]
const register = (codes = ['LIFT-0427']) => ({ liftCodes: new Set(codes), contractors: CONTRACTORS })
const file = (...rows) => [IMPORT_COLUMNS.join(','), ...rows].join('\n')

describe('parseCsv', () => {
  it('reads quoted cells, doubled quotes, CRLF line ends and the Excel BOM, and skips blank lines', () => {
    const text = '﻿a,b\r\n"Blk 5, Lift A","say ""hi"""\r\n\r\nx,y'
    expect(parseCsv(text)).toEqual([['a', 'b'], ['Blk 5, Lift A', 'say "hi"'], ['x', 'y']])
  })

  it('reads a last line with no line end', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']])
  })
})

describe('checkImport', () => {
  it('accepts clean rows and links each to its contractor', () => {
    const result = checkImport(file('LIFT-1001,221,Lift A,Bishan St 23,Bishan,570221,Apex Lifts'), register())
    expect(result.total).toBe(1)
    expect(result.rejected).toEqual([])
    expect(result.ready).toEqual([{
      row: 2, liftCode: 'LIFT-1001', block: '221', label: 'Lift A', street: 'Bishan St 23', town: 'Bishan',
      postalCode: '570221', contractorId: 1, contractorName: 'Apex Lifts',
    }])
  })

  it('tidies lift codes, blocks and contractor case, and lists every fix', () => {
    const result = checkImport(file('lift 22,Blk Blk 5,Lift A,Hougang Ave 3,Hougang,530005,apex lifts'), register())
    expect(result.ready[0]).toMatchObject({ liftCode: 'LIFT-0022', block: '5', contractorId: 1 })
    expect(result.fixes).toEqual([
      { row: 2, field: 'lift_code', from: 'lift 22', to: 'LIFT-0022' },
      { row: 2, field: 'block', from: 'Blk Blk 5', to: '5' },
    ])
  })

  it('stores empty optional columns as null', () => {
    const result = checkImport('lift_code,block,street,contractor\nLIFT-1001,221,Bishan St 23,Apex Lifts', register())
    expect(result.ready[0]).toMatchObject({ label: null, town: null, postalCode: null })
  })

  it.each([
    ['a missing street', 'LIFT-2003,302,Lift B,,Ang Mo Kio,560302,Summit Elevators', 'Missing street'],
    ['an unreadable lift code', 'L-99,1,Lift A,Some St,Town,560001,Apex Lifts', 'Lift code "L-99" is not recognised (expected LIFT-0000)'],
    ['an unknown contractor', 'LIFT-2004,88,Lift A,Bedok North Rd,Bedok,460088,Skyline Lifts', 'Contractor "Skyline Lifts" is not in the register - add it under Contractors first'],
    ['an inactive contractor', 'LIFT-2005,303,Lift A,Ang Mo Kio Ave 3,Ang Mo Kio,560303,Meridian Vertical', 'Contractor "Meridian Vertical" is inactive'],
    ['a lift already in the register', 'LIFT-0427,512,Lift A,Hougang Ave 10,Hougang,530512,Apex Lifts', 'LIFT-0427 is already in the register'],
    ['a bad postal code', 'LIFT-2006,1,Lift A,Some St,Town,5300,Apex Lifts', 'Postal code "5300" is not 6 digits'],
    ['a block too long for the table', `LIFT-2007,${'9'.repeat(21)},Lift A,Some St,Town,530001,Apex Lifts`, 'Block is longer than 20 characters'],
  ])('rejects %s with a reason', (_, line, reason) => {
    const result = checkImport(file(line), register())
    expect(result.ready).toEqual([])
    expect(result.rejected).toEqual([expect.objectContaining({ row: 2, reason })])
  })

  it('rejects the second use of a lift code in the same file, naming the first row', () => {
    const result = checkImport(file(
      'LIFT-2001,301,Lift A,Ang Mo Kio Ave 3,Ang Mo Kio,560301,Apex Lifts',
      'lift-2001,301,Lift B,Ang Mo Kio Ave 3,Ang Mo Kio,560301,Apex Lifts',
    ), register())
    expect(result.ready).toHaveLength(1)
    expect(result.rejected).toEqual([expect.objectContaining({ row: 3, reason: 'Same lift code as row 2' })])
  })

  it.each([
    ['an empty file', '', 'EMPTY_FILE'],
    ['headings with no rows', IMPORT_COLUMNS.join(','), 'EMPTY_FILE'],
    ['missing required columns', 'lift_code,block\nLIFT-0001,1', 'MISSING_COLUMNS'],
  ])('refuses %s as a whole', (_, csv, code) => {
    expect(checkImport(csv, register()).error.code).toBe(code)
  })

  it('names the missing columns', () => {
    expect(checkImport('lift_code,block\nLIFT-0001,1', register()).error.message).toContain('street, contractor')
  })

  it('accepts headings in any case and with spaces', () => {
    const result = checkImport('Lift Code,Block,Street,Contractor\nLIFT-1001,221,Bishan St 23,Apex Lifts', register())
    expect(result.ready).toHaveLength(1)
  })
})
