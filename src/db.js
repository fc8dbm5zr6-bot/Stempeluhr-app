import Dexie from 'dexie'
import { getFeiertage } from './utils/feiertage'

export const db = new Dexie('StempeluhrDB')

db.version(4).stores({
  settings: '++id, planName',
  timeEntries: '++id, date, type',
  vacations: '++id, startDate, endDate, type',
  overtimeAdjustments: '++id, date',
})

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

      for (const y of years) {
        const feiertage = getFeiertage(y, bl)
        for (const ft of feiertage) {
          const exists = cleanExisting.some(v => v.startDate === ft.date && v.endDate === ft.date && v.type === 'Feiertag')
          if (!exists) {
            await db.vacations.add({ startDate: ft.date, endDate: ft.date, type: 'Feiertag', note: ft.name, halfDay: ft.halfDay || false })
          }
        }
      }
      try { localStorage.setItem('lastFeiertagSync', syncKey) } catch {}
    }
  } catch (e) {
    console.error('Feiertag sync error:', e)
  }
}
