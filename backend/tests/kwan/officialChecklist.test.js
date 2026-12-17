// The seed loads the official EMS spot-check form (design/ems-drive-review.md) and retires the
// old placeholder items without deleting them.
const fs = require('fs')
const path = require('path')
const { Op } = require('sequelize')
const { ChecklistItem } = require('../../src/models')
const { CHECKLIST, DEMO_DEFECTS, seedChecklist } = require('../../src/seed')

const FORM_CODES = [
  'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9',
  'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8',
  'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8',
]

afterEach(() => jest.restoreAllMocks())

describe('official checklist in the seed', () => {
  it('has the 25 form items in form order, in the three form sections', () => {
    expect(CHECKLIST.map(([, code]) => code)).toEqual(FORM_CODES)
    const sectionOf = (letter) => [...new Set(CHECKLIST.filter(([, c]) => c.startsWith(letter)).map(([s]) => s))]
    expect(sectionOf('A')).toEqual(['Motor room'])
    expect(sectionOf('B')).toEqual(['Lift car'])
    expect(sectionOf('C')).toEqual(['Hoistway and lift pit'])
  })

  it('uses the wording on the form', () => {
    const text = Object.fromEntries(CHECKLIST.map(([, code, description]) => [code, description]))
    expect(text.A9).toBe('ARD and EBOPS - functioning? Replacement date?')
    expect(text.B5).toBe('Door side gaps - less than 10 mm?')
    expect(text.B6).toBe('Sill to sill clearance - less than 35 mm?')
    expect(text.C8).toBe('Lift pit cleanliness - any debris?')
    CHECKLIST.forEach(([, , description]) => expect(description.length).toBeLessThanOrEqual(255))
  })

  it('only fails demo items that are on the form', () => {
    DEMO_DEFECTS.forEach(([, code]) => expect(FORM_CODES).toContain(code))
  })

  it('matches the frontend prototype checklist exactly', () => {
    const file = path.join(__dirname, '../../../frontend/src/prototype/inspectionRecords.js')
    const source = fs.readFileSync(file, 'utf8')
    const block = source.slice(source.indexOf('const CHECKLIST_ROWS = ['), source.indexOf('export const CHECKLIST ='))
    const rows = [...block.matchAll(/\['([^']+)', '([^']+)', '([^']+)'\]/g)].map((m) => m.slice(1))
    expect(rows).toEqual(CHECKLIST)
  })
})

describe('seedChecklist()', () => {
  function mockTable() {
    const rows = new Map()
    jest.spyOn(ChecklistItem, 'findOrCreate').mockImplementation(async ({ where, defaults }) => {
      const existing = rows.get(where.code)
      if (existing) return [existing, false]
      const row = { ...defaults, update: jest.fn(async (values) => Object.assign(row, values)) }
      rows.set(where.code, row)
      return [row, true]
    })
    const update = jest.spyOn(ChecklistItem, 'update').mockResolvedValue([25])
    return { rows, update }
  }

  it('creates every form item as active, in form order', async () => {
    const { rows } = mockTable()
    const { items } = await seedChecklist()
    expect(Object.keys(items)).toEqual(FORM_CODES)
    expect(rows.get('A1')).toMatchObject({ section: 'Motor room', sortOrder: 1, isActive: true })
    expect(rows.get('C8')).toMatchObject({ section: 'Hoistway and lift pit', sortOrder: 25, isActive: true })
  })

  it('brings an existing item back in step with the form', async () => {
    const { rows } = mockTable()
    const stale = { code: 'B7', section: 'Old', description: 'Old wording', sortOrder: 99, isActive: false }
    stale.update = jest.fn(async (values) => Object.assign(stale, values))
    rows.set('B7', stale)

    await seedChecklist()
    expect(stale).toMatchObject({ section: 'Lift car', description: 'Safety edge and sensor - functioning?', sortOrder: 16, isActive: true })
  })

  it('retires every other active item instead of deleting it', async () => {
    const { update } = mockTable()
    const destroy = jest.spyOn(ChecklistItem, 'destroy')
    const { retired } = await seedChecklist()

    expect(retired).toBe(25)
    expect(update).toHaveBeenCalledTimes(1)
    const [values, { where }] = update.mock.calls[0]
    expect(values).toEqual({ isActive: false })
    expect(where.isActive).toBe(true)
    expect(where.code[Op.notIn]).toEqual(FORM_CODES)
    expect(destroy).not.toHaveBeenCalled()
  })
})
