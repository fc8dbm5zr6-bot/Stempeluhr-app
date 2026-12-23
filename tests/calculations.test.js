import test from 'node:test'
import assert from 'node:assert/strict'
import * as c from '../src/utils/calculations.js'
import { getFeiertage, getMissingHolidays, getStaleHolidays } from '../src/utils/feiertage.js'

const settings = { weeklyHours: 40, workDays: [1, 2, 3, 4, 5] }
const work = (date, from, to, extra = {}) => ({
  type: 'work', date, startTime: `${date}T${from}:00`, endTime: `${date}T${to}:00`, ...extra,
})

test('Buß- und Bettag ist der Mittwoch vor dem 23. November', () => {
  const expected = { 2022: '11-16', 2023: '11-22', 2025: '11-19', 2026: '11-18', 2027: '11-17', 2028: '11-22' }
  for (const [y, md] of Object.entries(expected)) {
    assert.equal(getFeiertage(Number(y), 'SN').find(f => f.name === 'Buß- und Bettag').date, `${y}-${md}`)
  }
})

test('Teilzeit ändert das Tagessoll, der kürzeste Zeitraum gewinnt', () => {
  const s = { ...settings, partTimePeriods: [
    { startDate: '2020-01-01', endDate: '2026-06-30', hours: 30 },
    { startDate: '2026-03-01', endDate: '2026-03-31', hours: 20 },
  ] }
  assert.equal(c.getDailyTargetForDate('2026-02-02', s), 360)
  assert.equal(c.getDailyTargetForDate('2026-03-31', s), 240)
  assert.equal(c.getDailyTargetForDate('2026-06-30', s), 360)
  assert.equal(c.getDailyTargetForDate('2026-07-01', s), 480)
})

test('Zeitkonto: Korrekturen, Monate ohne Einträge und Arbeit im Urlaub', () => {
  // Mo 30.03. gearbeitet, April komplett Elternzeit, Mo 04.05. 9h
  const entries = [work('2026-03-30', '08:00', '16:00'), work('2026-05-04', '08:00', '17:00')]
  const vacations = [{ id: 1, type: 'Elternzeit', startDate: '2026-03-31', endDate: '2026-05-03' }]
  assert.equal(c.getOvertimeBalance(entries, vacations, settings, [{ hours: -2 }], '2026-05-04'), -60)
  assert.equal(c.getMonthlyBalances(entries, vacations, settings, '2026-05-04').length, 3)
  // Urlaubstag mit 9h Arbeit: nur die Stunde über dem Soll zählt
  const vac = [{ id: 1, type: 'Urlaub', startDate: '2026-05-04', endDate: '2026-05-04' }]
  assert.equal(c.getOvertimeBalance([entries[1]], vac, settings, [], '2026-05-04'), 60)
  assert.equal(c.getOvertimeBalance([], [], settings, [], '2026-05-04'), 0)
})

test('Zeitkonto: heutiges Minus zählt erst ab morgen, heutiges Plus sofort', () => {
  const entries = [work('2026-05-04', '08:00', '17:00'), work('2026-05-05', '08:00', '10:00')]
  assert.equal(c.getOvertimeBalance(entries, [], settings, [], '2026-05-05'), 60)
  assert.equal(c.getOvertimeBalance(entries, [], settings, [], '2026-05-06'), 60 - 360)
  assert.equal(c.getOvertimeBalance(entries, [], settings, [], '2026-05-04'), 60)
})

test('Zeitkonto: laufende Zeit zählt mit, sobald das Tagessoll überschritten ist', () => {
  const d = '2026-05-04'
  const open = [{ ...work(d, '08:00', '09:00'), endTime: null }]
  const at = t => c.getOvertimeBalance(open, [], settings, [], t.slice(0, 10), new Date(t).getTime())
  assert.equal(at('2026-05-04T15:00:00'), 0)
  assert.equal(at('2026-05-04T17:00:00'), 60)
  // Nie beendeter Eintrag wächst nicht weiter
  assert.equal(at('2026-05-05T12:00:00'), -480)
})

