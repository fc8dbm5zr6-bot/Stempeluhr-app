import { useState, useRef } from 'react'

export default function PartTimeManager({ settings, onClose, updateSetting }) {
  const [addMode, setAddMode] = useState(false)
  const [newHours, setNewHours] = useState('20')
  const [newStart, setNewStart] = useState('')
  const [newEnd, setNewEnd] = useState('')
  const [newNote, setNewNote] = useState('')
  const [calMonth, setCalMonth] = useState(() => ({ year: new Date().getFullYear(), month: new Date().getMonth() }))
  const [selectPhase, setSelectPhase] = useState('start')

  const periods = settings?.partTimePeriods || []
  const touchStart = useRef(null)

  function handleDayTap(ds) {
    if (selectPhase === 'start' || selectPhase === 'done') {
      setNewStart(ds); setNewEnd(ds); setSelectPhase('end')
    } else {
      if (ds < newStart) setNewStart(ds)
      else if (ds === newStart) setSelectPhase('done')
      else { setNewEnd(ds); setSelectPhase('done') }
    }
  }

  function isInRange(ds) { return newStart && newEnd && ds >= newStart && ds <= newEnd }

  const calDays = (() => {
    const first = new Date(calMonth.year, calMonth.month, 1).getDay()
    const offset = first === 0 ? 6 : first - 1
    const dim = new Date(calMonth.year, calMonth.month + 1, 0).getDate()
    const cells = []
    for (let i = 0; i < offset; i++) cells.push(null)
    for (let d = 1; d <= dim; d++) cells.push(d)
    return cells
  })()

  const MON = ['Jan','Feb','Mär','Apr','Mai','Jun','Jul','Aug','Sep','Okt','Nov','Dez']

  async function addPeriod() {
    const hours = parseFloat(newHours)
    if (!newStart || !newEnd || isNaN(hours)) return
    const updated = [...periods, { startDate: newStart, endDate: newEnd, hours, note: newNote, id: Date.now() }]
    await updateSetting('partTimePeriods', updated)
    setAddMode(false); setNewStart(''); setNewEnd(''); setNewNote(''); setSelectPhase('start')
  }

  async function removePeriod(id) {
    await updateSetting('partTimePeriods', periods.filter(p => p.id !== id))
  }

  const sorted = [...periods].sort((a, b) => a.startDate.localeCompare(b.startDate))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}
      onTouchStart={e => { touchStart.current = e.touches[0].clientX }}
      onTouchEnd={e => {
        if (touchStart.current !== null && e.changedTouches[0].clientX - touchStart.current > 100) onClose()
        touchStart.current = null
      }}
    >
    <div style={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: '12px 16px', paddingTop: 'calc(env(safe-area-inset-top, 0px) + 4px)' }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Temporäre Teilzeit</h1>
      </div>

      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16, lineHeight: 1.5 }}>
        Zeiträume mit reduzierter Wochenarbeitszeit (z.B. Elternzeit-Teilzeit). Das Soll wird entsprechend angepasst.
      </div>

      {sorted.length > 0 ? sorted.map(p => (
        <div key={p.id} style={{
          background: 'var(--card)', borderRadius: 12, padding: 14, marginBottom: 8,
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <div>
            <div style={{ fontWeight: 500 }}>{p.hours}h/Woche</div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
              {new Date(p.startDate + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' })} – {new Date(p.endDate + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' })}
            </div>
            {p.note && <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>{p.note}</div>}
          </div>
          <button onClick={() => removePeriod(p.id)} style={{ background: 'none', border: 'none', color: 'var(--red)', fontSize: 18, cursor: 'pointer', padding: 8 }}>✕</button>
        </div>
      )) : (
        <div style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: 30 }}>
          Keine Teilzeitperioden eingetragen
        </div>
      )}

      {addMode ? (
        <div style={{ background: 'var(--card)', borderRadius: 12, padding: 16, marginTop: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>Neue Teilzeitperiode</div>

          <label style={lbl}>Wochenstunden</label>
          <input type="number" value={newHours} onChange={e => setNewHours(e.target.value)} min="1" max="40" step="0.5" style={inp} />

          <label style={{ ...lbl, marginTop: 12 }}>Zeitraum</label>
          <div style={{ background: 'var(--bg-input)', borderRadius: 10, padding: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <button onClick={() => setCalMonth(m => m.month === 0 ? { year: m.year - 1, month: 11 } : { ...m, month: m.month - 1 })} style={{ background: 'none', border: 'none', color: 'var(--text)', fontSize: 18, cursor: 'pointer' }}>←</button>
              <span style={{ fontSize: 15, fontWeight: 600 }}>{MON[calMonth.month]} {calMonth.year}</span>
              <button onClick={() => setCalMonth(m => m.month === 11 ? { year: m.year + 1, month: 0 } : { ...m, month: m.month + 1 })} style={{ background: 'none', border: 'none', color: 'var(--text)', fontSize: 18, cursor: 'pointer' }}>→</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, textAlign: 'center' }}>
              {['Mo','Di','Mi','Do','Fr','Sa','So'].map(d => <div key={d} style={{ fontSize: 11, color: 'var(--text-secondary)', padding: '4px 0' }}>{d}</div>)}
              {calDays.map((day, i) => {
                if (!day) return <div key={`e${i}`} />
                const ds = `${calMonth.year}-${String(calMonth.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                const inR = isInRange(ds)
                const isS = ds === newStart, isE = ds === newEnd, isO = isS && isE
                return (
                  <div key={day} style={{
                    background: inR && !isS && !isE ? 'rgba(10, 132, 255, 0.2)' : isS && !isO ? 'linear-gradient(90deg,transparent 50%,rgba(10,132,255,0.2) 50%)' : isE && !isO ? 'linear-gradient(90deg,rgba(10,132,255,0.2) 50%,transparent 50%)' : 'transparent',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <button onClick={() => handleDayTap(ds)} style={{
                      width: '100%', aspectRatio: '1', borderRadius: isS || isE ? '50%' : 4,
                      border: selectPhase === 'end' && isS ? '2px dashed var(--blue)' : 'none', cursor: 'pointer',
                      background: isS || isE ? 'var(--blue)' : 'transparent',
                      color: isS || isE ? '#fff' : 'var(--text)', fontSize: 14, fontWeight: isS || isE ? 700 : 400,
                    }}>{day}</button>
                  </div>
                )
              })}
            </div>
            {selectPhase === 'end' && <div style={{ fontSize: 12, color: 'var(--blue)', marginTop: 8, textAlign: 'center', fontWeight: 500 }}>Endtag antippen</div>}
            {newStart && selectPhase === 'done' && (
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 8, textAlign: 'center' }}>
                {new Date(newStart + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })} – {new Date(newEnd + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' })}
              </div>
            )}
          </div>

          <label style={{ ...lbl, marginTop: 12 }}>Notiz</label>
          <input type="text" value={newNote} onChange={e => setNewNote(e.target.value)} placeholder="z.B. Elternzeit-Teilzeit" style={inp} />

          <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
            <button onClick={() => { setAddMode(false); setSelectPhase('start') }} style={{
              flex: 1, padding: '12px 0', borderRadius: 10, border: '1px solid var(--divider)',
              background: 'transparent', color: 'var(--text)', fontSize: 14, cursor: 'pointer',
            }}>Abbrechen</button>
            <button onClick={addPeriod} style={{
              flex: 1, padding: '12px 0', borderRadius: 10, border: 'none',
              background: 'var(--green)', color: '#000', fontSize: 14, fontWeight: 600, cursor: 'pointer',
            }}>Speichern</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setAddMode(true)} style={{
          width: '100%', padding: '14px 0', borderRadius: 12, border: '1px dashed var(--divider)',
          background: 'transparent', color: 'var(--text-secondary)', fontSize: 15, cursor: 'pointer', marginTop: 12,
        }}>+ Teilzeitperiode hinzufügen</button>
      )}

      <div style={{ height: 70 }} />
    </div>{/* end scroll area */}

      <div style={{
        display: 'flex', justifyContent: 'center', gap: 16,
        padding: '10px 0', flexShrink: 0,
      }}>
        <button onClick={onClose} style={circleBtn}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/></svg>
        </button>
      </div>
    </div>
  )
}

const circleBtn = {
  width: 50, height: 50, borderRadius: 25, border: 'none',
  background: '#3a3a3c', color: 'var(--text)', fontSize: 22,
  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
}
const lbl = { display: 'block', fontSize: 13, color: 'var(--text-secondary)', marginBottom: 6 }
const inp = {
  width: '100%', padding: '12px 14px', background: 'var(--bg-input)',
  border: '1px solid var(--divider)', borderRadius: 10, color: 'var(--text)',
  fontSize: 15, outline: 'none', boxSizing: 'border-box',
}
