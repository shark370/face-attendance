import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
    Users,
    CheckCircle2,
    XCircle,
    Clock,
    Percent,
    RefreshCw,
    Camera,
    ClipboardCheck,
    Settings,
    AlertCircle,
    Activity,
} from 'lucide-react'
import CountdownBanner from '../components/CountdownBanner'
import StatusBadge from '../components/StatusBadge'
import { AttendanceDonutChart, WeeklyTrendChart } from '../components/Charts'
import { useToast } from '../context/ToastContext'

function Dashboard() {
    const { showToast } = useToast()
    const [config, setConfig] = useState(null)
    const [summary, setSummary] = useState(null)
    const [allRecords, setAllRecords] = useState([])
    const [cameraStatus, setCameraStatus] = useState({ running: false, message: 'Camera is stopped' })
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    const loadDashboard = useCallback(async (silent = false) => {
        if (!silent) setLoading(true)
        setError('')
        try {
            const [cfgRes, sumRes, allRes, camRes] = await Promise.all([
                fetch('/api/config'),
                fetch('/api/attendance/summary'),
                fetch('/api/attendance?date=all'),
                fetch('/api/camera/status'),
            ])
            if (!cfgRes.ok || !sumRes.ok || !allRes.ok || !camRes.ok) {
                throw new Error('Failed to load dashboard data from backend')
            }
            const [cfgData, sumData, allData, camData] = await Promise.all([
                cfgRes.json(),
                sumRes.json(),
                allRes.json(),
                camRes.json(),
            ])
            setConfig(cfgData)
            setSummary(sumData)
            setAllRecords(allData)
            setCameraStatus(camData)
        } catch (err) {
            const msg = err.message || 'Unable to reach FastAPI backend'
            setError(msg)
            if (!silent) showToast(msg, 'error')
        } finally {
            setLoading(false)
        }
    }, [showToast])

    useEffect(() => {
        loadDashboard()
        const id = setInterval(() => loadDashboard(true), 10000)
        return () => clearInterval(id)
    }, [loadDashboard])

    if (loading && !summary) {
        return (
            <div className="card loading-box">
                <div className="spinner" />
                <span>Loading dashboard metrics...</span>
            </div>
        )
    }

    const total = summary?.total_students ?? 0
    const present = summary?.present_count ?? 0
    const absent = summary?.absent_count ?? 0
    const pending = summary?.pending_count ?? 0
    const percentage = summary?.attendance_percentage ?? 0
    const todayRecords = summary?.records ?? []

    return (
        <div>
            {error && (
                <div className="error-banner">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <AlertCircle size={17} />
                        {error}
                    </span>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadDashboard()}>
                        Retry
                    </button>
                </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
                <div>
                    <h1 style={{ fontSize: '1.35rem', fontWeight: 700 }}>Attendance Overview</h1>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                        Real-time metrics for {summary?.date || config?.server_date_ist || 'today'} (Asia/Kolkata)
                    </p>
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <Link to="/camera" className="btn btn-primary btn-sm">
                        <Camera size={15} />
                        Open Live Camera
                    </Link>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadDashboard()}>
                        <RefreshCw size={15} />
                        Refresh
                    </button>
                </div>
            </div>

            <CountdownBanner config={config} onDeadlineReached={() => loadDashboard(true)} />

            {/* 5 KPI Cards */}
            <div className="kpi-grid">
                <div className="kpi-card">
                    <div className="kpi-top">
                        <span className="kpi-label">Total Students</span>
                        <span className="kpi-icon kpi-icon-navy">
                            <Users size={17} />
                        </span>
                    </div>
                    <div className="kpi-value">{total}</div>
                    <div className="kpi-foot">Enrolled students</div>
                </div>

                <div className="kpi-card">
                    <div className="kpi-top">
                        <span className="kpi-label">Present</span>
                        <span className="kpi-icon kpi-icon-green">
                            <CheckCircle2 size={17} />
                        </span>
                    </div>
                    <div className="kpi-value" style={{ color: 'var(--status-present-solid)' }}>{present}</div>
                    <div className="kpi-foot">Marked within window</div>
                </div>

                <div className="kpi-card">
                    <div className="kpi-top">
                        <span className="kpi-label">Absent</span>
                        <span className="kpi-icon kpi-icon-red">
                            <XCircle size={17} />
                        </span>
                    </div>
                    <div className="kpi-value" style={{ color: 'var(--status-absent-solid)' }}>{absent}</div>
                    <div className="kpi-foot">Auto-marked after deadline</div>
                </div>

                <div className="kpi-card">
                    <div className="kpi-top">
                        <span className="kpi-label">Pending</span>
                        <span className="kpi-icon kpi-icon-orange">
                            <Clock size={17} />
                        </span>
                    </div>
                    <div className="kpi-value" style={{ color: 'var(--status-pending-solid)' }}>{pending}</div>
                    <div className="kpi-foot">Awaiting recognition</div>
                </div>

                <div className="kpi-card">
                    <div className="kpi-top">
                        <span className="kpi-label">Attendance Rate</span>
                        <span className="kpi-icon kpi-icon-navy">
                            <Percent size={17} />
                        </span>
                    </div>
                    <div className="kpi-value">{percentage}%</div>
                    <div className="kpi-foot">{summary?.is_working_day ? 'Working day' : summary?.holiday_reason || 'Holiday'}</div>
                </div>
            </div>

            {/* Charts */}
            <div className="grid-2" style={{ marginBottom: 20 }}>
                <div className="card">
                    <div className="card-header">
                        <div>
                            <div className="card-title">Today&apos;s Attendance Distribution</div>
                            <div className="card-subtitle">Present, Absent, and Pending breakdown</div>
                        </div>
                    </div>
                    <AttendanceDonutChart present={present} absent={absent} pending={pending} />
                </div>

                <div className="card">
                    <div className="card-header">
                        <div>
                            <div className="card-title">Weekly Attendance Trend</div>
                            <div className="card-subtitle">Actual records across the last 7 days (IST)</div>
                        </div>
                    </div>
                    <WeeklyTrendChart records={allRecords} anchorDate={config?.server_date_ist} />
                </div>
            </div>

            {/* Bottom Row: Today's Status & Quick Actions */}
            <div className="grid-2">
                <div className="card">
                    <div className="card-header">
                        <div className="card-title">
                            <Activity size={17} style={{ color: 'var(--accent)' }} />
                            Today&apos;s Student Status
                        </div>
                        <Link to="/attendance" className="btn btn-secondary btn-sm">
                            View Full Table
                        </Link>
                    </div>

                    {todayRecords.length === 0 ? (
                        <div className="empty-box" style={{ padding: '24px 12px' }}>
                            <Clock size={28} style={{ opacity: 0.45 }} />
                            <h4>No Records for Today</h4>
                            <p style={{ fontSize: '0.84rem' }}>
                                {summary?.is_working_day === false
                                    ? summary.holiday_reason
                                    : 'No attendance entries recorded yet.'}
                            </p>
                        </div>
                    ) : (
                        <ul className="activity-list">
                            {todayRecords.slice(0, 6).map((row, idx) => (
                                <li key={`${row.date}-${row.name}-${idx}`} className="activity-item">
                                    <div>
                                        <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{row.name}</div>
                                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                            {row.date} • {row.time === '--' ? 'Awaiting check-in' : row.time}
                                        </div>
                                    </div>
                                    <StatusBadge status={row.status} />
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                <div className="card">
                    <div className="card-header">
                        <div className="card-title">System Status & Shortcuts</div>
                    </div>

                    <div className="activity-list">
                        <div className="activity-item">
                            <div>
                                <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Face Recognition Camera</div>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{cameraStatus.message}</div>
                            </div>
                            <span className={`badge ${cameraStatus.running ? 'badge-present' : 'badge-neutral'}`}>
                                <span className={`dot ${cameraStatus.running ? 'dot-green' : 'dot-slate'}`} />
                                {cameraStatus.running ? 'Running' : 'Stopped'}
                            </span>
                        </div>

                        <div className="activity-item">
                            <div>
                                <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Automatic Finalization</div>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                    Marks remaining students absent daily at {config?.end_time || '09:30'} IST
                                </div>
                            </div>
                            <span className="badge badge-present">Active</span>
                        </div>

                        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
                            <Link to="/attendance" className="btn btn-secondary btn-sm">
                                <ClipboardCheck size={15} />
                                Attendance Logs
                            </Link>
                            <Link to="/settings" className="btn btn-secondary btn-sm">
                                <Settings size={15} />
                                Time & Holiday Settings
                            </Link>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}

export default Dashboard
