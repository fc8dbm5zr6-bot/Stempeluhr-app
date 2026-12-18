import { useState, useMemo, useRef, useEffect } from 'react'
import { useSettings, useWeekEntries, useVacations } from '../hooks/useTimeEntries'
import {
  getWeekNumber, formatDuration, calculateDailyTarget, getDayEntries,
  calculateWorkedMinutes, calculateRawWorkedMinutes, calculatePauseMinutes, getWeekDates, formatDateDE, getWeekdayNameDE, isVacationDay, getVacationType, toDateStr, MIN_REST_HOURS,
} from '../utils/calculations'

let ringIdCounter = 0

function PercentRing({ percent, size = 44, strokeWidth = 4, color }) {
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const clamped = Math.min(Math.max(percent, 0), 200)
  const offset = circumference - (Math.min(clamped, 100) / 100) * circumference
  const id = useMemo(() => `ring-${++ringIdCounter}`, [])

  if (color) {
    return (
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#3a3a3c" strokeWidth={strokeWidth} />
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={strokeWidth}
          strokeDasharray={circumference} strokeDashoffset={offset} strokeLinecap="round" />
      </svg>
    )
  }

  const p = Math.min(clamped, 100)
  const startColor = p < 50 ? [255, 69, 58] : p < 75 ? [255, 159, 10] : p < 100 ? [200, 180, 20] : [50, 215, 75]
  const endColor = p < 50 ? [255, 159, 10] : p < 75 ? [200, 180, 20] : [50, 215, 75]
  const t = p < 50 ? p / 50 : p < 75 ? (p - 50) / 25 : p < 100 ? (p - 75) / 25 : 1
  const r = Math.round(startColor[0] + (endColor[0] - startColor[0]) * t)
  const g = Math.round(startColor[1] + (endColor[1] - startColor[1]) * t)
  const b = Math.round(startColor[2] + (endColor[2] - startColor[2]) * t)
  const strokeColor = `rgb(${r},${g},${b})`

  return (
    <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#3a3a3c" strokeWidth={strokeWidth} />
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={strokeColor} strokeWidth={strokeWidth}
        strokeDasharray={circumference} strokeDashoffset={offset} strokeLinecap="round" />
    </svg>
  )
}