test('Freizeitausgleich senkt das Zeitkonto, sobald der Tag vorbei ist', () => {
  const entries = [work('2026-05-04', '08:00', '18:00')] // Mo, +2h
  const fza = (startDate, endDate, halfDay = false) => ({ id: 1, type: 'Freizeitausgleich', startDate, endDate, halfDay })
  const saldo = (vac, today, extra = []) => c.getOvertimeBalance([...entries, ...extra], vac, settings, [], today)
  const di = fza('2026-05-05', '2026-05-05')
  const mi = { id: 2, type: 'Urlaub', startDate: '2026-05-06', endDate: '2026-05-06' }
  assert.equal(saldo([di, mi], '2026-05-05'), 120) // am Tag selbst noch nicht
  assert.equal(saldo([di, mi], '2026-05-06'), 120 - 480)
  // Halber Tag, dazu 4h gearbeitet
  assert.equal(saldo([fza('2026-05-05', '2026-05-05', true), mi], '2026-05-06', [work('2026-05-05', '08:00', '12:00')]), 120 - 240)
  // Feiertag und Wochenende kosten nichts: Do 14.05. Feiertag, Fr Ausgleich
  const later = [work('2026-05-13', '08:00', '16:00')]
  const ft = { id: 3, type: 'Feiertag', startDate: '2026-05-14', endDate: '2026-05-14' }
  assert.equal(c.getOvertimeBalance(later, [fza('2026-05-14', '2026-05-17'), ft], settings, [], '2026-05-17'), -480)
})

test('Fehlende Mindestpause wird abgezogen, aber nie mehr als nötig', () => {
  const cases = [[360, 0, 0], [370, 0, 10], [480, 0, 30], [480, 20, 10], [480, 30, 0], [550, 30, 10], [600, 0, 45], [600, 30, 15], [600, 45, 0]]
  for (const [raw, pause, x] of cases) assert.equal(c.getPauseDeduction(raw, pause), x, `${raw}/${pause}`)
  const on = { ...settings, mandatoryBreaksEnabled: true }
  const d = '2026-05-04'
  assert.equal(c.getWorkSummary([work(d, '08:00', '16:00')], d, settings).worked, 480)
  assert.equal(c.getWorkSummary([work(d, '08:00', '16:00')], d, on).worked, 450)
  // Aus- und wieder eingestempelt: Lücke zählt als Pause
  assert.equal(c.getWorkSummary([work(d, '08:00', '12:00'), work(d, '12:30', '16:30')], d, on).worked, 480)
  assert.equal(c.getOvertimeBalance([work(d, '08:00', '16:30')], [], on, [], '2026-05-05'), 0)
  // Laufender Eintrag zählt nur mit now
  const open = { ...work(d, '08:00', '09:00'), endTime: null }
  assert.equal(c.getWorkSummary([open], d, on).worked, 0)
  assert.equal(c.getWorkSummary([open], d, on, new Date(`${d}T10:00:00`).getTime()).worked, 120)
})

test('24.12. und 31.12.: halber Feiertag, mit Schalter ganz frei', () => {
  const ft = (id, date, halfDay) => ({ id, type: 'Feiertag', startDate: date, endDate: date, halfDay })
  for (const day of ['2026-12-24', '2026-12-31']) {
    for (const halfDay of [false, true]) {
      const urlaub = { id: 9, type: 'Urlaub', startDate: day, endDate: day, halfDay }
      const vac = [ft(1, day, true), urlaub]
      const cost = list => c.countAbsenceWorkDaysInYear(urlaub, 2026, settings.workDays, list)
      const off = c.applyGiftedDays(vac, {})
      assert.deepEqual(c.getDayAbsence(day, off).labels, ['½ Feiertag', '½ Urlaub'])
      assert.equal(cost(off), 0.5)
      const on = c.applyGiftedDays(vac, { halfDaysGifted: true })
      assert.deepEqual(c.getDayAbsence(day, on).labels, ['Feiertag'])
      assert.equal(cost(on), 0)
    }
    const only = [ft(1, day, true)]
    assert.equal(c.getDayBalance(day, 0, c.applyGiftedDays(only, {}), settings.workDays, 480).target, 240)
    assert.equal(c.getDayBalance(day, 0, c.applyGiftedDays(only, { halfDaysGifted: true }), settings.workDays, 480).target, 0)
  }
})

