import Dexie from 'dexie'
import { getFeiertage, getMissingHolidays, getStaleHolidays } from './utils/feiertage'

export const db = new Dexie('StempeluhrDB')

db.version(4).stores({
  settings: '++id, planName',
  timeEntries: '++id, date, type',
  vacations: '++id, startDate, endDate, type',
  overtimeAdjustments: '++id, date',
})

// Wechselt das Bundesland und tauscht die Feiertage aus.
// from: ab diesem Tag (davor bleibt alles, auch bei späteren Abgleichen), leer = rückwirkend in allen Jahren
export function changeBundesland(settingsId, bundesland, from = '') {
  return db.transaction('rw', db.settings, db.vacations, db.timeEntries, async () => {
    const vacations = await db.vacations.toArray()
    const firstEntry = await db.timeEntries.orderBy('date').first()
    const thisYear = new Date().getFullYear()
    const firstYear = Math.min(thisYear, ...[firstEntry?.date, ...vacations.map(v => v.startDate)]
      .filter(Boolean).map(d => Number(d.slice(0, 4))))
    const years = Array.from({ length: thisYear + 3 - firstYear }, (_, i) => firstYear + i)
    await db.settings.update(settingsId, { bundesland, bundeslandSince: from })
    await db.vacations.bulkDelete(getStaleHolidays(vacations, bundesland, from).map(v => v.id))
    await db.vacations.bulkAdd(getMissingHolidays(vacations, years, bundesland, from))
  })
}

export async function initDefaults() {
  const count = await db.settings.count()
  if (count === 0) {
    await db.settings.add({
      planName: 'Mein Job',
      weeklyHours: 40,
      workDays: [1, 2, 3, 4, 5],
      hoursPerDay: 8,
      vacationDaysPerYear: 30,
      vacationOverrides: {},
      bundesland: 'NW',
      multipliers: [1, 1.25, 1.5, 2],
      restPeriodsEnabled: false,
      mandatoryBreaksEnabled: false,
      halfDaysGifted: false,
    })
  } else {
    const s = await db.settings.toCollection().first()
    const updates = {}
    if (s.vacationDaysPerYear === undefined) updates.vacationDaysPerYear = 30
    if (s.vacationOverrides === undefined) updates.vacationOverrides = {}
    if (s.bundesland === undefined) updates.bundesland = 'NW'
    if (Object.keys(updates).length > 0) {
      await db.settings.update(s.id, updates)
    }
  }

  // Buß- und Bettag wurde früher auf den Donnerstag statt Mittwoch gelegt
  try {
    const wrong = await db.vacations.where('type').equals('Feiertag')
      .filter(v => v.note === 'Buß- und Bettag' && new Date(v.startDate + 'T12:00:00').getDay() === 4)
      .toArray()
    for (const v of wrong) {
      const ft = getFeiertage(Number(v.startDate.slice(0, 4)), 'SN').find(f => f.name === v.note)
      await db.vacations.update(v.id, { startDate: ft.date, endDate: ft.date })
    }
  } catch (e) {
    console.error('Feiertag-Korrektur fehlgeschlagen:', e)
  }

  // "Feiertage synchronisieren" hat Heiligabend/Silvester früher ohne halbtags-Kennzeichen angelegt
  await db.vacations.where('type').equals('Feiertag')
    .filter(v => v.halfDay === undefined && ['Heiligabend', 'Silvester'].includes(v.note))
    .modify({ halfDay: true })

  // Feiertage automatisch synchronisieren (Jan + Jul, für laufendes + 2 Folgejahre)
  try {
    const now = new Date()
    const currentMonth = now.getMonth()
    const syncKey = `${now.getFullYear()}-${currentMonth < 6 ? 'H1' : 'H2'}-v3`
    let lastSync = null
    try { lastSync = localStorage.getItem('lastFeiertagSync') } catch {}

    if (lastSync !== syncKey) {
      const s = await db.settings.toCollection().first()
      const bl = s?.bundesland || 'NW'
      const thisYear = now.getFullYear()
      const years = [thisYear, thisYear + 1, thisYear + 2]
      const existing = await db.vacations.where('type').equals('Feiertag').toArray()

      // Remove duplicates first
      const seen = new Set()
      for (const v of existing) {
        const key = `${v.startDate}_${v.note || v.startDate}`
        if (seen.has(key)) {
          await db.vacations.delete(v.id)
        } else {
          seen.add(key)
        }
      }
      const cleanExisting = await db.vacations.where('type').equals('Feiertag').toArray()

      // Vor einem Wechsel "ab heute" gilt das alte Bundesland, dort nichts nachtragen
      await db.vacations.bulkAdd(getMissingHolidays(cleanExisting, years, bl, s?.bundeslandSince))
      try { localStorage.setItem('lastFeiertagSync', syncKey) } catch {}
    }
  } catch (e) {
    console.error('Feiertag sync error:', e)
  }
}
