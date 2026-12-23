import Papa from 'papaparse'
import { formatTime, toDateStr, parseCsvDate, parseCsvTime, parseCsvNumber } from './calculations'
import { getMissingHolidays, getStaleHolidays } from './feiertage'
import sampleCsv from '../assets/muster-import.csv?raw'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

async function downloadCSV(csvString, filename) {
  const content = '﻿' + csvString

  // Check if running in Capacitor native app
  const isNative = typeof window !== 'undefined' && window.Capacitor && window.Capacitor.isNativePlatform()

  if (isNative) {
    try {
      const result = await Filesystem.writeFile({
        path: filename,
        data: btoa(unescape(encodeURIComponent(content))),
        directory: Directory.Cache,
      })
      await Share.share({
        title: filename,
        url: result.uri,
      })
      return
    } catch (e) {
      console.error('Native share failed:', e)
    }
  }

  // Web: Try Share API with file
  try {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
    const file = new File([blob], filename, { type: 'text/csv' })
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: filename })
      return
    }
  } catch (e) {
    if (e?.name === 'AbortError') return // Nutzer hat das Teilen abgebrochen
  }

  // Web: Download link
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url) }, 100)
}

export function downloadSample() {
  return downloadCSV(sampleCsv, 'stempeluhr_muster-import.csv')
}

// "|" und "=" sind Trennzeichen in der Einstellungszeile
const clean = text => String(text).replace(/[|=]/g, ' ')

export function exportAll(entries, vacations, settings, adjustments) {
  const rows = []

  if (settings) {
    rows.push({
      Typ: 'Einstellung',
      Datum: '',
      Start: '',
      Ende: '',
      Zuschlag: '',
      Kommentar: `planName=${clean(settings.planName || 'Mein Job')}|weeklyHours=${settings.weeklyHours}|workDays=${(settings.workDays || []).join(',')}|vacationDaysPerYear=${settings.vacationDaysPerYear || 30}|bundesland=${settings.bundesland || 'NW'}|bundeslandSince=${settings.bundeslandSince || ''}|multipliers=${(settings.multipliers || []).join(',')}|halfDaysGifted=${settings.halfDaysGifted ? '1' : '0'}|vacationOverrides=${Object.entries(settings.vacationOverrides || {}).map(([y, n]) => `${y}:${n}`).join(',')}|mandatoryBreaksEnabled=${settings.mandatoryBreaksEnabled ? '1' : '0'}|restPeriodsEnabled=${settings.restPeriodsEnabled ? '1' : '0'}`,
    })
  }

  ;(entries || []).forEach(e => {
    rows.push({
      Typ: e.type === 'pause' ? 'Pause' : 'Arbeit',
      Datum: e.date,
      Start: e.startTime ? formatTime(e.startTime) : '',
      Ende: e.endTime ? formatTime(e.endTime) : '',
      Zuschlag: e.multiplier && e.multiplier !== 1 ? String(e.multiplier) : '',
      Kommentar: e.comment || '',
    })
  })

  ;(vacations || []).forEach(v => {
    rows.push({
      Typ: v.type,
      Datum: v.startDate,
      Start: v.halfDay ? 'halb' : '',
      Ende: v.endDate,
      Zuschlag: '',
      Kommentar: v.note || '',
    })
  })

  ;(adjustments || []).forEach(a => {
    rows.push({ Typ: 'Korrektur', Datum: a.date, Start: '', Ende: '', Zuschlag: String(a.hours), Kommentar: a.note || '' })
  })

  ;(settings?.partTimePeriods || []).forEach(p => {
    rows.push({ Typ: 'Teilzeit', Datum: p.startDate, Start: '', Ende: p.endDate, Zuschlag: String(p.hours), Kommentar: p.note || '' })
  })

  const csv = Papa.unparse(rows, { delimiter: ';', columns: ['Typ', 'Datum', 'Start', 'Ende', 'Zuschlag', 'Kommentar'] })
  downloadCSV(csv, `stempeluhr_${toDateStr(new Date())}.csv`)
}

