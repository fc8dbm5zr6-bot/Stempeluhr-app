import { format, getISOWeek, startOfWeek, addDays, getDaysInMonth, getDay, parseISO } from 'date-fns'
import { de } from 'date-fns/locale'

const WEEKDAY_NAMES = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag']
const WEEKDAY_SHORT = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.']

export function getWeekNumber(date) {
  return getISOWeek(date)
}

export function formatDuration(minutes) {
  if (minutes == null || isNaN(minutes)) return '0Sek.'
  const neg = minutes < 0
  const abs = Math.abs(minutes)
  const h = Math.floor(abs / 60)
  const m = Math.floor(abs % 60)
  const s = Math.round((abs - Math.floor(abs)) * 60)
  const prefix = neg ? '-' : ''
  if (h === 0 && m === 0) return `${prefix}${s}Sek.`
  if (h === 0) return `${prefix}${m}Min. ${s}Sek.`
  return `${prefix}${h}Std. ${m}Min.`
}

export function formatDurationShort(minutes) {
  if (minutes == null || isNaN(minutes)) return '0:00'
  const neg = minutes < 0
  const abs = Math.abs(minutes)
  const h = Math.floor(abs / 60)
  const m = Math.floor(abs % 60)
  return `${neg ? '-' : ''}${h}:${String(m).padStart(2, '0')}`
}

export function formatHoursDecimal(minutes) {
  if (minutes == null || isNaN(minutes)) return '0,0'
  return (minutes / 60).toFixed(1).replace('.', ',')
}

export function formatTime(date) {
  if (!date) return '--:--'
  const d = typeof date === 'string' ? new Date(date) : date
  return format(d, 'HH:mm')
}

export function formatDateDE(date) {
  const d = typeof date === 'string' ? parseISO(date) : date
  return format(d, 'dd.MM.yyyy')
}

export function getWeekdayNameDE(date) {
  const d = typeof date === 'string' ? parseISO(date) : date
  return WEEKDAY_NAMES[d.getDay()]
}

export function getWeekdayShortDE(date) {
  const d = typeof date === 'string' ? parseISO(date) : date
  return WEEKDAY_SHORT[d.getDay()]
}

export function getMonthNameDE(month) {
  const names = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
    'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
  return names[month]
}

export function calculateDailyTarget(weeklyHours, workDays) {
  if (!workDays || workDays.length === 0) return 0
  return (weeklyHours / workDays.length) * 60
}

export function getDailyTargetForDate(date, weeklyHours, workDays, partTimePeriods) {
  if (!workDays || workDays.length === 0) return 0
  if (!partTimePeriods || partTimePeriods.length === 0) return (weeklyHours / workDays.length) * 60
  const d = typeof date === 'string' ? parseISO(date) : date
  const kw = getISOWeek(d)
  const yr = d.getFullYear()
  const period = partTimePeriods.find(p => p.year === yr && kw >= p.startKW && kw <= p.endKW)
  const hours = period ? period.hours : weeklyHours
  return (hours / workDays.length) * 60
}

export function getWorkingDaysInMonth(year, month, workDays) {
  const days = getDaysInMonth(new Date(year, month))
  let count = 0
  for (let d = 1; d <= days; d++) {
    const date = new Date(year, month, d)
    const dow = date.getDay()
    const isoDow = dow === 0 ? 7 : dow
    if (workDays.includes(isoDow)) count++
  }
  return count
}

export function getWorkingDaysUpToDate(year, month, day, workDays) {
  let count = 0
  for (let d = 1; d <= day; d++) {
    const date = new Date(year, month, d)
    const dow = date.getDay()
    const isoDow = dow === 0 ? 7 : dow
    if (workDays.includes(isoDow)) count++
  }
  return count
}

export function getDayEntries(entries, dateStr) {
  return (entries || []).filter(e => e.date === dateStr)
}

export function calculateWorkedMinutes(entries) {
  return (entries || [])
    .filter(e => e.type === 'work' && e.startTime && e.endTime)
    .reduce((sum, e) => {
      const start = new Date(e.startTime)
      const end = new Date(e.endTime)
      const raw = (end - start) / 60000
      const multiplier = e.multiplier || 1
      return sum + raw * multiplier
    }, 0)
}

export function calculateRawWorkedMinutes(entries) {
  return (entries || [])
    .filter(e => e.type === 'work' && e.startTime && e.endTime)
    .reduce((sum, e) => {
      const start = new Date(e.startTime)
      const end = new Date(e.endTime)
      return sum + (end - start) / 60000
    }, 0)
}

export function calculatePauseMinutes(entries) {
  return (entries || [])
    .filter(e => e.type === 'pause' && e.startTime && e.endTime)
    .reduce((sum, e) => {
      const start = new Date(e.startTime)
      const end = new Date(e.endTime)
      return sum + (end - start) / 60000
    }, 0)
}

