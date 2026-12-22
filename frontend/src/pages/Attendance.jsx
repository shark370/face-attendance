import { useCallback, useEffect, useMemo, useState } from 'react'
import {
    ClipboardCheck,
    Search,
    Download,
    RefreshCw,
    ArrowUpDown,
    ChevronLeft,
    ChevronRight,
    Calendar,
    AlertCircle,
} from 'lucide-react'
import CountdownBanner from '../components/CountdownBanner'
import StatusBadge from '../components/StatusBadge'
import { useToast } from '../context/ToastContext'

function downloadCsv(filename, rows) {
    const header = ['Date', 'Name', 'Time', 'Status']
    const escapeCell = (val) => {
        const s = String(val ?? '')
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const lines = [
        header.join(','),
        ...rows.map((r) => [r.date, r.name, r.time, r.status || 'Present'].map(escapeCell).join(',')),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
}

function Attendance() {
    const { showToast } = useToast()
    const [config, setConfig] = useState(null)
    const [summary, setSummary] = useState(null)
    const [selectedDate, setSelectedDate] = useState('')
    const [searchQuery, setSearchQuery] = useState('')
    const [statusFilter, setStatusFilter] = useState('All')
    const [sortField, setSortField] = useState('date')
    const [sortDir, setSortDir] = useState('desc')
    const [pageSize, setPageSize] = useState(10)
    const [page, setPage] = useState(1)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    const fetchConfig = useCallback(async () => {
        const res = await fetch('/api/config')
        if (!res.ok) throw new Error('Failed to load schedule config')
        const data = await res.json()
        setConfig(data)
        return data
    }, [])

    const fetchSummary = useCallback(async (dateArg) => {
        const query = dateArg ? `?date=${encodeURIComponent(dateArg)}` : ''
        const res = await fetch(`/api/attendance/summary${query}`)
        if (!res.ok) throw new Error('Failed to load attendance records')
        const data = await res.json()
        setSummary(data)
        if (!dateArg && data.date) {
            setSelectedDate(data.date)
        }
        return data
    }, [])

    const refreshAll = useCallback(async (silent = false) => {
        if (!silent) setLoading(true)
        setError('')
        try {
            const cfg = await fetchConfig()
            const target = selectedDate || cfg.server_date_ist
            await fetchSummary(target)
        } catch (err) {
            const msg = err.message || 'Unable to load attendance'
            setError(msg)
            if (!silent) showToast(msg, 'error')
        } finally {
            setLoading(false)
        }
    }, [fetchConfig, fetchSummary, selectedDate, showToast])

    useEffect(() => {
        let mounted = true
        ;(async () => {
            setLoading(true)
            try {
                const cfg = await fetchConfig()
                if (!mounted) return
                const initialDate = cfg.server_date_ist || ''
                setSelectedDate(initialDate)
                await fetchSummary(initialDate)
            } catch (err) {
                if (mounted) setError(err.message || 'Failed to initialize attendance page')
            } finally {
                if (mounted) setLoading(false)
            }
        })()
        return () => {
            mounted = false
        }
    }, [fetchConfig, fetchSummary])

    useEffect(() => {
        const id = setInterval(() => {
            if (selectedDate) refreshAll(true)
        }, 10000)
        return () => clearInterval(id)
    }, [selectedDate, refreshAll])

    const handleDateChange = async (newDate) => {
        setSelectedDate(newDate)
        setPage(1)
        setLoading(true)
        setError('')
        try {
            await fetchSummary(newDate)
        } catch (err) {
            setError(err.message || 'Failed to filter by date')
        } finally {
            setLoading(false)
        }
    }

    const toggleSort = (field) => {
        if (sortField === field) {
            setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
        } else {
            setSortField(field)
            setSortDir(field === 'name' || field === 'status' ? 'asc' : 'desc')
        }
        setPage(1)
    }

    const filteredAndSorted = useMemo(() => {
        const rows = summary?.records || []
        const q = searchQuery.trim().toLowerCase()
        const filtered = rows.filter((row) => {
            const st = row.status || 'Present'
            if (statusFilter !== 'All' && st !== statusFilter) return false
            if (q && !row.name.toLowerCase().includes(q) && !row.date.includes(q)) return false
            return true
        })

        return [...filtered].sort((a, b) => {
            const valA = String(a[sortField] || 'Present').toLowerCase()
            const valB = String(b[sortField] || 'Present').toLowerCase()
            if (valA < valB) return sortDir === 'asc' ? -1 : 1
            if (valA > valB) return sortDir === 'asc' ? 1 : -1
            return 0
        })
    }, [summary, searchQuery, statusFilter, sortField, sortDir])

    const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize))
    const currentPage = Math.min(page, totalPages)
    const paginatedRows = filteredAndSorted.slice((currentPage - 1) * pageSize, currentPage * pageSize)

    const handleExportCsv = () => {
        if (filteredAndSorted.length === 0) {
            showToast('No rows available to export', 'info')
            return
        }
        const suffix = selectedDate || 'all'
        downloadCsv(`attendance-${suffix}.csv`, filteredAndSorted)
        showToast(`Exported ${filteredAndSorted.length} attendance records`, 'success')
    }

    return (
        <div>
            {error && (
                <div className="error-banner">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <AlertCircle size={17} />
                        {error}
                    </span>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => refreshAll()}>
                        Retry
                    </button>
                </div>
            )}

            <CountdownBanner config={config} onDeadlineReached={() => refreshAll(true)} />

            {/* Compact KPI summary for selected date */}
            {summary && (
                <div className="kpi-grid">
                    <div className="kpi-card">
                        <div className="kpi-label">Total Students</div>
                        <div className="kpi-value">{summary.total_students}</div>
                    </div>
                    <div className="kpi-card">
                        <div className="kpi-label">Present</div>
                        <div className="kpi-value" style={{ color: 'var(--status-present-solid)' }}>
                            {summary.present_count}
                        </div>
                    </div>
                    <div className="kpi-card">
                        <div className="kpi-label">Absent</div>
                        <div className="kpi-value" style={{ color: 'var(--status-absent-solid)' }}>
                            {summary.absent_count}
                        </div>
                    </div>
                    <div className="kpi-card">
                        <div className="kpi-label">Pending</div>
                        <div className="kpi-value" style={{ color: 'var(--status-pending-solid)' }}>
                            {summary.pending_count}
                        </div>
                    </div>
                    <div className="kpi-card">
                        <div className="kpi-label">Attendance %</div>
                        <div className="kpi-value">{summary.attendance_percentage}%</div>
                    </div>
                </div>
            )}

            <div className="card">
                <div className="table-toolbar">
                    <div>
                        <div className="card-title">
                            <ClipboardCheck size={18} style={{ color: 'var(--accent)' }} />
                            Attendance Logs ({selectedDate === 'all' ? 'All Dates' : selectedDate || 'Today'})
                        </div>
                        <div className="card-subtitle">
                            Search, filter by date or status, sort columns, paginate, and export CSV
                        </div>
                    </div>

                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => refreshAll()}>
                            <RefreshCw size={14} />
                            Refresh
                        </button>
                        <button type="button" className="btn btn-primary btn-sm" onClick={handleExportCsv}>
                            <Download size={14} />
                            Export CSV
                        </button>
                    </div>
                </div>

                {/* Filters Bar */}
                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                        gap: 12,
                        marginBottom: 14,
                    }}
                >
                    <div style={{ position: 'relative' }}>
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
                            placeholder="Search student..."
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value)
                                setPage(1)
                            }}
                            style={{ paddingLeft: 34 }}
                        />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Calendar size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                        <input
                            id="filter-date-input"
                            type="date"
                            className="input"
                            value={selectedDate === 'all' ? '' : selectedDate}
                            onChange={(e) => handleDateChange(e.target.value || 'all')}
                        />
                    </div>

                    <select
                        className="select"
                        value={statusFilter}
                        onChange={(e) => {
                            setStatusFilter(e.target.value)
                            setPage(1)
                        }}
                        aria-label="Filter by status"
                    >
                        <option value="All">All Statuses</option>
                        <option value="Present">Present</option>
                        <option value="Absent">Absent</option>
                        <option value="Pending">Pending</option>
                    </select>

                    <div style={{ display: 'flex', gap: 8 }}>
                        {config?.server_date_ist && (
                            <button
                                type="button"
                                className={`btn btn-sm ${selectedDate === config.server_date_ist ? 'btn-primary' : 'btn-secondary'}`}
                                style={{ flex: 1 }}
                                onClick={() => handleDateChange(config.server_date_ist)}
                            >
                                Today
                            </button>
                        )}
                        <button
                            type="button"
                            className={`btn btn-sm ${selectedDate === 'all' ? 'btn-primary' : 'btn-secondary'}`}
                            style={{ flex: 1 }}
                            onClick={() => handleDateChange('all')}
                        >
                            All Dates
                        </button>
                    </div>
                </div>

                {summary?.available_dates?.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 14 }}>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                            Quick Dates:
                        </span>
                        {summary.available_dates.slice(0, 6).map((d) => (
                            <button
                                key={d}
                                type="button"
                                className={`btn btn-sm ${selectedDate === d ? 'btn-primary' : 'btn-secondary'}`}
                                style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                                onClick={() => handleDateChange(d)}
                            >
                                {d}
                            </button>
                        ))}
                    </div>
                )}

                {loading && !summary ? (
                    <div className="loading-box">
                        <div className="spinner" />
                        <span>Loading attendance records...</span>
                    </div>
                ) : filteredAndSorted.length === 0 ? (
                    <div className="empty-box">
                        <ClipboardCheck size={34} style={{ opacity: 0.45 }} />
                        <h4>
                            {summary && !summary.is_working_day && selectedDate !== 'all'
                                ? `Holiday / Non-Working Day (${summary.holiday_reason})`
                                : 'No Matching Attendance Records'}
                        </h4>
                        <p style={{ fontSize: '0.84rem' }}>
                            {summary && !summary.is_working_day && selectedDate !== 'all'
                                ? 'Attendance generation is disabled on non-working days.'
                                : 'Adjust your search, status, or date filter to view records.'}
                        </p>
                    </div>
                ) : (
                    <div className="table-wrap">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th style={{ width: 60 }}>#</th>
                                    <th className="sortable" onClick={() => toggleSort('date')}>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                            Date <ArrowUpDown size={13} />
                                        </span>
                                    </th>
                                    <th className="sortable" onClick={() => toggleSort('name')}>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                            Student Name <ArrowUpDown size={13} />
                                        </span>
                                    </th>
                                    <th className="sortable" onClick={() => toggleSort('time')}>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                            Time <ArrowUpDown size={13} />
                                        </span>
                                    </th>
                                    <th className="sortable" onClick={() => toggleSort('status')}>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                            Status <ArrowUpDown size={13} />
                                        </span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {paginatedRows.map((record, idx) => (
                                    <tr key={`${record.date}-${record.name}-${idx}`}>
                                        <td style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                                            {(currentPage - 1) * pageSize + idx + 1}
                                        </td>
                                        <td style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{record.date}</td>
                                        <td style={{ fontWeight: 600 }}>{record.name}</td>
                                        <td style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                                            {record.time}
                                        </td>
                                        <td>
                                            <StatusBadge status={record.status} />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>

                        <div className="pagination-bar">
                            <div>
                                Showing {(currentPage - 1) * pageSize + 1}–
                                {Math.min(currentPage * pageSize, filteredAndSorted.length)} of {filteredAndSorted.length} records
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <select
                                    className="select"
                                    style={{ width: 'auto', padding: '5px 10px', fontSize: '0.8rem' }}
                                    value={pageSize}
                                    onChange={(e) => {
                                        setPageSize(Number(e.target.value))
                                        setPage(1)
                                    }}
                                    aria-label="Rows per page"
                                >
                                    <option value={5}>5 / page</option>
                                    <option value={10}>10 / page</option>
                                    <option value={25}>25 / page</option>
                                    <option value={50}>50 / page</option>
                                </select>

                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                                    disabled={currentPage <= 1}
                                    aria-label="Previous page"
                                >
                                    <ChevronLeft size={14} />
                                </button>
                                <span style={{ fontWeight: 600 }}>
                                    {currentPage} / {totalPages}
                                </span>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                    disabled={currentPage >= totalPages}
                                    aria-label="Next page"
                                >
                                    <ChevronRight size={14} />
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    )
}

export default Attendance
