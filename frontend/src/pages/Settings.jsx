import { useCallback, useEffect, useState } from 'react'
import {
    Settings as SettingsIcon,
    Save,
    Plus,
    X,
    Clock,
    CalendarOff,
    ShieldCheck,
    AlertCircle,
} from 'lucide-react'
import CountdownBanner from '../components/CountdownBanner'
import { useToast } from '../context/ToastContext'

const WEEKDAYS = [
    { id: 0, label: 'Mon' },
    { id: 1, label: 'Tue' },
    { id: 2, label: 'Wed' },
    { id: 3, label: 'Thu' },
    { id: 4, label: 'Fri' },
    { id: 5, label: 'Sat' },
    { id: 6, label: 'Sun' },
]

function Settings() {
    const { showToast } = useToast()
    const [config, setConfig] = useState(null)
    const [startTime, setStartTime] = useState('09:00')
    const [endTime, setEndTime] = useState('09:30')
    const [nonWorkingWeekdays, setNonWorkingWeekdays] = useState([6])
    const [holidays, setHolidays] = useState([])
    const [newHoliday, setNewHoliday] = useState('')
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')

    const fetchConfig = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const res = await fetch('/api/config')
            if (!res.ok) throw new Error('Failed to load settings')
            const data = await res.json()
            setConfig(data)
            setStartTime(data.start_time)
            setEndTime(data.end_time)
            setNonWorkingWeekdays(data.non_working_weekdays || [6])
            setHolidays(data.holidays || [])
        } catch (err) {
            setError(err.message || 'Unable to load settings')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        fetchConfig()
    }, [fetchConfig])

    const toggleWeekday = (id) => {
        setNonWorkingWeekdays((prev) =>
            prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id].sort()
        )
    }

    const addHoliday = () => {
        if (!newHoliday) return
        if (!holidays.includes(newHoliday)) {
            setHolidays((prev) => [...prev, newHoliday].sort())
        }
        setNewHoliday('')
    }

    const removeHoliday = (dateStr) => {
        setHolidays((prev) => prev.filter((d) => d !== dateStr))
    }

    const handleSave = async (e) => {
        e.preventDefault()
        setSaving(true)
        setError('')
        try {
            const res = await fetch('/api/config', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    start_time: startTime,
                    end_time: endTime,
                    non_working_weekdays: nonWorkingWeekdays,
                    holidays,
                }),
            })
            const data = await res.json()
            if (!res.ok) {
                throw new Error(data.detail || 'Failed to save attendance settings')
            }
            setConfig(data)
            showToast(`Settings saved (${data.start_time} – ${data.end_time} IST)`, 'success')
        } catch (err) {
            const msg = err.message || 'Error saving settings'
            setError(msg)
            showToast(msg, 'error')
        } finally {
            setSaving(false)
        }
    }

    if (loading && !config) {
        return (
            <div className="card loading-box">
                <div className="spinner" />
                <span>Loading schedule settings...</span>
            </div>
        )
    }

    return (
        <div>
            {error && (
                <div className="error-banner">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <AlertCircle size={17} />
                        {error}
                    </span>
                </div>
            )}

            <CountdownBanner config={config} onDeadlineReached={fetchConfig} />

            <form onSubmit={handleSave} className="grid-settings">
                {/* Attendance Time Window Card */}
                <div className="card">
                    <div className="card-header">
                        <div>
                            <div className="card-title">
                                <Clock size={18} style={{ color: 'var(--accent)' }} />
                                Attendance Time Window
                            </div>
                            <div className="card-subtitle">
                                Configured in Asia/Kolkata (IST) timezone
                            </div>
                        </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 16 }}>
                        <div>
                            <label className="form-label" htmlFor="start-time-input">
                                Start Time
                            </label>
                            <input
                                id="start-time-input"
                                type="time"
                                className="input"
                                value={startTime}
                                onChange={(e) => setStartTime(e.target.value)}
                                required
                            />
                        </div>

                        <div>
                            <label className="form-label" htmlFor="end-time-input">
                                End Time (Deadline)
                            </label>
                            <input
                                id="end-time-input"
                                type="time"
                                className="input"
                                value={endTime}
                                onChange={(e) => setEndTime(e.target.value)}
                                required
                            />
                        </div>
                    </div>

                    <div
                        style={{
                            marginTop: 18,
                            padding: 14,
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--bg-subtle)',
                            border: '1px solid var(--border-color)',
                            fontSize: '0.82rem',
                            color: 'var(--text-secondary)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                        }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, color: 'var(--text-primary)' }}>
                            <ShieldCheck size={16} style={{ color: 'var(--status-present-solid)' }} />
                            Automatic Enforcement Policy
                        </div>
                        <span>• Students recognized between Start and End time are marked <strong>Present</strong>.</span>
                        <span>• Remaining students are automatically marked <strong>Absent</strong> at the deadline.</span>
                        <span>• Attendance marking is disabled outside the scheduled window and on holidays.</span>
                    </div>
                </div>

                {/* Working Days & Holidays Card */}
                <div className="card">
                    <div className="card-header">
                        <div>
                            <div className="card-title">
                                <CalendarOff size={18} style={{ color: 'var(--accent)' }} />
                                Working Days & Holidays
                            </div>
                            <div className="card-subtitle">
                                Attendance is never generated on non-working days or holidays
                            </div>
                        </div>
                    </div>

                    <div style={{ marginBottom: 18 }}>
                        <div className="form-label">Weekly Schedule (click day to toggle Working / Off)</div>
                        <div className="chip-group">
                            {WEEKDAYS.map((wd) => {
                                const isOff = nonWorkingWeekdays.includes(wd.id)
                                return (
                                    <button
                                        key={wd.id}
                                        type="button"
                                        className={`day-chip ${isOff ? 'off' : 'working'}`}
                                        onClick={() => toggleWeekday(wd.id)}
                                    >
                                        {wd.label} {isOff ? '(Off)' : ''}
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    <div>
                        <label className="form-label" htmlFor="holiday-date-input">
                            Specific Holiday Dates
                        </label>
                        <div style={{ display: 'flex', gap: 10 }}>
                            <input
                                id="holiday-date-input"
                                type="date"
                                className="input"
                                value={newHoliday}
                                onChange={(e) => setNewHoliday(e.target.value)}
                            />
                            <button type="button" className="btn btn-secondary" onClick={addHoliday}>
                                <Plus size={16} />
                                Add
                            </button>
                        </div>

                        {holidays.length > 0 ? (
                            <div className="chip-group" style={{ marginTop: 12 }}>
                                {holidays.map((h) => (
                                    <span
                                        key={h}
                                        className="badge badge-absent"
                                        style={{ padding: '6px 10px', gap: 8 }}
                                    >
                                        {h}
                                        <button
                                            type="button"
                                            onClick={() => removeHoliday(h)}
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                color: 'inherit',
                                                cursor: 'pointer',
                                                display: 'inline-flex',
                                            }}
                                            aria-label={`Remove holiday ${h}`}
                                        >
                                            <X size={13} />
                                        </button>
                                    </span>
                                ))}
                            </div>
                        ) : (
                            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 10 }}>
                                No specific holiday dates added.
                            </p>
                        )}
                    </div>
                </div>

                {/* Save Footer Bar */}
                <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
                    <button type="button" className="btn btn-secondary" onClick={fetchConfig}>
                        Reset Changes
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={saving}>
                        <Save size={16} />
                        {saving ? 'Saving...' : 'Save Settings'}
                    </button>
                </div>
            </form>
        </div>
    )
}

export default Settings