export function getWeekDates(date) {
  const monday = startOfWeek(date, { weekStartsOn: 1 })
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

export function getMonthWeeks(year, month) {
  const weeks = new Set()
  const days = getDaysInMonth(new Date(year, month))
  for (let d = 1; d <= days; d++) {
    weeks.add(getISOWeek(new Date(year, month, d)))
  }
  return [...weeks]
}

export function isVacationDay(date, vacations) {
  const d = typeof date === 'string' ? parseISO(date) : date
  const dateStr = format(d, 'yyyy-MM-dd')
  return (vacations || []).some(v => dateStr >= v.startDate && dateStr <= v.endDate)
}

// Fasst alle Abwesenheiten eines Tages zusammen: halber Feiertag + Urlaub = ganzer Tag.
// Mehrere Einträge desselben Typs (z.B. doppelte Feiertage) zählen nur einmal.
export function getDayAbsence(date, vacations) {
  const dateStr = toDateStr(date)
  const matches = (vacations || []).filter(v => dateStr >= v.startDate && dateStr <= v.endDate)
  if (matches.length === 0) return null
  const coverage = {}
  for (const v of matches) {
    coverage[v.type] = Math.max(coverage[v.type] || 0, v.halfDay ? 0.5 : 1)
  }
  const total = Object.values(coverage).reduce((a, b) => a + b, 0)
  const main = matches.find(v => v.type !== 'Feiertag') || matches[0]

  // Anzeige: ganzer Feiertag geht vor (kostet keinen Urlaub), halbe Tage werden einzeln genannt
  let labels
  const others = Object.keys(coverage).filter(t => t !== 'Feiertag')
  if (coverage.Feiertag === 1) labels = ['Feiertag']
  else if (coverage.Feiertag && others.length > 0) labels = ['½ Feiertag', `½ ${main.type}`]
  else if (others.length > 1 && others.every(t => coverage[t] === 0.5)) labels = others.slice(0, 2).map(t => `½ ${t}`)
  else labels = [`${coverage[main.type] === 0.5 ? '½ ' : ''}${main.type}`]

  return { type: main.type, halfDay: total < 1, labels }
}

// Soll und Saldo eines Tages. Abwesenheiten senken das Soll (halbe Tage zur Hälfte).
// Urlaub/Feiertag mit Arbeit: nur Zeit über dem Tagessoll ist Plus. Krankheit: nie Plus.
export function getDayBalance(date, workedMin, vacations, workDays, dailyTarget) {
  const d = typeof date === 'string' ? parseISO(date) : date
  const base = workDays.includes(d.getDay() || 7) ? dailyTarget : 0
  const absence = getDayAbsence(date, vacations)
  if (!absence) return { target: base, balance: workedMin - base }
  const target = absence.halfDay ? base / 2 : 0
  if (absence.type === 'Krankheit') return { target, balance: Math.min(0, workedMin - target) }
  if (absence.halfDay) return { target, balance: workedMin - target }
  return { target, balance: Math.max(0, workedMin - base) }
}

export function formatDayCount(days) {
  if (days === 0) return 'kein Arbeitstag'
  return `${String(days).replace('.', ',')} ${days === 1 ? 'Tag' : 'Tage'}`
}

export function getVacationType(date, vacations) {
  return getDayAbsence(date, vacations)?.type || null
}

export function toDateStr(date) {
  return format(typeof date === 'string' ? parseISO(date) : date, 'yyyy-MM-dd')
}

export function countAbsenceWorkDays(startDate, endDate, workDays, allVacations, selfId, isHalfDay) {
  if (!startDate || !endDate) return 0
  if (isHalfDay) {
    const dow = parseISO(startDate).getDay() || 7
    return workDays.includes(dow) ? 0.5 : 0
  }
  const feiertage = (allVacations || []).filter(v => v.type === 'Feiertag' && v.id !== selfId)
  let count = 0
  const s = new Date(startDate + 'T12:00:00')
  const e = new Date(endDate + 'T12:00:00')
  for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
    const dow = d.getDay() === 0 ? 7 : d.getDay()
    if (!workDays.includes(dow)) continue
    const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const ft = feiertage.find(f => ds >= f.startDate && ds <= f.endDate)
    if (ft) {
      if (ft.halfDay) count += 0.5
    } else {
      count += 1
    }
  }
  return count
}

export function todayStr() {
  return format(new Date(), 'yyyy-MM-dd')
}

export function getRequiredPause(workedMinutes) {
  if (workedMinutes <= 360) return 0
  if (workedMinutes <= 540) return 30
  return 45
}

export const MAX_WORK_MINUTES = 600
export const MIN_REST_HOURS = 11
