import test from 'node:test'
import assert from 'node:assert/strict'
import * as c from '../src/utils/calculations.js'
import { getFeiertage } from '../src/utils/feiertage.js'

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

test('Formatierung', () => {
  assert.equal(c.formatDuration(479.99999), '8Std. 0Min.')
  assert.equal(c.formatDuration(0.9999), '1Min. 0Sek.')
  assert.equal(c.formatSigned(-90), '-1Std. 30Min.')
  assert.equal(c.formatSigned(90), '+1Std. 30Min.')
})
