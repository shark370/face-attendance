import { useCallback, useEffect, useState } from 'react'
import {
    Camera as CameraIcon,
    Play,
    Square,
    RefreshCw,
    Clock,
    AlertCircle,
} from 'lucide-react'
import CountdownBanner from '../components/CountdownBanner'
import StatusBadge from '../components/StatusBadge'
import { useToast } from '../context/ToastContext'

function Camera() {
    const { showToast } = useToast()
    const [cameraStatus, setCameraStatus] = useState({ running: false, message: 'Camera is stopped' })
    const [config, setConfig] = useState(null)
    const [recentRecords, setRecentRecords] = useState([])
    const [liveEvents, setLiveEvents] = useState([])
    const [actionLoading, setActionLoading] = useState(false)
    const [initialLoading, setInitialLoading] = useState(true)
    const [error, setError] = useState('')

    const fetchAll = useCallback(async (silent = false) => {
        if (!silent) setInitialLoading(true)
        try {
            const [statusRes, cfgRes, attRes, evtRes] = await Promise.all([
                fetch('/api/camera/status'),
                fetch('/api/config'),
                fetch('/api/attendance'),
                fetch('/api/events'),
            ])
            if (!statusRes.ok || !cfgRes.ok || !attRes.ok) {
                throw new Error('Failed to communicate with camera backend')
            }
            const [statusData, cfgData, attData, evtData] = await Promise.all([
                statusRes.json(),
                cfgRes.json(),
                attRes.json(),
                evtRes.ok ? evtRes.json() : [],
            ])
            setCameraStatus(statusData)
            setConfig(cfgData)
            setRecentRecords(attData.slice(0, 8))
            setLiveEvents(Array.isArray(evtData) ? evtData.slice().reverse().slice(0, 5) : [])
            setError('')
        } catch (err) {
            setError(err.message || 'Backend connection error')
        } finally {
            setInitialLoading(false)
        }
    }, [])

    useEffect(() => {
        fetchAll()
        const id = setInterval(() => fetchAll(true), 3000)
        return () => clearInterval(id)
    }, [fetchAll])

    const startCamera = async () => {
        setActionLoading(true)
        try {
            const res = await fetch('/api/camera/start', { method: 'POST' })
            const data = await res.json()
            if (!res.ok) {
                throw new Error(data.detail || 'Could not start camera')
            }
            setCameraStatus(data)
            showToast(data.message || 'Camera started', 'success')
        } catch (err) {
            showToast(err.message || 'Failed to start camera', 'error')
        } finally {
            setActionLoading(false)
        }
    }

    const stopCamera = async () => {
        setActionLoading(true)
        try {
            const res = await fetch('/api/camera/stop', { method: 'POST' })
            const data = await res.json()
            if (!res.ok) {
                throw new Error(data.detail || 'Could not stop camera')
            }
            setCameraStatus(data)
            showToast(data.message || 'Camera stopped', 'info')
        } catch (err) {
            showToast(err.message || 'Failed to stop camera', 'error')
        } finally {
            setActionLoading(false)
        }
    }

    return (
        <div>
            {error && (
                <div className="error-banner">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <AlertCircle size={17} />
                        {error}
                    </span>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => fetchAll()}>
                        Retry
                    </button>
                </div>
            )}

            <CountdownBanner config={config} onDeadlineReached={() => fetchAll(true)} />

            <div className="grid-camera">
                {/* Large Camera Preview + Controls */}
                <div className="card">
                    <div className="card-header">
                        <div>
                            <div className="card-title">
                                <CameraIcon size={18} style={{ color: 'var(--accent)' }} />
                                Live Camera Preview
                            </div>
                            <div className="card-subtitle">
                                Start or stop live attendance tracking
                            </div>
                        </div>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => fetchAll()}>
                            <RefreshCw size={14} />
                            Sync
                        </button>
                    </div>

                    <div className={`camera-stage ${cameraStatus.running ? 'active' : ''}`}>
                        <div className="camera-stage-badge">
                            <span className={`dot ${cameraStatus.running ? 'dot-green' : 'dot-red'}`} />
                            {cameraStatus.running ? 'LIVE RECOGNITION ACTIVE' : 'CAMERA STANDBY'}
                        </div>

                        <div className="camera-stage-icon">
                            <CameraIcon size={34} />
                        </div>

                        <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: 6 }}>
                            {cameraStatus.running ? 'Camera Window Active' : 'Camera Feed Inactive'}
                        </h3>
                        <p style={{ fontSize: '0.86rem', color: '#94a3b8', maxWidth: 420 }}>
                            {cameraStatus.running
                                ? 'The live camera window is active and marking student attendance automatically.'
                                : 'Click Start Camera to begin live attendance tracking.'}
                        </p>
                    </div>

                    <div
                        style={{
                            marginTop: 16,
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 12,
                        }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            <span className={`badge ${cameraStatus.running ? 'badge-present' : 'badge-neutral'}`}>
                                <span className={`dot ${cameraStatus.running ? 'dot-green' : 'dot-slate'}`} />
                                {cameraStatus.running ? 'Running' : 'Stopped'}
                            </span>
                            <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                                {cameraStatus.message}
                            </span>
                        </div>

                        <div style={{ display: 'flex', gap: 10 }}>
                            <button
                                type="button"
                                className="btn btn-success"
                                onClick={startCamera}
                                disabled={actionLoading || cameraStatus.running}
                            >
                                <Play size={16} />
                                {actionLoading && !cameraStatus.running ? 'Starting...' : 'Start Camera'}
                            </button>
                            <button
                                type="button"
                                className="btn btn-danger"
                                onClick={stopCamera}
                                disabled={actionLoading || !cameraStatus.running}
                            >
                                <Square size={16} />
                                {actionLoading && cameraStatus.running ? 'Stopping...' : 'Stop Camera'}
                            </button>
                        </div>
                    </div>
                </div>

                {/* Right Column: Recognition Status + Recent Attendance Activity */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <div className="card">
                        <div className="card-header">
                            <div className="card-title">
                                <Clock size={17} style={{ color: 'var(--accent)' }} />
                                Recent Attendance Activity
                            </div>
                        </div>

                        {initialLoading ? (
                            <div className="loading-box" style={{ padding: '24px 12px' }}>
                                <div className="spinner" />
                                <span>Loading activity...</span>
                            </div>
                        ) : recentRecords.length === 0 ? (
                            <div className="empty-box" style={{ padding: '24px 12px' }}>
                                <Clock size={28} style={{ opacity: 0.45 }} />
                                <h4>No Recent Activity</h4>
                                <p style={{ fontSize: '0.82rem' }}>Recognized students will appear here.</p>
                            </div>
                        ) : (
                            <ul className="activity-list">
                                {recentRecords.map((item, idx) => (
                                    <li key={`${item.date}-${item.name}-${idx}`} className="activity-item">
                                        <div>
                                            <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{item.name}</div>
                                            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                                {item.date} {item.time !== '--' ? `• ${item.time}` : '• Pending check-in'}
                                            </div>
                                        </div>
                                        <StatusBadge status={item.status} />
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    {liveEvents.length > 0 && (
                        <div className="card">
                            <div className="card-header">
                                <div className="card-title">Live Stream Events</div>
                            </div>
                            <ul className="activity-list">
                                {liveEvents.map((ev, i) => (
                                    <li key={`${ev.timestamp}-${i}`} className="activity-item">
                                        <div>
                                            <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{ev.name}</div>
                                            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{ev.status}</div>
                                        </div>
                                        <span className="badge badge-neutral">{ev.timestamp}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}

export default Camera
