import { PieChart } from 'lucide-react'

export function AttendanceDonutChart({ present = 0, absent = 0, pending = 0 }) {
    const total = present + absent + pending
    const size = 168
    const strokeWidth = 22
    const radius = (size - strokeWidth) / 2
    const circumference = 2 * Math.PI * radius

    const segments = [
        { label: 'Present', value: present, color: 'var(--status-present-solid)' },
        { label: 'Absent', value: absent, color: 'var(--status-absent-solid)' },
        { label: 'Pending', value: pending, color: 'var(--status-pending-solid)' },
    ]

    let cumulative = 0

    return (
        <div className="donut-layout">
            <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
                <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
                    <circle
                        cx={size / 2}
                        cy={size / 2}
                        r={radius}
                        fill="none"
                        stroke="var(--border-color)"
                        strokeWidth={strokeWidth}
                    />
                    {total > 0 &&
                        segments.map((seg) => {
                            if (seg.value <= 0) return null
                            const fraction = seg.value / total
                            const dashLength = fraction * circumference
                            const dashOffset = -cumulative * circumference
                            cumulative += fraction
                            return (
                                <circle
                                    key={seg.label}
                                    cx={size / 2}
                                    cy={size / 2}
                                    r={radius}
                                    fill="none"
                                    stroke={seg.color}
                                    strokeWidth={strokeWidth}
                                    strokeDasharray={`${dashLength} ${circumference}`}
                                    strokeDashoffset={dashOffset}
                                    transform={`rotate(-90 ${size / 2} ${size / 2})`}
                                />
                            )
                        })}
                </svg>
                <div
                    style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        textAlign: 'center',
                    }}
                >
                    <span style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                        {total}
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                        Students
                    </span>
                </div>
            </div>

            <div className="legend-list">
                {segments.map((seg) => {
                    const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0
                    return (
                        <div key={seg.label} className="legend-item">
                            <div className="legend-left">
                                <span
                                    style={{
                                        width: 10,
                                        height: 10,
                                        borderRadius: '50%',
                                        background: seg.color,
                                        display: 'inline-block',
                                    }}
                                />
                                <span>{seg.label}</span>
                            </div>
                            <strong style={{ color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                                {seg.value} ({pct}%)
                            </strong>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}

function addDays(dateStr, delta) {
    const [y, m, d] = dateStr.split('-').map(Number)
    const dt = new Date(Date.UTC(y, m - 1, d + delta))
    return dt.toISOString().slice(0, 10)
}

function shortDayLabel(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number)
    const dt = new Date(Date.UTC(y, m - 1, d))
    const day = dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
    return { day, shortDate: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}` }
}

export function WeeklyTrendChart({ records = [], anchorDate }) {
    const baseDate = anchorDate || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    const days = Array.from({ length: 7 }, (_, i) => addDays(baseDate, i - 6))

    const byDate = days.map((dateStr) => {
        const dayRows = records.filter((r) => r.date === dateStr)
        const present = dayRows.filter((r) => (r.status || 'Present') === 'Present').length
        const absent = dayRows.filter((r) => r.status === 'Absent').length
        const pending = dayRows.filter((r) => r.status === 'Pending').length
        return { dateStr, present, absent, pending, ...shortDayLabel(dateStr) }
    })

    const maxVal = Math.max(1, ...byDate.map((d) => Math.max(d.present, d.absent)))
    const hasAnyData = byDate.some((d) => d.present > 0 || d.absent > 0 || d.pending > 0)

    if (!hasAnyData) {
        return (
            <div className="empty-box" style={{ padding: '28px 16px' }}>
                <PieChart size={32} style={{ opacity: 0.45 }} />
                <h4>No Weekly Activity Yet</h4>
                <p style={{ fontSize: '0.84rem' }}>
                    Attendance records from the last 7 days will appear here automatically.
                </p>
            </div>
        )
    }

    const chartHeight = 148

    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 16, marginBottom: 12, fontSize: '0.78rem' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)' }}>
                    <span className="dot dot-green" /> Present
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)' }}>
                    <span className="dot dot-red" /> Absent
                </span>
            </div>

            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                    gap: 10,
                    alignItems: 'end',
                    paddingTop: 12,
                }}
            >
                {byDate.map((d) => {
                    const pHeight = d.present > 0 ? Math.max(8, Math.round((d.present / maxVal) * chartHeight)) : 3
                    const aHeight = d.absent > 0 ? Math.max(8, Math.round((d.absent / maxVal) * chartHeight)) : 3

                    return (
                        <div
                            key={d.dateStr}
                            title={`${d.dateStr}: ${d.present} Present, ${d.absent} Absent${d.pending ? `, ${d.pending} Pending` : ''}`}
                            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}
                        >
                            <div
                                style={{
                                    height: chartHeight + 18,
                                    display: 'flex',
                                    alignItems: 'flex-end',
                                    gap: 4,
                                    width: '100%',
                                    justifyContent: 'center',
                                    borderBottom: '1px solid var(--border-color)',
                                    paddingBottom: 4,
                                }}
                            >
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                                    {d.present > 0 && (
                                        <span style={{ fontSize: '0.68rem', fontWeight: 600, color: 'var(--status-present-text)' }}>
                                            {d.present}
                                        </span>
                                    )}
                                    <div
                                        style={{
                                            width: 14,
                                            height: pHeight,
                                            borderRadius: '4px 4px 0 0',
                                            background: d.present > 0 ? 'var(--status-present-solid)' : 'var(--border-color)',
                                            transition: 'height 0.25s ease',
                                        }}
                                    />
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                                    {d.absent > 0 && (
                                        <span style={{ fontSize: '0.68rem', fontWeight: 600, color: 'var(--status-absent-text)' }}>
                                            {d.absent}
                                        </span>
                                    )}
                                    <div
                                        style={{
                                            width: 14,
                                            height: aHeight,
                                            borderRadius: '4px 4px 0 0',
                                            background: d.absent > 0 ? 'var(--status-absent-solid)' : 'var(--border-color)',
                                            transition: 'height 0.25s ease',
                                        }}
                                    />
                                </div>
                            </div>
                            <div style={{ textAlign: 'center', lineHeight: 1.2 }}>
                                <div style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-primary)' }}>{d.day}</div>
                                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{d.shortDate}</div>
                            </div>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
