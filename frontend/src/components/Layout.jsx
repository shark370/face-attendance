import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
    LayoutDashboard,
    Camera,
    Users,
    ClipboardCheck,
    BarChart3,
    Settings,
    PanelLeftClose,
    PanelLeftOpen,
    Menu,
    X,
    Sun,
    Moon,
    ScanFace,
} from 'lucide-react'

const NAV_ITEMS = [
    { path: '/', label: 'Dashboard', icon: LayoutDashboard, subtitle: 'Attendance overview & summary' },
    { path: '/camera', label: 'Live Camera', icon: Camera, subtitle: 'Live attendance tracking' },
    { path: '/students', label: 'Students', icon: Users, subtitle: 'Student attendance overview' },
    { path: '/attendance', label: 'Attendance', icon: ClipboardCheck, subtitle: 'Attendance logs & export' },
    { path: '/reports', label: 'Reports', icon: BarChart3, subtitle: 'Daily & student summaries' },
    { path: '/settings', label: 'Settings', icon: Settings, subtitle: 'Schedule, working days & holidays' },
]

function Layout({ children }) {
    const location = useLocation()
    const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar_collapsed') === 'true')
    const [mobileOpen, setMobileOpen] = useState(false)
    const [theme, setTheme] = useState(() => localStorage.getItem('ui_theme') || 'light')
    const [cameraRunning, setCameraRunning] = useState(false)

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme)
        localStorage.setItem('ui_theme', theme)
    }, [theme])

    useEffect(() => {
        localStorage.setItem('sidebar_collapsed', String(collapsed))
    }, [collapsed])

    useEffect(() => {
        setMobileOpen(false)
    }, [location.pathname])

    useEffect(() => {
        let active = true
        const pollCamera = async () => {
            try {
                const res = await fetch('/api/camera/status')
                if (res.ok && active) {
                    const data = await res.json()
                    setCameraRunning(Boolean(data.running))
                }
            } catch {
                // Keep quiet on topbar background poll
            }
        }
        pollCamera()
        const id = setInterval(pollCamera, 5000)
        return () => {
            active = false
            clearInterval(id)
        }
    }, [])

    const currentRoute = NAV_ITEMS.find((item) => item.path === location.pathname) || NAV_ITEMS[0]

    return (
        <div className="app-shell">
            <div
                className={`mobile-backdrop ${mobileOpen ? 'open' : ''}`}
                onClick={() => setMobileOpen(false)}
            />

            <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
                <div className="sidebar-header">
                    <NavLink to="/" className="brand">
                        <span className="brand-mark">
                            <ScanFace size={18} />
                        </span>
                        <span className="brand-text">FaceAttend</span>
                    </NavLink>

                    <button
                        type="button"
                        className="sidebar-toggle-btn"
                        onClick={() => setCollapsed((c) => !c)}
                        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                    >
                        {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
                    </button>

                    {mobileOpen && (
                        <button
                            type="button"
                            className="icon-btn"
                            onClick={() => setMobileOpen(false)}
                            style={{ background: 'transparent', borderColor: 'rgba(255,255,255,0.2)', color: '#fff' }}
                            aria-label="Close navigation menu"
                        >
                            <X size={18} />
                        </button>
                    )}
                </div>

                <nav className="sidebar-nav" aria-label="Main navigation">
                    <div className="sidebar-section-label">Navigation</div>
                    {NAV_ITEMS.map((item) => {
                        const Icon = item.icon
                        return (
                            <NavLink
                                key={item.path}
                                to={item.path}
                                end={item.path === '/'}
                                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                                title={collapsed ? item.label : undefined}
                            >
                                <Icon size={18} style={{ flexShrink: 0 }} />
                                <span className="nav-item-label">{item.label}</span>
                            </NavLink>
                        )
                    })}
                </nav>

                <div className="sidebar-footer">
                    <span className={`dot ${cameraRunning ? 'dot-green' : 'dot-slate'}`} />
                    <span className="sidebar-footer-text">
                        Camera: {cameraRunning ? 'Active' : 'Standby'}
                    </span>
                </div>
            </aside>

            <div className={`main-wrapper ${collapsed ? 'sidebar-collapsed' : ''}`}>
                <header className="topbar">
                    <div className="topbar-left">
                        <button
                            type="button"
                            className="mobile-menu-btn"
                            onClick={() => setMobileOpen(true)}
                            aria-label="Open navigation menu"
                        >
                            <Menu size={18} />
                        </button>
                        <div className="topbar-title-group">
                            <div className="topbar-title">{currentRoute.label}</div>
                            <div className="topbar-subtitle">{currentRoute.subtitle}</div>
                        </div>
                    </div>

                    <div className="topbar-right">
                        <span className="pill-indicator hide-mobile">
                            <span className={`dot ${cameraRunning ? 'dot-green' : 'dot-slate'}`} />
                            Camera {cameraRunning ? 'Running' : 'Off'}
                        </span>
                        <span className="pill-indicator hide-mobile">Asia/Kolkata</span>
                        <button
                            type="button"
                            className="icon-btn"
                            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                            title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
                            aria-label="Toggle light and dark mode"
                        >
                            {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
                        </button>
                    </div>
                </header>

                <main className="page-content">{children}</main>
            </div>
        </div>
    )
}

export default Layout