test('Halber freier Tag mit 4h Arbeit ist ausgeglichen', () => {
  const vac = [{ id: 1, type: 'Feiertag', startDate: '2026-12-24', endDate: '2026-12-24', halfDay: true }]
  assert.deepEqual(c.getDayBalance('2026-12-24', 240, vac, settings.workDays, 480), { target: 240, balance: 0 })
})

test('Monatswochen über den Jahreswechsel', () => {
  const jan = c.getMonthMondays(2027, 0)
  assert.equal(c.toDateStr(jan[0]), '2026-12-28')
  assert.deepEqual(jan.map(c.getWeekNumber), [53, 1, 2, 3, 4])
  assert.deepEqual(c.getMonthMondays(2025, 11).map(c.getWeekNumber), [49, 50, 51, 52, 1])
})

test('Urlaub über den Jahreswechsel wird auf beide Jahre verteilt', () => {
  const v = { id: 1, type: 'Urlaub', startDate: '2026-12-28', endDate: '2027-01-05' }
  const all = [v,
    { id: 2, type: 'Feiertag', startDate: '2026-12-31', endDate: '2026-12-31', halfDay: true },
    { id: 3, type: 'Feiertag', startDate: '2027-01-01', endDate: '2027-01-01' }]
  assert.equal(c.countAbsenceWorkDaysInYear(v, 2026, settings.workDays, all), 3.5)
  assert.equal(c.countAbsenceWorkDaysInYear(v, 2027, settings.workDays, all), 2)
  assert.equal(c.countAbsenceWorkDaysInYear(v, 2028, settings.workDays, all), 0)
})

test('CSV-Werte in ISO- und Excel-Schreibweise', () => {
  for (const s of ['2026-01-05', '05.01.2026', '5.1.26', ' 2026-01-05 ']) assert.equal(c.parseCsvDate(s), '2026-01-05')
  for (const s of ['', undefined, '31.02.2026', 'halb', '08:00']) assert.equal(c.parseCsvDate(s), null)
  for (const s of ['08:00', '8:00', '08:00:00']) assert.equal(c.parseCsvTime(s), '08:00')
  for (const s of ['', '25:00', 'halb']) assert.equal(c.parseCsvTime(s), null)
  assert.equal(c.parseCsvNumber('1,25'), 1.25)
  assert.equal(c.parseCsvNumber('-2.5'), -2.5)
})

test('Formatierung', () => {
  assert.equal(c.formatDuration(479.99999), '8Std. 0Min.')
  assert.equal(c.formatDuration(0.9999), '1Min. 0Sek.')
  assert.equal(c.formatSigned(-90), '-1Std. 30Min.')
  assert.equal(c.formatSigned(90), '+1Std. 30Min.')
})

test('Bundesland-Wechsel: nur automatische Feiertage ab Stichtag', () => {
  const nw = getMissingHolidays([], [2026], 'NW')
  const own = { type: 'Feiertag', startDate: '2026-02-16', endDate: '2026-02-16', note: 'Rosenmontag' }
  const all = [...nw, own]
  assert.deepEqual(getStaleHolidays(all, 'BE').map(v => v.note), ['Fronleichnam', 'Allerheiligen'])
  assert.deepEqual(getStaleHolidays(all, 'BE', '2026-07-01').map(v => v.note), ['Allerheiligen'])
  assert.deepEqual(getMissingHolidays(all, [2026], 'BE').map(v => v.note), ['Internationaler Frauentag'])
  assert.deepEqual(getMissingHolidays(all, [2026], 'BE', '2026-07-01'), [])
  assert.deepEqual(getStaleHolidays(all, 'NW'), [])
  assert.deepEqual(getMissingHolidays(all, [2026], 'NW'), [])
})
