import { useCallback, useEffect, useMemo, useState } from 'react'
import { Users, Search, RefreshCw, AlertCircle, UserCheck } from 'lucide-react'
import StatusBadge from '../components/StatusBadge'
import { useToast } from '../context/ToastContext'

function Students() {
    const { showToast } = useToast()
    const [students, setStudents] = useState([])
    const [todaySummary, setTodaySummary] = useState(null)
    const [allRecords, setAllRecords] = useState([])
    const [search, setSearch] = useState('')
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    const fetchData = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const [stuRes, sumRes, allRes] = await Promise.all([
                fetch('/api/students'),
                fetch('/api/attendance/summary'),
                fetch('/api/attendance?date=all'),
            ])
            if (!stuRes.ok || !sumRes.ok || !allRes.ok) {
                throw new Error('Failed to load student directory')
            }
            const [stuData, sumData, allData] = await Promise.all([
                stuRes.json(),
                sumRes.json(),
                allRes.json(),
            ])
            setStudents(stuData.students || [])
            setTodaySummary(sumData)
            setAllRecords(allData || [])
        } catch (err) {
            const msg = err.message || 'Unable to fetch students'
            setError(msg)
            showToast(msg, 'error')
        } finally {
            setLoading(false)
        }
    }, [showToast])

    useEffect(() => {
        fetchData()
    }, [fetchData])

    const enrichedStudents = useMemo(() => {
        const todayMap = new Map()
        for (const row of todaySummary?.records || []) {
            todayMap.set(row.name, row)
        }

        return students
            .map((name, idx) => {
                const personalRows = allRecords.filter((r) => r.name === name && r.status !== 'Pending')
                const presentCount = personalRows.filter((r) => (r.status || 'Present') === 'Present').length
                const absentCount = personalRows.filter((r) => r.status === 'Absent').length
                const denom = presentCount + absentCount
                const rate = denom > 0 ? Math.round((presentCount / denom) * 100) : 0
                const latest = personalRows[0] || null
                const todayRow = todayMap.get(name)

                return {
                    id: idx + 1,
                    name,
                    todayStatus: todayRow?.status || (todaySummary?.is_working_day === false ? 'Holiday' : 'Pending'),
                    presentCount,
                    absentCount,
                    rate,
                    lastSeen: latest ? `${latest.date} • ${latest.time}` : 'No records yet',
                }
            })
            .filter((s) => s.name.toLowerCase().includes(search.trim().toLowerCase()))
    }, [students, todaySummary, allRecords, search])

    return (
        <div>
            {error && (
                <div className="error-banner">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <AlertCircle size={17} />
                        {error}
                    </span>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={fetchData}>
                        Retry
                    </button>
                </div>
            )}

            <div className="card">
                <div className="table-toolbar">
                    <div>
                        <div className="card-title">
                            <Users size={18} style={{ color: 'var(--accent)' }} />
                            Students ({students.length})
                        </div>
                        <div className="card-subtitle">
                            Enrolled students and individual attendance records
                        </div>
                    </div>

                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                        <div style={{ position: 'relative', minWidth: 220 }}>
                            <Search
                                size={15}
                                style={{
                                    position: 'absolute',
                                    left: 11,
                                    top: '50%',
                                    transform: 'translateY(-50%)',
                                    color: 'var(--text-muted)',
                                }}
                            />
                            <input
                                type="text"
                                className="input"
                                placeholder="Search student name..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                style={{ paddingLeft: 34 }}
                            />
                        </div>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={fetchData}>
                            <RefreshCw size={14} />
                            Refresh
                        </button>
                    </div>
                </div>

                {loading ? (
                    <div className="loading-box">
                        <div className="spinner" />
                        <span>Loading registered students...</span>
                    </div>
                ) : enrichedStudents.length === 0 ? (
                    <div className="empty-box">
                        <UserCheck size={34} style={{ opacity: 0.45 }} />
                        <h4>No Students Found</h4>
                        <p style={{ fontSize: '0.84rem' }}>
                            {search ? 'Try clearing your search query.' : 'No enrolled students found.'}
                        </p>
                    </div>
                ) : (
                    <div className="table-wrap">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th style={{ width: 60 }}>#</th>
                                    <th>Student Name</th>
                                    <th>Today&apos;s Status</th>
                                    <th>Days Present</th>
                                    <th>Days Absent</th>
                                    <th>Attendance %</th>
                                    <th>Last Recorded</th>
                                </tr>
                            </thead>
                            <tbody>
                                {enrichedStudents.map((stu) => (
                                    <tr key={stu.name}>
                                        <td style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{stu.id}</td>
                                        <td style={{ fontWeight: 600 }}>{stu.name}</td>
                                        <td>
                                            {stu.todayStatus === 'Holiday' ? (
                                                <span className="badge badge-neutral">Holiday / Off</span>
                                            ) : (
                                                <StatusBadge status={stu.todayStatus} />
                                            )}
                                        </td>
                                        <td style={{ color: 'var(--status-present-solid)', fontWeight: 600 }}>{stu.presentCount}</td>
                                        <td style={{ color: 'var(--status-absent-solid)', fontWeight: 600 }}>{stu.absentCount}</td>
                                        <td>
                                            <span style={{ fontWeight: 600 }}>{stu.rate}%</span>
                                        </td>
                                        <td style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>{stu.lastSeen}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    )
}

export default Students
