// EMS works in Singapore, so "today", due dates and date filters are Singapore calendar days
// whatever time zone the server runs in. (A UTC date is still yesterday until 8am in Singapore.)
const SG_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore' })   // en-CA = YYYY-MM-DD

// The Singapore date of a moment, as 'YYYY-MM-DD'
const sgDate = (value = new Date()) => SG_DATE.format(new Date(value))

// 'YYYY-MM-DD' moved by a number of calendar days
function addDays(ymd, days) {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

// First moment of a Singapore day, for comparing with timestamp columns
const startOfSgDay = (ymd) => new Date(`${ymd}T00:00:00+08:00`)

module.exports = { sgDate, addDays, startOfSgDay }
