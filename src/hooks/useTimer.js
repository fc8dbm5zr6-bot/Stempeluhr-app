import { useState, useEffect, useCallback, useRef } from 'react'
import { db } from '../db'
import { todayStr, isForgottenEntry } from '../utils/calculations'
import { useLiveQuery } from 'dexie-react-hooks'

export function useTimer() {
  const [now, setNow] = useState(() => Date.now())
  const busy = useRef(false)
  const today = todayStr()

  const openEntries = useLiveQuery(
    () => db.timeEntries.filter(e => !e.endTime && !!e.startTime && e.date <= today).toArray(),
    [today],
    []
  )

  const openEntry = openEntries.find(e => e.date === today) || openEntries.find(e => !isForgottenEntry(e, now)) || null

  // Über Mitternacht bleibt der Tag angezeigt, an dem der laufende Eintrag begonnen hat
  const activeDate = openEntry?.date || today
  const todayEntries = useLiveQuery(
    () => db.timeEntries.where('date').equals(activeDate).toArray(),
    [activeDate],
    []
  )

  const status = !openEntry ? 'idle' : openEntry.type === 'pause' ? 'paused' : 'running'
  const openId = openEntry?.id ?? null

  useEffect(() => {
    const update = () => { if (!document.hidden) setNow(Date.now()) }
    const interval = setInterval(update, 1000)
    document.addEventListener('visibilitychange', update)
    window.addEventListener('focus', update)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('focus', update)
    }
  }, [])

  const elapsed = openEntry
    ? Math.max(0, Math.floor((now - new Date(openEntry.startTime).getTime()) / 1000))
    : 0

  // Beendet den laufenden Eintrag und beginnt optional den nächsten – beides oder nichts
  const switchTo = useCallback(async (type) => {
    if (busy.current) return
    busy.current = true
    try {
      const time = new Date().toISOString()
      await db.transaction('rw', db.timeEntries, async () => {
        if (openId === null && type) {
          // Doppeltippen auf Start darf keinen zweiten Eintrag anlegen
          const open = await db.timeEntries.where('date').equals(todayStr()).filter(e => !e.endTime).count()
          if (open > 0) return
        }
        if (openId !== null) await db.timeEntries.update(openId, { endTime: time })
        if (type) {
          await db.timeEntries.add({ date: todayStr(), startTime: time, endTime: null, type, comment: '' })
        }
      })
      setNow(Date.now())
    } finally {
      busy.current = false
    }
  }, [openId])

  const start = useCallback(() => switchTo('work'), [switchTo])
  const pause = useCallback(() => switchTo('pause'), [switchTo])
  const resume = useCallback(() => switchTo('work'), [switchTo])
  const stop = useCallback(() => switchTo(null), [switchTo])

  return { status, elapsed, now, openEntry, todayEntries, start, pause, resume, stop, today }
}
