import { format, getISOWeek, startOfWeek, addDays, getDaysInMonth, parseISO } from 'date-fns'

const WEEKDAY_NAMES = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag']
const WEEKDAY_SHORT = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.']

export function getWeekNumber(date) {
  return getISOWeek(date)
}

export function formatDuration(minutes) {
  if (minutes == null || isNaN(minutes)) return '0Sek.'
  // Erst auf Sekunden runden, sonst wird aus 7:59:59,9 "7Std. 59Min." bzw. "0Min. 60Sek."
  const totalSec = Math.round(Math.abs(minutes) * 60)
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  const prefix = minutes < 0 && totalSec > 0 ? '-' : ''
  if (h === 0 && m === 0) return `${prefix}${s}Sek.`
  if (h === 0) return `${prefix}${m}Min. ${s}Sek.`
  return `${prefix}${h}Std. ${m}Min.`
}

// Wie formatDuration, aber mit "+" für positive Werte
export function formatSigned(minutes) {
  return `${minutes >= 0 ? '+' : ''}${formatDuration(minutes)}`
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

// Tagessoll unter Berücksichtigung von Teilzeit-Zeiträumen.
// Bei Überschneidungen gilt der kürzeste (= speziellste) Zeitraum.
export function getDailyTargetForDate(date, settings) {
  if (!settings) return 480
  const dateStr = toDateStr(date)
  const days = p => (parseISO(p.endDate) - parseISO(p.startDate)) / 86400000
  const period = (settings.partTimePeriods || [])
    .filter(p => p.startDate && p.endDate && dateStr >= p.startDate && dateStr <= p.endDate)
    .sort((a, b) => days(a) - days(b))[0]
  return calculateDailyTarget(period ? period.hours : settings.weeklyHours, settings.workDays)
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

// CSV-Werte: Excel macht aus 2026-01-05 gern 05.01.2026, aus 08:00 auch 8:00:00 und aus 1.25 1,25
export function parseCsvDate(text) {
  const s = (text || '').trim()
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (!m) {
    const de = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})$/)
    if (de) m = [s, de[3].length === 2 ? `20${de[3]}` : de[3], de[2], de[1]]
  }
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? toDateStr(d) : null
}

export function parseCsvTime(text) {
  const m = (text || '').trim().match(/^(\d{1,2}):(\d{2})(:\d{2})?$/)
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : null
}

