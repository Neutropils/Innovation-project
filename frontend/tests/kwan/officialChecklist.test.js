// The prototype uses the official EMS spot-check form (design/ems-drive-review.md), and every
// demo defect comes from an item on that form.
import { CHECKLIST, DEFECT_ITEM } from '@/prototype/inspectionRecords'
import { DEFECTS } from '@/prototype/mockData'

const FORM_CODES = [
  'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9',
  'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8',
  'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8',
]

describe('official checklist in the prototype', () => {
  it('has the 25 form items in form order, with ids and sort order 1-25', () => {
    expect(CHECKLIST.map((i) => i.code)).toEqual(FORM_CODES)
    expect(CHECKLIST.map((i) => i.sortOrder)).toEqual(FORM_CODES.map((_, n) => n + 1))
  })

  it('groups the items into the three form sections', () => {
    const sections = [...new Set(CHECKLIST.map((i) => i.section))]
    expect(sections).toEqual(['Motor room', 'Lift car', 'Hoistway and lift pit'])
    expect(CHECKLIST.filter((i) => i.section === 'Motor room')).toHaveLength(9)
    expect(CHECKLIST.filter((i) => i.section === 'Lift car')).toHaveLength(8)
    expect(CHECKLIST.filter((i) => i.section === 'Hoistway and lift pit')).toHaveLength(8)
  })

  it('links every demo defect to an item on the form', () => {
    DEFECTS.forEach((d) => expect(FORM_CODES).toContain(DEFECT_ITEM[d.id]))
  })
})