export default function WeekView({ onSelectDay, initialDate }) {
  const [weekOffset, setWeekOffset] = useState(0)
  const [slideDir, setSlideDir] = useState(null)
  const [isTransitioning, setIsTransitioning] = useState(false)
  const [now, setNow] = useState(Date.now())
  const touchStart = useRef(null)
  const settings = useSettings()

  const baseDate = useMemo(() => {
    if (initialDate && weekOffset === 0) return new Date(initialDate)
    const d = initialDate ? new Date(initialDate) : new Date()
    d.setDate(d.getDate() + weekOffset * 7)
    return d
  }, [weekOffset, initialDate])

  const weekDates = useMemo(() => getWeekDates(baseDate), [baseDate])
  const weekNum = getWeekNumber(baseDate)
  const year = baseDate.getFullYear()

  const entries = useWeekEntries(baseDate)
  const startYear = weekDates[0].getFullYear()
  const endYear = weekDates[6].getFullYear()
  const vacationsA = useVacations(startYear)
  const vacationsB = useVacations(endYear)
  const vacations = startYear === endYear ? vacationsA : [...(vacationsA || []), ...(vacationsB || [])]

  const dailyTarget = settings ? calculateDailyTarget(settings.weeklyHours, settings.workDays) : 8
  const workDays = settings?.workDays || [1, 2, 3, 4, 5]

  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(iv)
  }, [])

  const todayStr = toDateStr(new Date())

  const days = weekDates.map(date => {
    const dateStr = toDateStr(date)
    const dayEntries = getDayEntries(entries || [], dateStr)
    const openEntry = dateStr === todayStr ? dayEntries.find(e => !e.endTime && e.type === 'work') : null
    const liveExtra = openEntry ? (now - new Date(openEntry.startTime).getTime()) / 60000 : 0
    const workedWithMultiplier = calculateWorkedMinutes(dayEntries) + liveExtra
    const rawWorked = calculateRawWorkedMinutes(dayEntries) + liveExtra

    const multiplierBreakdown = {}
    dayEntries.filter(e => e.type === 'work' && e.startTime && e.endTime).forEach(e => {
      const m = e.multiplier || 1
      const raw = (new Date(e.endTime) - new Date(e.startTime)) / 60000
      if (!multiplierBreakdown[m]) multiplierBreakdown[m] = { raw: 0, effective: 0 }
      multiplierBreakdown[m].raw += raw
      multiplierBreakdown[m].effective += raw * m
    })
    if (openEntry) {
      const m = openEntry.multiplier || 1
      if (!multiplierBreakdown[m]) multiplierBreakdown[m] = { raw: 0, effective: 0 }
      multiplierBreakdown[m].raw += liveExtra
      multiplierBreakdown[m].effective += liveExtra * m
    }
    const hasMultipleMults = Object.keys(multiplierBreakdown).length > 1 || Object.keys(multiplierBreakdown).some(k => Number(k) !== 1)
    const dayOfWeek = date.getDay() === 0 ? 7 : date.getDay()
    const isWork = workDays.includes(dayOfWeek)
    const isVac = isVacationDay(date, vacations || [])
    const vacType = getVacationType(date, vacations || [])
    const vacEntry = (vacations || []).find(v => dateStr >= v.startDate && dateStr <= v.endDate)
    const isHalf = vacEntry?.halfDay || false
    const target = (isWork && !isVac) ? dailyTarget : (isWork && isVac && isHalf ? dailyTarget / 2 : 0)
    const diff = isVac ? Math.max(0, workedWithMultiplier - (isWork ? dailyTarget : 0)) : (isWork ? workedWithMultiplier - dailyTarget : workedWithMultiplier)
    const percent = isVac ? 100 : (dailyTarget > 0 ? Math.round((workedWithMultiplier / dailyTarget) * 100) : (workedWithMultiplier > 0 ? 100 : 0))
    const isPast = date < new Date(new Date().setHours(0, 0, 0, 0))
    const isMissing = !isTransitioning && isWork && isPast && !isVac && rawWorked === 0 && dayEntries.length === 0
    const pauseMin = calculatePauseMinutes(dayEntries)
    const lastEnd = dayEntries.filter(e => e.endTime).map(e => new Date(e.endTime).getTime()).sort().reverse()[0] || null
    const firstStart = dayEntries.filter(e => e.startTime).map(e => new Date(e.startTime).getTime()).sort()[0] || null
    return { date, dateStr, worked: workedWithMultiplier, rawWorked, target, diff, percent, isWork, isVac, vacType, isHalf, dayOfWeek, isMissing, pauseMin, lastEnd, firstStart, multiplierBreakdown, hasMultipleMults }
  })

  const totalWorked = days.reduce((s, d) => s + (d.isVac ? 0 : d.worked), 0)
  const totalTarget = days.reduce((s, d) => s + d.target, 0)
  const totalVacBonus = days.reduce((s, d) => s + (d.isVac ? d.diff : 0), 0)
  const totalDiff = totalWorked - totalTarget + totalVacBonus
  const totalPercent = totalTarget > 0 ? Math.round((totalWorked / totalTarget) * 100) : 0

  const diffSign = totalDiff >= 0 ? '+' : ''
  const diffColor = totalDiff >= 0 ? 'var(--green)' : 'var(--red)'

  const handleTouchStart = (e) => { touchStart.current = e.touches[0].clientX }
  const handleTouchEnd = (e) => {
    if (touchStart.current === null) return
    const diff = e.changedTouches[0].clientX - touchStart.current
    if (Math.abs(diff) > 60) {
      const dir = diff > 0 ? 'right' : 'left'
      setSlideDir(dir)
      setIsTransitioning(true)
      setTimeout(() => {
        setWeekOffset(w => dir === 'right' ? w - 1 : w + 1)
        setSlideDir(null)
        setIsTransitioning(false)
      }, 200)
    }
    touchStart.current = null
  }

  return (
    <div className="page" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
      <div style={{
        transition: 'transform 0.2s ease, opacity 0.2s ease',
        transform: slideDir === 'left' ? 'translateX(-30px)' : slideDir === 'right' ? 'translateX(30px)' : 'translateX(0)',
        opacity: isTransitioning ? 0.3 : 1,
      }}>
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24,
        background: totalDiff < 0 && totalWorked > 0 && weekDates[6] < new Date() ? 'rgba(255, 59, 48, 0.08)' : 'transparent',
        borderRadius: 12, padding: totalDiff < 0 && totalWorked > 0 && weekDates[6] < new Date() ? '12px 16px' : 0,
        margin: totalDiff < 0 && totalWorked > 0 && weekDates[6] < new Date() ? '0 -16px 24px' : '0 0 24px',
      }}>
        <PercentRing percent={totalPercent} size={56} strokeWidth={5} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 22, fontWeight: 700 }}>Woche {weekNum}</div>
          <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>{year}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 16, fontWeight: 600 }}>{formatDuration(totalWorked)}</div>
          <div style={{ fontSize: 14, color: diffColor }}>{diffSign}{formatDuration(Math.abs(totalDiff))}</div>
        </div>
      </div>

      {/* Navigation */}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <RepeatButton onTrigger={() => setWeekOffset(w => w - 1)} style={navBtnStyle}>←</RepeatButton>
        <button onClick={() => setWeekOffset(0)} style={{ ...navBtnStyle, fontSize: 12, padding: '6px 16px' }}>Heute</button>
        <RepeatButton onTrigger={() => setWeekOffset(w => w + 1)} style={navBtnStyle}>→</RepeatButton>
      </div>

      {/* Days */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {days.map((day) => {
          const isSick = day.vacType === 'Krankheit'
          const isWeekendWork = !day.isWork && day.rawWorked > 0
          const dayColor = day.isMissing ? 'var(--red)' : isSick ? 'var(--yellow)' : day.isVac ? 'var(--purple)' : isWeekendWork ? 'var(--green)' : null
          const isToday = day.dateStr === toDateStr(new Date())
          return (
          <button
            key={day.dateStr}
            onClick={() => onSelectDay(day.dateStr)}
            style={{
              display: 'flex', alignItems: 'center', gap: 12,
              background: day.isMissing ? 'rgba(255, 59, 48, 0.06)' : 'var(--card)', borderRadius: 12, padding: '14px 16px',
              border: isToday ? '1px solid #3a3a3c' : '1px solid transparent',
              borderLeft: dayColor ? `4px solid ${dayColor}` : isToday ? '1px solid #3a3a3c' : '1px solid transparent',
              cursor: 'pointer', width: '100%', textAlign: 'left', color: 'var(--text)',
            }}
          >
            <PercentRing percent={day.percent} size={36} strokeWidth={3} color={dayColor} />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 16, fontWeight: 500 }}>{getWeekdayNameDE(day.date)}</div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{formatDateDE(day.date)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 14, fontWeight: 500, color: day.isMissing ? 'var(--red)' : isWeekendWork ? 'var(--green)' : undefined }}>
                {day.isMissing
                  ? 'Fehlt'
                  : day.isVac
                  ? (day.rawWorked > 0 ? `${day.isHalf ? '½ ' : ''}${day.vacType} +${formatDuration(Math.max(0, day.worked - (day.isHalf ? dailyTarget / 2 : dailyTarget)))}` : `${day.isHalf ? '½ ' : ''}${day.vacType}`)
                  : (day.worked > 0 ? formatDuration(day.rawWorked) : '0Sek.')}
              </div>
              {!day.isVac && day.hasMultipleMults && day.rawWorked > 0 && (
                <div style={{ fontSize: 11 }}>
                  {Object.entries(day.multiplierBreakdown).sort((a, b) => Number(a[0]) - Number(b[0])).map(([m, v]) => (
                    <div key={m} style={{ color: Number(m) > 1 ? 'var(--orange)' : 'var(--text-secondary)' }}>
                      {Number(m) === 1 ? '' : `×${String(m).replace('.', ',')} `}{formatDuration(v.raw)}{Number(m) > 1 ? ` → ${formatDuration(v.effective)}` : ''}
                    </div>
                  ))}
                  <div style={{ color: 'var(--green)', fontWeight: 500 }}>= {formatDuration(day.worked)}</div>
                </div>
              )}
              {!day.isVac && !day.hasMultipleMults && day.worked !== day.rawWorked && day.rawWorked > 0 && (
                <div style={{ fontSize: 11, color: 'var(--orange)' }}>
                  ×{Object.keys(day.multiplierBreakdown)[0]?.replace('.', ',')} → {formatDuration(day.worked)}
                </div>
              )}
              {day.isWork && day.worked > 0 && (
                <div style={{
                  fontSize: 12,
                  color: day.diff >= 0 ? 'var(--green)' : 'var(--red)',
                }}>
                  {day.diff >= 0 ? '+' : ''}{formatDuration(Math.abs(day.diff))}
                </div>
              )}
              {day.pauseMin > 0 && (settings?.mandatoryBreaksEnabled || settings?.restPeriodsEnabled) && (
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  ☕ {formatDuration(day.pauseMin)}
                </div>
              )}
              {(() => {
                if (!settings?.restPeriodsEnabled) return null
                const idx = days.indexOf(day)
                if (idx > 0) {
                  const prev = days[idx - 1]
                  if (prev.lastEnd && day.firstStart) {
                    const restH = (day.firstStart - prev.lastEnd) / 3600000
                    if (restH > 0 && restH < MIN_REST_HOURS) return (
                      <div style={{ fontSize: 11, color: 'var(--orange)' }}>⚠ Ruhezeit {restH.toFixed(1)}h</div>
                    )
                  }
                }
                return null
              })()}
            </div>
          </button>
          )
        })}
      </div>
      </div>{/* end slide wrapper */}
    </div>
  )
}

function RepeatButton({ onTrigger, style, children }) {
  const timerRef = useRef(null)
  const speedRef = useRef(400)

  const startRepeat = () => {
    onTrigger()
    speedRef.current = 400
    const tick = () => {
      timerRef.current = setTimeout(() => {
        onTrigger()
        if (speedRef.current > 100) speedRef.current -= 50
        tick()
      }, speedRef.current)
    }
    tick()
  }

  const stopRepeat = () => {
    clearTimeout(timerRef.current)
    timerRef.current = null
  }

  return (
    <button
      onTouchStart={e => { e.preventDefault(); startRepeat() }}
      onTouchEnd={stopRepeat}
      onTouchCancel={stopRepeat}
      onMouseDown={startRepeat}
      onMouseUp={stopRepeat}
      onMouseLeave={stopRepeat}
      style={style}
    >{children}</button>
  )
}

const navBtnStyle = {
  background: '#2c2c2e', border: 'none', color: 'var(--text)',
  borderRadius: 8, padding: '8px 20px', fontSize: 18, cursor: 'pointer',
}