export function parseCsvNumber(text) {
  return parseFloat(String(text ?? '').trim().replace(',', '.'))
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

// Minuten, die bei zu kurzer Pause von der Arbeitszeit abgehen (gesetzliche Mindestpause).
// Nie mehr als nötig: 6:10 Std. ohne Pause werden zu 6:00 Std., nicht zu 5:40 Std.
export function getPauseDeduction(rawMin, pauseMin) {
  const isEnough = x => pauseMin + x >= getRequiredPause(rawMin - x)
  return [0, rawMin - 540, rawMin - 360, 30 - pauseMin, 45 - pauseMin]
    .filter(x => x >= 0)
    .sort((a, b) => a - b)
    .find(isEnough) ?? 0
}

// Tage, an denen die Pausen-/Ruhezeitregeln in der Tagesansicht abgeschaltet wurden
export function isBreakRuleDisabled(dateStr) {
  try { return JSON.parse(localStorage.getItem('restPeriodOverrides') || '[]').includes(dateStr) } catch { return false }
}

// Zentrale Auswertung der Einträge eines Tages.
// now: nur für den laufenden Tag angeben, dann zählen offene Einträge bis jetzt mit.
// worked = angerechnete Zeit (mit Zuschlag, abzüglich fehlender Mindestpause), raw = gestempelte Arbeitszeit,
// pause = Pausen inkl. Lücken zwischen den Einträgen
export function getWorkSummary(entries, dateStr, settings, now = null) {
  const list = (entries || [])
    .filter(e => e.startTime && (e.endTime || now))
    .map(e => e.endTime ? e : { ...e, endTime: new Date(Math.max(now, new Date(e.startTime))).toISOString() })
    .sort((a, b) => new Date(a.startTime) - new Date(b.startTime))
  const gross = calculateWorkedMinutes(list)
  const raw = calculateRawWorkedMinutes(list)
  let pause = calculatePauseMinutes(list)
  let lastEnd = null
  for (const e of list) {
    const start = new Date(e.startTime).getTime()
    if (lastEnd !== null && start > lastEnd) pause += (start - lastEnd) / 60000
    lastEnd = Math.max(lastEnd ?? 0, new Date(e.endTime).getTime())
  }
  const deduction = settings?.mandatoryBreaksEnabled && raw > 0 && !isBreakRuleDisabled(dateStr) ? getPauseDeduction(raw, pause) : 0
  return { worked: deduction > 0 ? gross * (1 - deduction / raw) : gross, gross, raw, pause, deduction }
}

export function getWeekDates(date) {
  const monday = startOfWeek(date, { weekStartsOn: 1 })
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

// Montage aller Wochen, die den Monat berühren (auch über den Jahreswechsel korrekt)
export function getMonthMondays(year, month) {
  const last = new Date(year, month + 1, 0)
  const mondays = []
  for (let d = startOfWeek(new Date(year, month, 1), { weekStartsOn: 1 }); d <= last; d = addDays(d, 7)) mondays.push(d)
  return mondays
}

// Der 24.12. und 31.12. sind halbe Feiertage. Schenkt der Arbeitgeber auch die andere Hälfte
// (Schalter in den Einstellungen, Standard: aus), zählen sie als ganze Feiertage.
export function applyGiftedDays(vacations, settings) {
  if (!settings?.halfDaysGifted) return vacations
  return vacations.map(v => v.type === 'Feiertag' && v.halfDay && /-12-(24|31)$/.test(v.startDate)
    ? { ...v, halfDay: false, gifted: true }
    : v)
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

// Soll, Ist und Saldo je Monat vom ersten Eintrag bis einschließlich todayStr.
// Einzige Quelle für das Zeitkonto (Startseite und Überstundenkonto).
// now: laufende Einträge zählen bis zu diesem Zeitpunkt mit
export function getMonthlyBalances(entries, vacations, settings, todayStr, now = null) {
  const byDate = {}
  for (const e of entries || []) {
    if (e.date && e.date <= todayStr) (byDate[e.date] ||= []).push(e)
  }
  const first = Object.keys(byDate).sort()[0]
  if (!first) return []
  const workDays = settings?.workDays || [1, 2, 3, 4, 5]
  // Freizeitausgleich wird mit Überstunden bezahlt: Das Soll bleibt bestehen und senkt so das Konto
  const paidAbsences = (vacations || []).filter(v => v.type !== 'Freizeitausgleich')
  const months = []
  for (let d = parseISO(first); toDateStr(d) <= todayStr; d = addDays(d, 1)) {
    const dateStr = toDateStr(d)
    let m = months[months.length - 1]
    if (!m || m.month !== d.getMonth()) {
      m = { year: d.getFullYear(), month: d.getMonth(), workedMin: 0, sollMin: 0, diffMin: 0 }
      months.push(m)
    }
    const isLive = now && byDate[dateStr]?.some(e => !e.endTime && !isForgottenEntry(e, now))
    const { worked } = getWorkSummary(byDate[dateStr], dateStr, settings, isLive ? now : null)
    const { target, balance } = getDayBalance(dateStr, worked, paidAbsences, workDays, getDailyTargetForDate(d, settings))
    // Der heutige Tag zählt erst mit, wenn er vorbei oder im Plus ist
    if (dateStr === todayStr && balance < 0) continue
    m.workedMin += worked
    m.sollMin += target
    m.diffMin += balance
  }
  return months
}

export function getOvertimeBalance(entries, vacations, settings, adjustments, todayStr, now = null) {
  return getMonthlyBalances(entries, vacations, settings, todayStr, now).reduce((s, m) => s + m.diffMin, 0)
    + (adjustments || []).reduce((s, a) => s + a.hours * 60, 0)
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
  const feiertage = (allVacations || []).filter(v => v.type === 'Feiertag' && v.id !== selfId)
  if (isHalfDay) {
    const dow = parseISO(startDate).getDay() || 7
    const isHoliday = feiertage.some(f => !f.halfDay && startDate >= f.startDate && startDate <= f.endDate)
    return workDays.includes(dow) && !isHoliday ? 0.5 : 0
  }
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

// Wie countAbsenceWorkDays, zählt aber nur die Tage im angegebenen Jahr
export function countAbsenceWorkDaysInYear(v, year, workDays, allVacations) {
  const start = v.startDate > `${year}-01-01` ? v.startDate : `${year}-01-01`
  const end = v.endDate < `${year}-12-31` ? v.endDate : `${year}-12-31`
  if (start > end) return 0
  return countAbsenceWorkDays(start, end, workDays, allVacations, v.id, v.halfDay)
}

export function todayStr() {
  return format(new Date(), 'yyyy-MM-dd')
}

// Ein offener Eintrag vom Vortag läuft so lange weiter (Nachtschicht).
// Danach gilt er als vergessen und kann in der Tagesansicht nachgetragen werden.
const MAX_SHIFT_MS = 16 * 3600000

export function isForgottenEntry(entry, now) {
  return !entry.endTime && !!entry.startTime && entry.date < toDateStr(new Date(now))
    && now - new Date(entry.startTime).getTime() >= MAX_SHIFT_MS
}

export function getRequiredPause(workedMinutes) {
  if (workedMinutes <= 360) return 0
  if (workedMinutes <= 540) return 30
  return 45
}

export const MAX_WORK_MINUTES = 600
export const MIN_REST_HOURS = 11
