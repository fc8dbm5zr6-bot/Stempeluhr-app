import { useState } from 'react'
import { useSettings, useOvertimeAdjustments } from '../hooks/useTimeEntries'
import { db, initDefaults } from '../db'
import { exportAll, importAll, saveImport, downloadSample } from '../utils/csv'
import { useLiveQuery } from 'dexie-react-hooks'
import VacationManager from './VacationManager'
import OvertimeAccount from './OvertimeAccount'
import YearSummary from './YearSummary'
import PartTimeManager from './PartTimeManager'
import { getFeiertage, getBundeslaender } from '../utils/feiertage'
import { toDateStr } from '../utils/calculations'
import { isWebApp, reloadWithUpdate } from '../utils/appUpdate'

const APP_VERSION = '1.4.3'

const DAY_LABELS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const DAY_VALUES = [1, 2, 3, 4, 5, 6, 7]

export default function Settings() {
  const settings = useSettings()
  const [showVacations, setShowVacations] = useState(false)
  const [showOvertime, setShowOvertime] = useState(false)
  const [showYearSummary, setShowYearSummary] = useState(false)
  const [showPartTime, setShowPartTime] = useState(false)
  const [hoursChangeDialog, setHoursChangeDialog] = useState(null)
  const [editPlan, setEditPlan] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [showTheme, setShowTheme] = useState(false)
  const [themeMode, setThemeMode] = useState(() => { try { return localStorage.getItem('themeMode') || 'system' } catch { return 'system' } })

  const [hoursDraft, setHoursDraft] = useState(null)
  const adjustments = useOvertimeAdjustments()
  const allEntries = useLiveQuery(() => db.timeEntries.toArray()) || []
  const allVacations = useLiveQuery(() => db.vacations.toArray()) || []

  if (!settings) return null
  const giftedDays = !!settings.halfDaysGifted

  async function updateSetting(key, value) {
    await db.settings.update(settings.id, { [key]: value })
  }

  function toggleDay(day) {
    const current = settings.workDays || [1, 2, 3, 4, 5]
    const next = current.includes(day)
      ? current.filter(d => d !== day)
      : [...current, day].sort((a, b) => a - b)
    updateSetting('workDays', next)
  }

  async function handleExport() {
    exportAll(allEntries, allVacations, settings, adjustments)
  }

  async function handleImport() {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.csv'
    input.onchange = async (e) => {
      const file = e.target.files?.[0]
      if (!file) return
      try {
        const data = await importAll(file)
        const added = await saveImport(db, data)
        const msg = []
        if (added.entries > 0) msg.push(`${added.entries} Zeiteinträge`)
        if (added.vacations > 0) msg.push(`${added.vacations} Abwesenheiten`)
        if (added.adjustments > 0) msg.push(`${added.adjustments} Korrekturen`)
        if (added.partTimePeriods > 0) msg.push(`${added.partTimePeriods} Teilzeit-Zeiträume`)
        if (data.settings) msg.push('Einstellungen')
        const skipped = added.skipped > 0 ? `\n${added.skipped} bereits vorhandene Einträge übersprungen` : ''
        alert((msg.length > 0 ? `Importiert: ${msg.join(', ')}` : 'Keine neuen Daten gefunden') + skipped)
      } catch (err) {
        console.error('Import fehlgeschlagen:', err)
        alert('Import fehlgeschlagen. Es wurde nichts geändert.')
      }
    }
    input.click()
  }

  if (showVacations) return <VacationManager onClose={() => setShowVacations(false)} />
  if (showOvertime) return <OvertimeAccount onClose={() => setShowOvertime(false)} />
  if (showYearSummary) return <YearSummary onClose={() => setShowYearSummary(false)} />
  if (showPartTime) return <PartTimeManager settings={settings} onClose={() => setShowPartTime(false)} updateSetting={updateSetting} />

  return (
    <div className="page">
      <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 24 }}>Einstellungen</h1>

      {/* Jobs */}
      <SectionHeader>Dein Job</SectionHeader>
      <div style={{ background: 'var(--card)', borderRadius: 12, marginBottom: 24 }}>
        <button onClick={() => setEditPlan(!editPlan)} style={menuItemStyle}>
          <span>📋 {settings.planName || 'Mein Job'}</span>
          <span style={{ color: 'var(--text-secondary)' }}>{editPlan ? '▼' : '›'}</span>
        </button>
      </div>

      {editPlan && (<>
        <div style={{ background: 'var(--card)', borderRadius: 12, padding: 16, marginBottom: 24 }}>
          {/* Plan name */}
          <label style={labelStyle}>Name</label>
          <input
            type="text"
            value={settings.planName || ''}
            onChange={e => updateSetting('planName', e.target.value)}
            style={inputStyle}
          />

          {/* Weekly hours */}
          <label style={{ ...labelStyle, marginTop: 16 }}>Wochenstunden</label>
          {(() => {
            const today = toDateStr(new Date())
            const activePT = (settings.partTimePeriods || []).find(p => today >= p.startDate && today <= p.endDate)
            if (activePT) return (
              <div style={{ background: 'rgba(10, 132, 255, 0.1)', borderRadius: 8, padding: '8px 12px', marginBottom: 8, fontSize: 13, color: 'var(--blue)' }}>
                ◑ Teilzeit aktiv: {activePT.hours}h/Woche{activePT.note ? ` (${activePT.note})` : ''}
              </div>
            )
            return null
          })()}
          <input
            type="number"
            value={hoursDraft ?? settings.weeklyHours}
            onChange={e => setHoursDraft(e.target.value)}
            onBlur={() => {
              // Erst nach dem Tippen fragen, nicht schon bei der ersten Ziffer
              const val = Number(hoursDraft)
              setHoursDraft(null)
              if (val > 0 && val !== settings.weeklyHours) setHoursChangeDialog(val)
            }}
            onKeyDown={e => { if (e.key === 'Enter') e.target.blur() }}
            style={inputStyle}
            min={0}
            max={168}
            step={0.5}
          />

          {/* Bundesland */}
          <label style={{ ...labelStyle, marginTop: 16 }}>Bundesland (Feiertage)</label>
          <select
            value={settings.bundesland || 'NW'}
            onChange={async e => {
              const newBl = e.target.value
              const oldBl = settings.bundesland || 'NW'
              if (newBl === oldBl) return
              const choice = prompt('Feiertage ändern?\n1 = Rückwirkend (alle ersetzen)\n2 = Nur Zukunft\n3 = Abbrechen')
              if (choice === '3' || !choice) return
              await updateSetting('bundesland', newBl)
              const today = toDateStr(new Date())
              const existing = await db.vacations.where('type').equals('Feiertag').toArray()
              if (choice === '1') {
                for (const v of existing) await db.vacations.delete(v.id)
              } else {
                for (const v of existing) { if (v.startDate >= today) await db.vacations.delete(v.id) }
              }
              const thisYear = new Date().getFullYear()
              const years = [thisYear, thisYear + 1, thisYear + 2]
              const remaining = await db.vacations.where('type').equals('Feiertag').toArray()
              for (const y of years) {
                const feiertage = getFeiertage(y, newBl)
                for (const ft of feiertage) {
                  if (choice === '2' && ft.date < today) continue
                  const exists = remaining.some(v => v.startDate === ft.date && v.endDate === ft.date)
                  if (!exists) await db.vacations.add({ startDate: ft.date, endDate: ft.date, type: 'Feiertag', note: ft.name, halfDay: ft.halfDay || false })
                }
              }
              try { localStorage.setItem('lastFeiertagSync', 'force') } catch {}
              alert('Feiertage aktualisiert')
            }}
            style={inputStyle}
          >
            {getBundeslaender().map(bl => (
              <option key={bl.code} value={bl.code}>{bl.name}</option>
            ))}
          </select>
          <button onClick={async () => {
            const bl = settings.bundesland || 'NW'
            const year = new Date().getFullYear()
            const years = [year, year + 1]
            let added = 0
            for (const y of years) {
              const feiertage = getFeiertage(y, bl)
              const existing = await db.vacations.where('type').equals('Feiertag').toArray()
              for (const ft of feiertage) {
                const exists = existing.some(v => v.startDate === ft.date && v.endDate === ft.date)
                if (!exists) {
                  await db.vacations.add({ startDate: ft.date, endDate: ft.date, type: 'Feiertag', note: ft.name, halfDay: ft.halfDay || false })
                  added++
                }
              }
            }
            const blName = getBundeslaender().find(b => b.code === bl)?.name || bl
            alert(`${added} Feiertage für ${year} und ${year + 1} eingetragen (${blName})`)
          }} style={{
            marginTop: 8, padding: '10px 0', borderRadius: 8, border: 'none', width: '100%',
            background: 'var(--blue)', color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer',
          }}>Feiertage synchronisieren</button>

          {/* Heiligabend/Silvester */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, marginBottom: 8 }}>
            <div>
              <div style={{ fontSize: 14 }}>24.12. + 31.12. geschenkt</div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{giftedDays ? 'Ganzer Tag frei, kostet keinen Urlaub' : 'Halber Feiertag, andere Hälfte Urlaub oder Arbeit'}</div>
            </div>
            <button onClick={() => updateSetting('halfDaysGifted', !giftedDays)} style={{
              width: 51, height: 31, borderRadius: 16, border: 'none',
              background: giftedDays ? 'var(--purple)' : 'var(--text-muted)',
              position: 'relative', cursor: 'pointer', transition: 'background 0.3s',
            }}>
              <div style={{
                width: 27, height: 27, borderRadius: 14, background: '#fff',
                position: 'absolute', top: 2, left: giftedDays ? 22 : 2, transition: 'left 0.3s',
              }} />
            </button>
          </div>

          {/* Vacation days */}
          <label style={{ ...labelStyle, marginTop: 16 }}>Urlaubstage pro Jahr</label>
          <input
            type="number"
            value={settings.vacationDaysPerYear || 30}
            onChange={e => updateSetting('vacationDaysPerYear', Number(e.target.value))}
            style={inputStyle}
            min={0}
            max={365}
          />

          {/* Workdays */}
          <label style={{ ...labelStyle, marginTop: 16 }}>Wochentage</label>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            {DAY_VALUES.map((day, i) => {
              const active = (settings.workDays || [1, 2, 3, 4, 5]).includes(day)
              return (
                <button
                  key={day}
                  onClick={() => toggleDay(day)}
                  style={{
                    width: 40, height: 40, borderRadius: 20,
                    border: `2px solid ${active ? 'var(--olive)' : '#3a3a3c'}`,
                    background: active ? 'var(--olive)' : 'transparent',
                    color: active ? '#000' : 'var(--text-secondary)',
                    fontWeight: 600, fontSize: 13, cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}
                >
                  {DAY_LABELS[i]}
                </button>
              )
            })}
          </div>
        </div>

        {/* Zuschläge */}
        <div style={{ background: 'var(--card)', borderRadius: 12, padding: 16, marginTop: 12 }}>
          <label style={labelStyle}>Zeitzuschläge (max. 4)</label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(settings.multipliers || [1, 1.25, 1.5, 2]).map((m, i) => (
              <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="number"
                  value={m}
                  step="0.01"
                  min="0.5"
                  max="5"
                  onChange={e => {
                    const val = parseFloat(e.target.value)
                    if (!isNaN(val) && val > 0) {
                      const newMults = [...(settings.multipliers || [1, 1.25, 1.5, 2])]
                      newMults[i] = val
                      updateSetting('multipliers', newMults)
                    }
                  }}
                  style={{ ...inputStyle, width: 80, textAlign: 'center', flex: 'none' }}
                />
                <span style={{ flex: 1, fontSize: 13, color: 'var(--text-secondary)' }}>
                  {m === 1 ? 'Normal' : `+${Math.round((m - 1) * 100)}% Zuschlag`}
                </span>
                {(settings.multipliers || []).length > 1 && (
                  <button onClick={() => {
                    const newMults = [...(settings.multipliers || [1, 1.25, 1.5, 2])]
                    newMults.splice(i, 1)
                    updateSetting('multipliers', newMults)
                  }} style={{
                    width: 32, height: 32, borderRadius: 8, border: 'none',
                    background: 'transparent', color: 'var(--red)', fontSize: 18, cursor: 'pointer',
                  }}>✕</button>
                )}
              </div>
            ))}
          </div>
          {(settings.multipliers || [1, 1.25, 1.5, 2]).length < 4 && (
            <button onClick={() => {
              const mults = [...(settings.multipliers || [1, 1.25, 1.5, 2])]
              mults.push(1)
              updateSetting('multipliers', mults)
            }} style={{
              width: '100%', marginTop: 8, padding: '8px 0', borderRadius: 8,
              border: '1px dashed var(--divider)', background: 'transparent',
              color: 'var(--text-secondary)', fontSize: 14, cursor: 'pointer',
            }}>+ Zuschlag hinzufügen</button>
          )}
        </div>
      </>)}

      {/* Daten */}
      <SectionHeader>Daten</SectionHeader>
      <div style={{ background: 'var(--card)', borderRadius: 12, marginBottom: 24 }}>
        <button onClick={handleExport} style={menuItemStyle}>
          <span>📄 Alle Daten als CSV exportieren</span>
          <span style={{ color: 'var(--text-secondary)' }}>›</span>
        </button>
        <div style={{ borderBottom: '1px solid var(--divider)', marginLeft: 16, marginRight: 16 }} />
        <button onClick={handleImport} style={menuItemStyle}>
          <span>📥 Daten aus CSV importieren</span>
          <span style={{ color: 'var(--text-secondary)' }}>›</span>
        </button>
        <div style={{ borderBottom: '1px solid var(--divider)', marginLeft: 16, marginRight: 16 }} />
        <button onClick={downloadSample} style={menuItemStyle}>
          <span>📋 Musterdatei für den Import</span>
          <span style={{ color: 'var(--text-secondary)' }}>›</span>
        </button>
      </div>

      {/* Darstellung */}
      <SectionHeader>Darstellung</SectionHeader>
      <div style={{ background: 'var(--card)', borderRadius: 12, marginBottom: 24 }}>
        <button onClick={() => setShowTheme(!showTheme)} style={menuItemStyle}>
          <span>🌗 Erscheinungsbild</span>
          <span style={{ color: 'var(--text-secondary)' }}>{showTheme ? '▼' : '›'}</span>
        </button>
        {showTheme && (
          <div style={{ padding: '0 16px 12px' }}>
            {[
              { value: 'system', label: 'System (automatisch)' },
              { value: 'dark', label: 'Dunkel' },
              { value: 'light', label: 'Hell' },
            ].map(opt => (
              <button key={opt.value} onClick={() => {
                setThemeMode(opt.value)
                try { localStorage.setItem('themeMode', opt.value) } catch {}
                const root = document.documentElement
                if (opt.value === 'dark') root.setAttribute('data-theme', 'dark')
                else if (opt.value === 'light') root.setAttribute('data-theme', 'light')
                else root.removeAttribute('data-theme')
              }} style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                width: '100%', padding: '12px 0', background: 'none', border: 'none',
                borderBottom: opt.value !== 'light' ? '1px solid var(--divider)' : 'none',
                color: 'var(--text)', fontSize: 15, cursor: 'pointer', textAlign: 'left',
              }}>
                <span>{opt.label}</span>
                {themeMode === opt.value && <span style={{ color: 'var(--blue)', fontSize: 18 }}>✓</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Zeit und Ort */}
      <SectionHeader>Zeit und Ort</SectionHeader>
      <div style={{ background: 'var(--card)', borderRadius: 12, marginBottom: 24 }}>
        <button onClick={() => setShowOvertime(true)} style={menuItemStyle}>
          <span>⏱ Überstundenkonto</span>
          <span style={{ color: 'var(--text-secondary)' }}>›</span>
        </button>
        <div style={{ borderBottom: '1px solid var(--divider)', marginLeft: 16, marginRight: 16 }} />
        <button onClick={() => setShowVacations(true)} style={menuItemStyle}>
          <span>📅 Abwesenheiten</span>
          <span style={{ color: 'var(--text-secondary)' }}>›</span>
        </button>
        <div style={{ borderBottom: '1px solid var(--divider)', marginLeft: 16, marginRight: 16 }} />
        <button onClick={() => setShowPartTime(true)} style={menuItemStyle}>
          <span>◑ Teilzeit</span>
          <span style={{ color: 'var(--text-secondary)' }}>›</span>
        </button>
        <div style={{ borderBottom: '1px solid var(--divider)', marginLeft: 16, marginRight: 16 }} />
        <button onClick={() => setShowYearSummary(true)} style={menuItemStyle}>
          <span>📊 Jahresübersicht</span>
          <span style={{ color: 'var(--text-secondary)' }}>›</span>
        </button>
        <div style={{ borderBottom: '1px solid var(--divider)', marginLeft: 16, marginRight: 16 }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px' }}>
          <div>
            <div style={{ fontSize: 15 }}>⏸ Gesetzliche Pausenzeiten</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Fehlende Pause wird von der Arbeitszeit abgezogen</div>
          </div>
          <button onClick={() => updateSetting('mandatoryBreaksEnabled', !settings.mandatoryBreaksEnabled)} style={{
            width: 51, height: 31, borderRadius: 16, border: 'none',
            background: settings.mandatoryBreaksEnabled ? 'var(--purple)' : 'var(--text-muted)',
            position: 'relative', cursor: 'pointer', transition: 'background 0.3s', flexShrink: 0,
          }}>
            <div style={{
              width: 27, height: 27, borderRadius: 14, background: '#fff',
              position: 'absolute', top: 2, left: settings.mandatoryBreaksEnabled ? 22 : 2, transition: 'left 0.3s',
            }} />
          </button>
        </div>
        <div style={{ borderBottom: '1px solid var(--divider)', marginLeft: 16, marginRight: 16 }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px' }}>
          <div>
            <div style={{ fontSize: 15 }}>🛏 Gesetzliche Ruhezeiten</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>11h Ruhezeit, max. 10h Arbeit</div>
          </div>
          <button onClick={() => updateSetting('restPeriodsEnabled', !settings.restPeriodsEnabled)} style={{
            width: 51, height: 31, borderRadius: 16, border: 'none',
            background: settings.restPeriodsEnabled ? 'var(--purple)' : 'var(--text-muted)',
            position: 'relative', cursor: 'pointer', transition: 'background 0.3s', flexShrink: 0,
          }}>
            <div style={{
              width: 27, height: 27, borderRadius: 14, background: '#fff',
              position: 'absolute', top: 2, left: settings.restPeriodsEnabled ? 22 : 2, transition: 'left 0.3s',
            }} />
          </button>
        </div>
      </div>

      {/* Danger zone */}
      <SectionHeader>Daten</SectionHeader>
      <div style={{ background: 'var(--card)', borderRadius: 12 }}>
        <button onClick={async () => {
          if (confirm('Alle Zeiteinträge löschen? Dies kann nicht rückgängig gemacht werden.')) {
            await db.timeEntries.clear()
            alert('Alle Zeiteinträge gelöscht.')
          }
        }} style={{ ...menuItemStyle, color: 'var(--red)' }}>
          <span>🗑 Alle Zeiteinträge löschen</span>
        </button>
        <div style={{ borderBottom: '1px solid var(--divider)', marginLeft: 16, marginRight: 16 }} />
        <button onClick={async () => {
          if (confirm('ALLE Daten löschen (Zeiteinträge, Abwesenheiten, Einstellungen)? Dies kann nicht rückgängig gemacht werden.')) {
            await db.timeEntries.clear()
            await db.vacations.clear()
            await db.overtimeAdjustments.clear()
            await db.settings.clear()
            // Sonst würden die Feiertage bis zum nächsten Halbjahr fehlen
            try { localStorage.removeItem('lastFeiertagSync') } catch {}
            await initDefaults()
            alert('Alle Daten gelöscht und zurückgesetzt.')
          }
        }} style={{ ...menuItemStyle, color: 'var(--red)' }}>
          <span>🗑 Kompletter Reset (alle Daten)</span>
        </button>
      </div>

      {/* Über */}
      <div style={{ textAlign: 'center', padding: '24px 0 16px', color: 'var(--text-secondary)', fontSize: 13 }}>
        {isWebApp ? (
          <button
            onClick={() => { setUpdating(true); reloadWithUpdate() }}
            disabled={updating}
            style={{ background: 'none', border: 'none', color: 'inherit', font: 'inherit', cursor: 'pointer', padding: '8px 20px' }}
          >
            <div style={{ fontWeight: 600 }}>Stempeluhr</div>
            <div>Version {APP_VERSION}</div>
            <div style={{ color: 'var(--blue)', marginTop: 4 }}>{updating ? 'Wird geladen …' : '↻ Neueste Version laden'}</div>
          </button>
        ) : (
          <>
            <div style={{ fontWeight: 600 }}>Stempeluhr</div>
            <div>Version {APP_VERSION}</div>
          </>
        )}
      </div>

      {hoursChangeDialog && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 300,
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
        }}>
          <div style={{ background: 'var(--card)', borderRadius: 16, padding: 24, width: '100%', maxWidth: 340, textAlign: 'center' }}>
            <div style={{ fontSize: 17, fontWeight: 600, marginBottom: 8 }}>
              Wochenstunden auf {hoursChangeDialog}h ändern?
            </div>
            <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 24, lineHeight: 1.5 }}>
              Soll die Änderung rückwirkend gelten oder erst ab heute?
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button onClick={() => {
                updateSetting('weeklyHours', hoursChangeDialog)
                setHoursChangeDialog(null)
              }} style={{
                padding: '14px 0', borderRadius: 10, border: 'none',
                background: 'var(--orange)', color: '#fff', fontSize: 15, fontWeight: 600, cursor: 'pointer',
              }}>Rückwirkend</button>
              <button onClick={async () => {
                const yesterday = new Date()
                yesterday.setDate(yesterday.getDate() - 1)
                await db.settings.update(settings.id, {
                  weeklyHours: hoursChangeDialog,
                  partTimePeriods: [
                    ...(settings.partTimePeriods || []),
                    { startDate: '2020-01-01', endDate: toDateStr(yesterday), hours: settings.weeklyHours, note: 'Vorherige Arbeitszeit', id: Date.now() },
                  ],
                })
                setHoursChangeDialog(null)
              }} style={{
                padding: '14px 0', borderRadius: 10, border: 'none',
                background: 'var(--green)', color: '#000', fontSize: 15, fontWeight: 600, cursor: 'pointer',
              }}>Ab heute</button>
              <button onClick={() => setHoursChangeDialog(null)} style={{
                padding: '14px 0', borderRadius: 10, border: '1px solid var(--divider)',
                background: 'transparent', color: 'var(--text-secondary)', fontSize: 14, cursor: 'pointer',
              }}>Abbrechen</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SectionHeader({ children }) {
  return (
    <div style={{ fontSize: 13, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: 8, paddingLeft: 4 }}>
      {children}
    </div>
  )
}

const menuItemStyle = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
  width: '100%', padding: '14px 16px', background: 'none', border: 'none',
  color: 'var(--text)', fontSize: 15, cursor: 'pointer', textAlign: 'left',
}

const labelStyle = {
  display: 'block', fontSize: 13, color: 'var(--text-secondary)', marginBottom: 6,
}

const inputStyle = {
  width: '100%', padding: '12px 14px', background: 'var(--bg-input)',
  border: '1px solid var(--divider)', borderRadius: 10, color: 'var(--text)',
  fontSize: 16, outline: 'none', boxSizing: 'border-box',
}
