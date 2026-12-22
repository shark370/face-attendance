import { useEffect, useState } from 'react'
import { Clock, CalendarOff, CheckCircle2, Timer } from 'lucide-react'

function formatDuration(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds))
    const hrs = String(Math.floor(s / 3600)).padStart(2, '0')
    const mins = String(Math.floor((s % 3600) / 60)).padStart(2, '0')
    const secs = String(s % 60).padStart(2, '0')
    return `${hrs}:${mins}:${secs}`
}

function getCurrentIstClock() {
    return new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
    }).format(new Date())
}

function CountdownBanner({ config, onDeadlineReached }) {
    const [remainingStart, setRemainingStart] = useState(0)
    const [remainingEnd, setRemainingEnd] = useState(0)
    const [istClock, setIstClock] = useState(getCurrentIstClock())
    const [triggeredReload, setTriggeredReload] = useState(false)

    useEffect(() => {
        if (!config) return
        setRemainingStart(config.seconds_to_start || 0)
        setRemainingEnd(config.seconds_to_end || 0)
        setTriggeredReload(false)
    }, [config])

    useEffect(() => {
        const timer = setInterval(() => {
            setIstClock(getCurrentIstClock())
            setRemainingStart((prev) => (prev > 0 ? prev - 1 : 0))
            setRemainingEnd((prev) => {
                if (prev === 1 && !triggeredReload) {
                    setTriggeredReload(true)
                    if (onDeadlineReached) {
                        setTimeout(onDeadlineReached, 1200)
                    }
                }
                return prev > 0 ? prev - 1 : 0
            })
        }, 1000)
        return () => clearInterval(timer)
    }, [onDeadlineReached, triggeredReload])

    if (!config) return null

    let badgeClass = 'badge-pending'
    let StatusIcon = Clock
    let label = 'Waiting for Window'
    let countdownText = '00:00:00'

    if (config.window_status === 'holiday') {
        badgeClass = 'badge-absent'
        StatusIcon = CalendarOff
        label = config.holiday_reason || 'Holiday / Non-Working Day'
        countdownText = 'Closed'
    } else if (config.window_status === 'before_window') {
        badgeClass = 'badge-pending'
        StatusIcon = Clock
        label = `Opens at ${config.start_time} IST`
        countdownText = formatDuration(remainingStart)
    } else if (config.window_status === 'active') {
        badgeClass = 'badge-present'
        StatusIcon = CheckCircle2
        label = `Active Window (${config.start_time} – ${config.end_time} IST)`
        countdownText = formatDuration(remainingEnd)
    } else {
        badgeClass = 'badge-absent'
        StatusIcon = Clock
        label = `Deadline Passed (${config.end_time} IST)`
        countdownText = config.finalized_today ? 'Finalized' : 'Closing'
    }

    return (
        <div className="countdown-card">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span className={`badge ${badgeClass}`}>
                        <StatusIcon size={13} />
                        {label}
                    </span>
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                        Schedule: {config.start_time} – {config.end_time} (Asia/Kolkata)
                    </span>
                </div>
                <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    IST Clock: <strong style={{ color: 'var(--text-primary)' }}>{istClock}</strong>
                    {config.server_date_ist ? ` • ${config.server_date_ist}` : ''}
                </div>
            </div>

            <div className="countdown-timer-box">
                <Timer size={18} style={{ color: 'var(--accent)' }} />
                <span>{countdownText}</span>
            </div>
        </div>
    )
}

export default CountdownBanner
