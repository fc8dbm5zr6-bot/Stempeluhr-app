import { useState, useMemo } from 'react'
import { useTimer } from '../hooks/useTimer'
import { useSettings } from '../hooks/useTimeEntries'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { formatDuration, formatSigned, formatTime, getDailyTargetForDate, getDayBalance, getOvertimeBalance, getWorkSummary, isBreakRuleDisabled, calculatePauseMinutes, toDateStr, countAbsenceWorkDays, countAbsenceWorkDaysInYear, getRequiredPause, MAX_WORK_MINUTES, MIN_REST_HOURS } from '../utils/calculations'
import { useVacations, useAllVacations, useOvertimeAdjustments } from '../hooks/useTimeEntries'
import EditEntryModal from './EditEntryModal'

function pad(n) {
  return String(n).padStart(2, '0')
}

function formatElapsed(totalSeconds) {
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = totalSeconds % 60
  return `${pad(h)}:${pad(m)}:${pad(s)}`
}

export default function Timer({ onShowDay, onShowVacations, onAddAbsence, onShowOvertime }) {
  const { status, elapsed, now, openEntry, forgottenEntries, todayEntries, start, pause, resume, stop } = useTimer()
  const settings = useSettings()
  const [editingEntry, setEditingEntry] = useState(null)
  const currentYear = new Date().getFullYear()
  const allEntries = useLiveQuery(() => db.timeEntries.toArray(), [], [])
  const allVacations = useAllVacations()
  const yearVacations = useVacations(currentYear)
  const adjustments = useOvertimeAdjustments()

  const workDays = settings?.workDays || [1, 2, 3, 4, 5]
  const today = toDateStr(new Date())
  // Tag, zu dem die angezeigte Zeit gehört (bei Nachtschicht der Vortag)
  const activeDate = openEntry?.date || today
  const fullTargetMin = getDailyTargetForDate(activeDate, settings)
  const overrides = settings?.vacationOverrides || {}
  const vacationDaysTotal = overrides[String(currentYear)] !== undefined
    ? overrides[String(currentYear)]
    : (settings?.vacationDaysPerYear || 30)

  const { worked: totalWorkedMin, gross: grossMin, raw: rawWorkedMin, pause: breakMin, deduction: pauseDeduction } =
    getWorkSummary(todayEntries, activeDate, settings, now)
  const breakRuleOff = isBreakRuleDisabled(activeDate)
  const pauseMin = calculatePauseMinutes(todayEntries || []) + (status === 'paused' ? elapsed / 60 : 0)
  const { target, balance: diffMin } = getDayBalance(activeDate, totalWorkedMin, allVacations, workDays, fullTargetMin)
  // An halben freien Tagen zählt das halbe Soll, an ganz freien Tagen bleibt das volle als Orientierung
  const dailyTargetMin = target || fullTargetMin
  const percent = dailyTargetMin > 0 ? Math.min(Math.round((totalWorkedMin / dailyTargetMin) * 100), 999) : 0

  const nowDate = new Date()
  // Eine noch fehlende Mindestpause verschiebt den Feierabend
  const missingPause = settings?.mandatoryBreaksEnabled && !breakRuleOff
    ? Math.max(0, getRequiredPause(dailyTargetMin) - breakMin - pauseDeduction) : 0
  const openTargetMin = dailyTargetMin - totalWorkedMin
  const remainingMin = openTargetMin > 0 ? openTargetMin + missingPause : 0
  const finishTime = new Date(nowDate.getTime() + remainingMin * 60000)
  const finishStr = `${pad(finishTime.getHours())}:${pad(finishTime.getMinutes())}`

  const diffColor = diffMin >= 0 ? 'var(--green)' : 'var(--red)'

  const totalDaySeconds = Math.round(grossMin * 60)
  const timerDisplay = formatElapsed(totalDaySeconds)

  const overtimeBalance = useMemo(
    () => getOvertimeBalance(allEntries, allVacations, settings, adjustments, today),
    [allEntries, allVacations, settings, adjustments, today]
  )

  const timelineEntries = (todayEntries || []).filter(e => e.startTime && e.endTime)
  let timelineStart = null
  let timelineEnd = null
  if (timelineEntries.length > 0) {
    const starts = timelineEntries.map(e => new Date(e.startTime).getTime())
    const ends = timelineEntries.map(e => new Date(e.endTime).getTime())
    timelineStart = Math.min(...starts)
    timelineEnd = Math.max(...ends)
  }
  if (status === 'running' && todayEntries) {
    const openEntry = todayEntries.find(e => !e.endTime && e.type === 'work')
    if (openEntry) {
      const s = new Date(openEntry.startTime).getTime()
      if (!timelineStart || s < timelineStart) timelineStart = s
      timelineEnd = Date.now()
    }
  }
  const timelineRange = timelineEnd && timelineStart ? timelineEnd - timelineStart : 1
  const usedVacationDays = yearVacations
    .filter(v => v.type === 'Urlaub')
    .reduce((sum, v) => sum + countAbsenceWorkDaysInYear(v, currentYear, workDays, allVacations), 0)
  const remainingVacationDays = vacationDaysTotal - usedVacationDays
  const plannedFzaMinutes = (allVacations || [])
    .filter(v => v.type === 'Freizeitausgleich' && v.endDate >= today)
    .reduce((sum, v) => {
      // Nur ab heute: vergangene Tage sind schon im Zeitkonto abgezogen.
      // Tageweise, weil sich das Soll durch Teilzeit ändern kann; Feiertage kosten nichts
      let mins = 0
      for (let d = new Date((v.startDate > today ? v.startDate : today) + 'T12:00:00'); toDateStr(d) <= v.endDate; d.setDate(d.getDate() + 1)) {
        const ds = toDateStr(d)
        mins += countAbsenceWorkDays(ds, ds, workDays, allVacations, v.id, v.halfDay) * getDailyTargetForDate(ds, settings)
      }
      return sum + mins
    }, 0)
  const overtimeAfterFza = overtimeBalance - plannedFzaMinutes

  return (
    <div className="page">
      {/* Zeitkonto */}
      <button onClick={() => onShowOvertime && onShowOvertime()} style={{
        width: '100%', background: 'var(--card)', borderRadius: 12, padding: '10px 14px',
        marginBottom: 8, border: 'none', cursor: 'pointer', color: 'var(--text)',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '3px 0' }}>
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Zeitkonto</span>
          <span style={{ fontSize: 16, fontWeight: 600, color: overtimeBalance >= 0 ? 'var(--green)' : 'var(--red)' }}>
            {formatSigned(overtimeBalance)}
          </span>
        </div>
        {plannedFzaMinutes > 0 && (<>
          <div style={{ borderBottom: '1px solid var(--divider)', margin: '2px 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '3px 0' }}>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Verplant</span>
            <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--orange)' }}>
              -{formatDuration(plannedFzaMinutes)}
            </span>
          </div>
          <div style={{ borderBottom: '1px solid var(--divider)', margin: '2px 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '3px 0' }}>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Verfügbar</span>
            <span style={{ fontSize: 14, fontWeight: 600, color: overtimeAfterFza >= 0 ? 'var(--green)' : 'var(--red)' }}>
              {formatSigned(overtimeAfterFza)}
            </span>
          </div>
        </>)}
      </button>

      {/* Urlaub */}
      <button onClick={() => onShowVacations && onShowVacations()} style={{
        width: '100%', background: 'var(--card)', borderRadius: 12, padding: '10px 14px',
        marginBottom: 12, border: 'none', cursor: 'pointer', color: 'var(--text)',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      }}>
        <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Urlaub</span>
        <span style={{ fontSize: 16, fontWeight: 600 }}>
          {remainingVacationDays}/{vacationDaysTotal}
        </span>
      </button>

      {/* Vergessene Einträge */}
      {forgottenEntries.map(e => (
        <button key={e.id} onClick={() => setEditingEntry(e)} style={{
          width: '100%', background: 'rgba(255, 159, 10, 0.12)', borderRadius: 12, padding: '10px 14px',
          marginBottom: 12, border: '1px solid var(--orange)', cursor: 'pointer', color: 'var(--text)', textAlign: 'left', fontSize: 13,
        }}>
          ⚠ {e.type === 'pause' ? 'Pause' : 'Arbeitszeit'} vom {new Date(e.date + 'T12:00:00').toLocaleDateString('de-DE')} ab {formatTime(e.startTime)} wurde nicht beendet. <span style={{ color: 'var(--orange)', fontWeight: 600 }}>Nachtragen</span>
        </button>
      ))}

      {/* Timer display */}
      <div style={{ textAlign: 'center', marginTop: 0, marginBottom: 8 }}>
        <div style={{
          fontSize: 64,
          fontWeight: 200,
          fontVariantNumeric: 'tabular-nums',
          letterSpacing: -2,
          color: 'var(--text)',
        }}>
          {timerDisplay}
        </div>
      </div>

      {/* Percentage + timeline */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        <span style={{ fontSize: 18, fontWeight: 600, minWidth: 50 }}>{percent} %</span>
        <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Heute</span>
      </div>

      {timelineStart && (
        <div style={{
          height: 20,
          background: '#2c2c2e',
          borderRadius: 10,
          overflow: 'hidden',
          position: 'relative',
          marginBottom: 8,
          display: 'flex',
        }}>
          {timelineEntries.map((entry, i) => {
            const s = new Date(entry.startTime).getTime()
            const e = new Date(entry.endTime).getTime()
            const left = ((s - timelineStart) / timelineRange) * 100
            const width = ((e - s) / timelineRange) * 100
            return (
              <div key={i} style={{
                position: 'absolute',
                left: `${left}%`,
                width: `${Math.max(width, 0.5)}%`,
                height: '100%',
                background: entry.type === 'pause' ? '#5e5ce6' : 'var(--olive)',
                borderRadius: 2,
              }} />
            )
          })}
          {status === 'running' && todayEntries && (() => {
            const openEntry = todayEntries.find(e => !e.endTime && e.type === 'work')
            if (!openEntry) return null
            const s = new Date(openEntry.startTime).getTime()
            const left = ((s - timelineStart) / timelineRange) * 100
            const width = ((Date.now() - s) / timelineRange) * 100
            return (
              <div style={{
                position: 'absolute',
                left: `${left}%`,
                width: `${Math.max(width, 0.5)}%`,
                height: '100%',
                background: 'var(--olive)',
                borderRadius: 2,
              }} />
            )
          })()}
        </div>
      )}

      {timelineStart && (
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-secondary)', marginBottom: 24 }}>
          <span>{formatTime(new Date(timelineStart))}</span>
          {timelineEnd && <span>{formatTime(new Date(timelineEnd))}</span>}
        </div>
      )}

      {/* Info tiles */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 32 }}>
        <div style={{
          flex: 1, background: 'var(--card)', borderRadius: 12, padding: 12, textAlign: 'center',
        }}>
          <div style={{ fontSize: 20, fontWeight: 600 }}>{finishStr}</div>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 4 }}>Fertig um</div>
        </div>
        <div style={{
          flex: 1, background: 'var(--card)', borderRadius: 12, padding: 12, textAlign: 'center',
        }}>
          <div style={{ fontSize: 20, fontWeight: 600, color: diffColor }}>
            {formatSigned(diffMin)}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 4 }}>Differenz</div>
        </div>
        <div style={{
          flex: 1, background: 'var(--card)', borderRadius: 12, padding: 12, textAlign: 'center',
        }}>
          <div style={{ fontSize: 20, fontWeight: 600 }}>{formatDuration(pauseMin)}</div>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 4 }}>Pause</div>
        </div>
      </div>

      {/* Rest period info */}
      {(settings?.restPeriodsEnabled || settings?.mandatoryBreaksEnabled) && (todayEntries || []).length > 0 && (() => {
        const lastEnd = [...(todayEntries || [])].filter(e => e.endTime).map(e => new Date(e.endTime).getTime()).sort().reverse()[0]
        const restUntil = lastEnd ? new Date(lastEnd + MIN_REST_HOURS * 3600000) : null
        const requiredPause = getRequiredPause(rawWorkedMin)
        const nearMax = rawWorkedMin > MAX_WORK_MINUTES - 60
        const showRest = settings?.restPeriodsEnabled
        const showBreaks = settings?.mandatoryBreaksEnabled && !breakRuleOff
        const hasContent = (showRest && restUntil && status === 'idle') || (showRest && nearMax && status === 'running') || (showBreaks && requiredPause > 0 && breakMin < requiredPause)
        if (!hasContent) return null
        return (
          <div style={{ background: 'var(--card)', borderRadius: 12, padding: '10px 14px', marginBottom: 12 }}>
            {showRest && restUntil && status === 'idle' && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                <span style={{ color: 'var(--text-secondary)' }}>🛏 Ruhezeit bis</span>
                <span style={{ color: 'var(--orange)' }}>{pad(restUntil.getHours())}:{pad(restUntil.getMinutes())} Uhr</span>
              </div>
            )}
            {showRest && nearMax && status === 'running' && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                <span style={{ color: 'var(--text-secondary)' }}>🛏 Max. Arbeitszeit</span>
                <span style={{ color: 'var(--red)' }}>{rawWorkedMin >= MAX_WORK_MINUTES ? '10h erreicht!' : `noch ${Math.ceil(MAX_WORK_MINUTES - rawWorkedMin)}min`}</span>
              </div>
            )}
            {showBreaks && requiredPause > 0 && breakMin < requiredPause && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
                <span style={{ color: 'var(--text-secondary)' }}>⏸ Mindestpause</span>
                <span style={{ color: 'var(--orange)' }}>{requiredPause}min ({pauseDeduction > 0 ? `${Math.ceil(pauseDeduction)}min abgezogen` : `noch ${Math.ceil(requiredPause - breakMin)}min`})</span>
              </div>
            )}
          </div>
        )
      })()}

      {/* Action buttons */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
        {status === 'idle' && (
          <>
            <button onClick={start} style={{
              flex: 1, padding: '18px 0', borderRadius: 14, border: 'none',
              background: 'var(--green)', color: '#000', fontSize: 20, fontWeight: 600,
              cursor: 'pointer',
            }}>
              Start
            </button>
            <button onClick={() => onShowDay(today)} style={clockBtnStyle}>⏱</button>
          </>
        )}
        {status === 'running' && (
          <>
            <button onClick={stop} style={{
              flex: 1, padding: '18px 0', borderRadius: 14, border: 'none',
              background: 'var(--red)', color: '#fff', fontSize: 20, fontWeight: 600,
              cursor: 'pointer',
            }}>
              Stopp
            </button>
            <button onClick={pause} style={{
              flex: 1, padding: '18px 0', borderRadius: 14, border: 'none',
              background: 'var(--orange)', color: '#000', fontSize: 20, fontWeight: 600,
              cursor: 'pointer',
            }}>
              Pause
            </button>
            <button onClick={() => {
              const open = (todayEntries || []).find(e => !e.endTime)
              if (open) setEditingEntry(open)
              else onShowDay(today)
            }} style={clockBtnStyle}>⏱</button>
          </>
        )}
        {status === 'paused' && (
          <>
            <button onClick={stop} style={{
              flex: 1, padding: '18px 0', borderRadius: 14, border: 'none',
              background: 'var(--red)', color: '#fff', fontSize: 20, fontWeight: 600,
              cursor: 'pointer',
            }}>
              Stopp
            </button>
            <button onClick={resume} style={{
              flex: 1, padding: '18px 0', borderRadius: 14, border: 'none',
              background: 'var(--green)', color: '#000', fontSize: 20, fontWeight: 600,
              cursor: 'pointer',
            }}>
              Weiter
            </button>
            <button onClick={() => {
              const open = (todayEntries || []).find(e => !e.endTime)
              if (open) setEditingEntry(open)
              else onShowDay(today)
            }} style={clockBtnStyle}>⏱</button>
          </>
        )}
      </div>

      {/* Secondary buttons */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button onClick={() => onShowDay(today)} style={{
          width: '100%', padding: '14px 0', borderRadius: 14, border: '1px solid #3a3a3c',
          background: 'transparent', color: 'var(--text)', fontSize: 15,
          cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        }}>
          <span>◑</span> Tagesübersicht
        </button>
        <button onClick={() => onAddAbsence && onAddAbsence()} style={{
          width: '100%', padding: '14px 0', borderRadius: 14, border: '1px solid #3a3a3c',
          background: 'transparent', color: 'var(--text)', fontSize: 15,
          cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        }}>
          <span>📅</span> Abwesenheit eintragen
        </button>
      </div>

      {editingEntry && (
        <EditEntryModal
          entry={editingEntry}
          date={editingEntry.date}
          needsEnd={forgottenEntries.some(e => e.id === editingEntry.id)}
          onClose={() => setEditingEntry(null)}
          onDelete={async () => {
            await db.timeEntries.delete(editingEntry.id)
            setEditingEntry(null)
          }}
        />
      )}
    </div>
  )
}

const clockBtnStyle = {
  width: 56, padding: '18px 0', borderRadius: 14, border: 'none',
  background: '#3a3a3c', color: 'var(--text)', fontSize: 22,
  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
}
