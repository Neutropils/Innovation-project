import { localIso } from '@/pages/defects/defectDisplay'

// Owner: Si Qi - the Overview's period choices, and the dates each one covers (F08.1-F08.4).

export const PERIODS = [
  { value: 'all', label: 'All time' },
  { value: 'week', label: 'Last 7 days' },
  { value: 'month', label: 'This month' },
  { value: '30d', label: 'Last 30 days' },
]

// Period -> { from } as 'YYYY-MM-DD' for the API; {} for all time. There is no `to`,
// because every period runs up to now.
export function periodRange(period, now = new Date()) {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (period === 'week') from.setDate(from.getDate() - 7)
  else if (period === '30d') from.setDate(from.getDate() - 30)
  else if (period === 'month') from.setDate(1)
  else return {}
  return { from: localIso(from) }
}