export function importAll(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      delimiter: ';',
      skipEmptyLines: true,
      complete(results) {
        try {
        const entries = []
        const vacations = []
        const adjustments = []
        const partTimePeriods = []
        let settings = null

        for (const row of results.data) {
          const typ = (row.Typ || '').trim()
          const date = parseCsvDate(row.Datum)
          const endDate = parseCsvDate(row.Ende)

          if (typ === 'Einstellung') {
            settings = {}
            ;(row.Kommentar || '').split('|').forEach(pair => {
              const [k, v] = pair.split('=')
              if (k === 'planName') settings.planName = v
              if (k === 'weeklyHours') settings.weeklyHours = Number(v)
              if (k === 'workDays') settings.workDays = v.split(',').map(Number)
              if (k === 'vacationDaysPerYear') settings.vacationDaysPerYear = Number(v)
              if (k === 'bundesland') settings.bundesland = v
              if (k === 'bundeslandSince') settings.bundeslandSince = parseCsvDate(v) || ''
              if (k === 'multipliers' && v) settings.multipliers = v.split(',').map(Number).filter(n => n > 0)
              if (k === 'halfDaysGifted') settings.halfDaysGifted = v === '1'
              if (k === 'mandatoryBreaksEnabled') settings.mandatoryBreaksEnabled = v === '1'
              if (k === 'restPeriodsEnabled') settings.restPeriodsEnabled = v === '1'
              if (k === 'vacationOverrides' && v) {
                settings.vacationOverrides = Object.fromEntries(
                  v.split(',').map(o => o.split(':')).map(([y, n]) => [y, Number(n)])
                )
              }
            })
            continue
          }

          if (typ === 'Korrektur' || typ === 'Teilzeit') {
            const hours = parseCsvNumber(row.Zuschlag)
            if (!date || isNaN(hours)) continue
            if (typ === 'Korrektur') adjustments.push({ date, hours, note: row.Kommentar || '' })
            else if (endDate) partTimePeriods.push({ startDate: date, endDate, hours, note: row.Kommentar || '' })
            continue
          }

          if (typ === 'Arbeit' || typ === 'Pause') {
            const startStr = parseCsvTime(row.Start)
            const endStr = parseCsvTime(row.Ende)
            if (!date || !startStr) continue

            function localISO(dateStr, timeStr) {
              if (!timeStr) return null
              const [h, m] = timeStr.split(':').map(Number)
              const [y, mo, day] = dateStr.split('-').map(Number)
              const d = new Date(y, mo - 1, day, h, m, 0, 0)
              return d.toISOString()
            }

            const startISO = localISO(date, startStr)
            let endISO = localISO(date, endStr)
            if (startISO && endISO && new Date(endISO) < new Date(startISO)) {
              const [y, mo, day] = date.split('-').map(Number)
              const [h, m] = endStr.split(':').map(Number)
              const nextDay = new Date(y, mo - 1, day + 1, h, m, 0, 0)
              endISO = nextDay.toISOString()
            }

            entries.push({
              date,
              startTime: startISO,
              endTime: endISO,
              type: typ === 'Pause' ? 'pause' : 'work',
              multiplier: parseCsvNumber(row.Zuschlag) > 0 ? parseCsvNumber(row.Zuschlag) : 1,
              comment: row.Kommentar || '',
            })
            continue
          }

          if (['Urlaub', 'Freizeitausgleich', 'Krankheit', 'Elternzeit', 'Sonderurlaub', 'Feiertag', 'Krank'].includes(typ)) {
            if (!date) continue
            vacations.push({
              startDate: date,
              endDate: endDate && endDate >= date ? endDate : date,
              type: typ === 'Krank' ? 'Krankheit' : typ,
              halfDay: (row.Start || '').trim() === 'halb',
              note: row.Kommentar || '',
            })
          }
        }

        resolve({ entries, vacations, settings, adjustments, partTimePeriods })
        } catch (e) { reject(e) }
      },
      error: reject,
    })
  })
}

const entryKey = e => [e.type, e.date, e.startTime ? formatTime(e.startTime) : '', e.endTime ? formatTime(e.endTime) : ''].join('_')
const vacationKey = v => [v.type, v.startDate, v.endDate, v.type !== 'Feiertag' && v.halfDay ? 'halb' : ''].join('_')
const adjustmentKey = a => [a.date, a.hours, a.note || ''].join('_')
const partTimeKey = p => [p.startDate, p.endDate, p.hours].join('_')

function withoutExisting(rows, existing, key) {
  const known = new Set(existing.map(key))
  return rows.filter(r => !known.has(key(r)))
}

// Schreibt importierte Daten in die DB. Bereits vorhandene Einträge werden übersprungen,
// damit ein Backup auch mehrfach eingespielt werden kann.
export async function saveImport(db, data) {
  return db.transaction('rw', db.timeEntries, db.vacations, db.overtimeAdjustments, db.settings, async () => {
    const current = await db.settings.toCollection().first()
    const bundesland = data.settings?.bundesland
    const blChanged = !!current && !!bundesland && bundesland !== (current.bundesland || 'NW')
    // Leeres Gerät: Stand der Datei übernehmen. Sonst gilt das neue Bundesland erst ab heute.
    const isRestore = await db.timeEntries.count() === 0
    const since = isRestore ? data.settings?.bundeslandSince || '' : toDateStr(new Date())
    if (blChanged) {
      const stale = getStaleHolidays(await db.vacations.toArray(), bundesland, isRestore ? '' : since)
      await db.vacations.bulkDelete(stale.map(v => v.id))
    }

    const entries = withoutExisting(data.entries, await db.timeEntries.toArray(), entryKey)
    const vacations = withoutExisting(data.vacations, await db.vacations.toArray(), vacationKey)
    const adjustments = withoutExisting(data.adjustments, await db.overtimeAdjustments.toArray(), adjustmentKey)
    await db.timeEntries.bulkAdd(entries)
    await db.vacations.bulkAdd(vacations)
    await db.overtimeAdjustments.bulkAdd(adjustments)

    if (blChanged) {
      const year = new Date().getFullYear()
      await db.vacations.bulkAdd(getMissingHolidays(await db.vacations.toArray(), [year, year + 1, year + 2], bundesland, since))
    }

    let partTimePeriods = []
    if (current) {
      const existing = current.partTimePeriods || []
      partTimePeriods = withoutExisting(data.partTimePeriods, existing, partTimeKey)
      const updates = { ...data.settings }
      if (blChanged) updates.bundeslandSince = since
      else if (!isRestore) delete updates.bundeslandSince
      if (updates.vacationOverrides) updates.vacationOverrides = { ...current.vacationOverrides, ...updates.vacationOverrides }
      if (partTimePeriods.length > 0) {
        updates.partTimePeriods = [...existing, ...partTimePeriods.map((p, i) => ({ ...p, id: Date.now() + i }))]
      }
      if (Object.keys(updates).length > 0) await db.settings.update(current.id, updates)
    }

    const found = data.entries.length + data.vacations.length + data.adjustments.length + data.partTimePeriods.length
    const added = entries.length + vacations.length + adjustments.length + partTimePeriods.length
    return {
      entries: entries.length, vacations: vacations.length, adjustments: adjustments.length,
      partTimePeriods: partTimePeriods.length, skipped: found - added,
    }
  })
}
