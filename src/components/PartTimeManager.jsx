import { useState, useRef } from 'react'
import { getISOWeek, startOfWeek, addDays, format } from 'date-fns'

export default function PartTimeManager({ settings, onClose, updateSetting }) {
  const [addMode, setAddMode] = useState(false)
  const [newHours, setNewHours] = useState('20')
  const [newStartKW, setNewStartKW] = useState('')
  const [newEndKW, setNewEndKW] = useState('')
  const [newYear, setNewYear] = useState(new Date().getFullYear())
  const [newNote, setNewNote] = useState('')

  const periods = settings?.partTimePeriods || []

  const touchStart = useRef(null)

  function kwToDateRange(year, kw) {
    const jan4 = new Date(year, 0, 4)
    const jan4Week = getISOWeek(jan4)
    const ref = addDays(jan4, (kw - jan4Week) * 7)
    const mon = startOfWeek(ref, { weekStartsOn: 1 })
    const sun = addDays(mon, 6)
    return { start: format(mon, 'dd.MM.'), end: format(sun, 'dd.MM.yyyy') }
  }

  async function addPeriod() {
    const startKW = parseInt(newStartKW)
    const endKW = parseInt(newEndKW)
    const hours = parseFloat(newHours)
    if (!startKW || !endKW || isNaN(hours) || startKW > endKW) return
    const updated = [...periods, { year: newYear, startKW, endKW, hours, note: newNote, id: Date.now() }]
    await updateSetting('partTimePeriods', updated)
    setAddMode(false)
    setNewStartKW('')
    setNewEndKW('')
    setNewNote('')
  }

  async function removePeriod(id) {
    const updated = periods.filter(p => p.id !== id)
    await updateSetting('partTimePeriods', updated)
  }

  const sortedPeriods = [...periods].sort((a, b) => a.year - b.year || a.startKW - b.startKW)

  return (
    <div className="page"
      onTouchStart={e => { touchStart.current = e.touches[0].clientX }}
      onTouchEnd={e => {
        if (touchStart.current !== null && e.changedTouches[0].clientX - touchStart.current > 100) onClose()
        touchStart.current = null
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Temporäre Teilzeit</h1>
        <button onClick={onClose} style={backBtn}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/></svg>
        </button>
      </div>

      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16, lineHeight: 1.5 }}>
        Definiere Zeiträume mit reduzierter Wochenarbeitszeit (z.B. bei Elternzeit-Teilzeit). Die Sollstunden werden in diesen Wochen entsprechend angepasst.
      </div>

      {/* Existing periods */}
      {sortedPeriods.length > 0 ? (
        <div style={{ marginBottom: 20 }}>
          {sortedPeriods.map(p => {
            const range = kwToDateRange(p.year, p.startKW)
            const rangeEnd = kwToDateRange(p.year, p.endKW)
            return (
              <div key={p.id} style={{
                background: 'var(--card)', borderRadius: 12, padding: 14, marginBottom: 8,
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              }}>
                <div>
                  <div style={{ fontWeight: 500 }}>
                    {p.hours}h/Woche
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
                    KW{p.startKW}–KW{p.endKW} {p.year} ({range.start} – {rangeEnd.end})
                  </div>
                  {p.note && <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>{p.note}</div>}
                </div>
                <button onClick={() => removePeriod(p.id)} style={{
                  background: 'none', border: 'none', color: 'var(--red)', fontSize: 18, cursor: 'pointer', padding: 8,
                }}>✕</button>
              </div>
            )
          })}
        </div>
      ) : (
        <div style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: 30 }}>
          Keine Teilzeitperioden eingetragen
        </div>
      )}

      {/* Add form */}
      {addMode ? (
        <div style={{ background: 'var(--card)', borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>Neue Teilzeitperiode</div>

          <label style={lbl}>Wochenstunden</label>
          <input type="number" value={newHours} onChange={e => setNewHours(e.target.value)}
            min="1" max="40" step="0.5" style={inp} />

          <label style={{ ...lbl, marginTop: 12 }}>Jahr</label>
          <input type="number" value={newYear} onChange={e => setNewYear(Number(e.target.value))}
            min="2020" max="2035" style={inp} />

          <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
            <div style={{ flex: 1 }}>
              <label style={lbl}>Von KW</label>
              <input type="number" value={newStartKW} onChange={e => setNewStartKW(e.target.value)}
                min="1" max="53" placeholder="z.B. 10" style={inp} />
            </div>
            <div style={{ flex: 1 }}>
              <label style={lbl}>Bis KW</label>
              <input type="number" value={newEndKW} onChange={e => setNewEndKW(e.target.value)}
                min="1" max="53" placeholder="z.B. 20" style={inp} />
            </div>
          </div>

          <label style={{ ...lbl, marginTop: 12 }}>Notiz</label>
          <input type="text" value={newNote} onChange={e => setNewNote(e.target.value)}
            placeholder="z.B. Elternzeit-Teilzeit" style={inp} />

          <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
            <button onClick={() => setAddMode(false)} style={{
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
          background: 'transparent', color: 'var(--text-secondary)', fontSize: 15, cursor: 'pointer',
        }}>+ Teilzeitperiode hinzufügen</button>
      )}
    </div>
  )
}

const backBtn = {
  width: 44, height: 44, borderRadius: 22, border: 'none',
  background: '#3a3a3c', color: 'var(--text)', fontSize: 20,
  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
}

const lbl = { display: 'block', fontSize: 13, color: 'var(--text-secondary)', marginBottom: 6 }

const inp = {
  width: '100%', padding: '12px 14px', background: 'var(--bg-input)',
  border: '1px solid var(--divider)', borderRadius: 10, color: 'var(--text)',
  fontSize: 15, outline: 'none', boxSizing: 'border-box',
}
