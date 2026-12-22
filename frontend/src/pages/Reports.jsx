import { useCallback, useEffect, useMemo, useState } from 'react'
import { BarChart3, Download, RefreshCw, AlertCircle } from 'lucide-react'
import { useToast } from '../context/ToastContext'

function exportReportCsv(filename, headers, rows) {
    const escapeCell = (val) => {
        const s = String(val ?? '')
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const lines = [
        headers.join(','),
        ...rows.map((r) => r.map(escapeCell).join(',')),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
}

function Reports() {
    const { showToast } = useToast()
    const [records, setRecords] = useState([])
    const [students, setStudents] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    const loadReports = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const [allRes, stuRes] = await Promise.all([
                fetch('/api/attendance?date=all'),
                fetch('/api/students'),
            ])
            if (!allRes.ok || !stuRes.ok) {
                throw new Error('Failed to load report data')
            }
            const [allData, stuData] = await Promise.all([allRes.json(), stuRes.json()])
            setRecords(allData || [])
            setStudents(stuData.students || [])
        } catch (err) {
            const msg = err.message || 'Unable to generate reports'
            setError(msg)
            showToast(msg, 'error')
        } finally {
            setLoading(false)
        }
    }, [showToast])

    useEffect(() => {
        loadReports()
    }, [loadReports])

    const dailyReport = useMemo(() => {
        const grouped = new Map()
        for (const r of records) {
            if (!grouped.has(r.date)) {
                grouped.set(r.date, { date: r.date, present: 0, absent: 0, pending: 0 })
            }
            const entry = grouped.get(r.date)
            const st = r.status || 'Present'
            if (st === 'Present') entry.present += 1
            else if (st === 'Absent') entry.absent += 1
            else entry.pending += 1
        }
        return Array.from(grouped.values())
            .sort((a, b) => (a.date < b.date ? 1 : -1))
            .map((d) => {
                const denom = Math.max(students.length, d.present + d.absent)
                const rate = denom > 0 ? Math.round((d.present / denom) * 1000) / 10 : 0
                return { ...d, rate }
            })
    }, [records, students.length])

    const studentReport = useMemo(() => {
        return students.map((name) => {
            const rows = records.filter((r) => r.name === name && r.status !== 'Pending')
            const present = rows.filter((r) => (r.status || 'Present') === 'Present').length
            const absent = rows.filter((r) => r.status === 'Absent').length
            const denom = present + absent
            const rate = denom > 0 ? Math.round((present / denom) * 1000) / 10 : 0
            return {
                name,
                present,
                absent,
                total: denom,
                rate,
            }
        })
    }, [records, students])

    return (
        <div>
            {error && (
                <div className="error-banner">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <AlertCircle size={17} />
                        {error}
                    </span>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={loadReports}>
                        Retry
                    </button>
                </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
                <div>
                    <h1 style={{ fontSize: '1.35rem', fontWeight: 700 }}>Attendance Reports</h1>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                        Daily and student-wise attendance summaries
                    </p>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={loadReports}>
                    <RefreshCw size={14} />
                    Refresh Reports
                </button>
            </div>

            {loading ? (
                <div className="card loading-box">
                    <div className="spinner" />
                    <span>Generating reports...</span>
                </div>
            ) : (
                <div className="grid-2">
                    {/* Daily Summary Report */}
                    <div className="card">
                        <div className="card-header">
                            <div>
                                <div className="card-title">
                                    <BarChart3 size={17} style={{ color: 'var(--accent)' }} />
                                    Date-Wise Summary
                                </div>
                                <div className="card-subtitle">{dailyReport.length} recorded date(s)</div>
                            </div>
                            <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                    exportReportCsv(
                                        'daily-attendance-report.csv',
                                        ['Date', 'Present', 'Absent', 'Pending', 'Attendance %'],
                                        dailyReport.map((d) => [d.date, d.present, d.absent, d.pending, `${d.rate}%`])
                                    )
                                    showToast('Downloaded daily attendance report', 'success')
                                }}
                                disabled={dailyReport.length === 0}
                            >
                                <Download size={14} />
                                Export CSV
                            </button>
                        </div>

                        {dailyReport.length === 0 ? (
                            <div className="empty-box">
                                <h4>No Daily Reports Yet</h4>
                                <p style={{ fontSize: '0.84rem' }}>Records will appear once attendance is logged.</p>
                            </div>
                        ) : (
                            <div className="table-wrap">
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            <th>Date</th>
                                            <th>Present</th>
                                            <th>Absent</th>
                                            <th>Pending</th>
                                            <th>Rate</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {dailyReport.map((d) => (
                                            <tr key={d.date}>
                                                <td style={{ fontWeight: 600 }}>{d.date}</td>
                                                <td style={{ color: 'var(--status-present-solid)', fontWeight: 600 }}>{d.present}</td>
                                                <td style={{ color: 'var(--status-absent-solid)', fontWeight: 600 }}>{d.absent}</td>
                                                <td style={{ color: 'var(--status-pending-solid)', fontWeight: 600 }}>{d.pending}</td>
                                                <td style={{ fontWeight: 600 }}>{d.rate}%</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

                    {/* Student Summary Report */}
                    <div className="card">
                        <div className="card-header">
                            <div>
                                <div className="card-title">
                                    <BarChart3 size={17} style={{ color: 'var(--accent)' }} />
                                    Student-Wise Summary
                                </div>
                                <div className="card-subtitle">{studentReport.length} registered student(s)</div>
                            </div>
                            <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                    exportReportCsv(
                                        'student-attendance-report.csv',
                                        ['Student Name', 'Present Days', 'Absent Days', 'Total Sessions', 'Attendance %'],
                                        studentReport.map((s) => [s.name, s.present, s.absent, s.total, `${s.rate}%`])
                                    )
                                    showToast('Downloaded student attendance report', 'success')
                                }}
                                disabled={studentReport.length === 0}
                            >
                                <Download size={14} />
                                Export CSV
                            </button>
                        </div>

                        {studentReport.length === 0 ? (
                            <div className="empty-box">
                                <h4>No Students Available</h4>
                                <p style={{ fontSize: '0.84rem' }}>Student summaries will appear once students are enrolled.</p>
                            </div>
                        ) : (
                            <div className="table-wrap">
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            <th>Student Name</th>
                                            <th>Present</th>
                                            <th>Absent</th>
                                            <th>Sessions</th>
                                            <th>Rate</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {studentReport.map((s) => (
                                            <tr key={s.name}>
                                                <td style={{ fontWeight: 600 }}>{s.name}</td>
                                                <td style={{ color: 'var(--status-present-solid)', fontWeight: 600 }}>{s.present}</td>
                                                <td style={{ color: 'var(--status-absent-solid)', fontWeight: 600 }}>{s.absent}</td>
                                                <td>{s.total}</td>
                                                <td style={{ fontWeight: 600 }}>{s.rate}%</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}

export default Reports
