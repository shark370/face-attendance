import { Link } from 'react-router-dom'

function Landing() {
    return (
        <div className="landing">
            {/* Hero Section */}
            <section className="hero">
                <div className="container">
                    <div className="hero-content">
                        <div className="hero-text">
                            <h1>
                                Smart <span className="highlight">Attendance</span><br />
                                Made Simple
                            </h1>
                            <p>
                                Revolutionary facial recognition powered attendance system.
                                Fast, accurate, and completely automated. Say goodbye to
                                manual roll calls forever.
                            </p>
                            <div className="hero-buttons">
                                <Link to="/camera" className="btn btn-primary">
                                    📷 Start Camera
                                </Link>
                                <Link to="/attendance" className="btn btn-secondary">
                                    📊 View Records
                                </Link>
                            </div>
                        </div>

                        <div className="hero-visual">
                            <div className="hero-card">
                                <div className="face-icon">
                                    👤
                                </div>
                                <div className="scan-line"></div>
                                <p style={{ textAlign: 'center', fontWeight: 600 }}>
                                    Face Recognition Active
                                </p>
                            </div>

                            {/* Floating shapes */}
                            <div className="shape shape-1"></div>
                            <div className="shape shape-2"></div>
                            <div className="shape shape-3"></div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Features Section */}
            <section className="features">
                <div className="container">
                    <h2 className="section-title">
                        <span className="underline">Why FaceAttend?</span>
                    </h2>

                    <div className="features-grid">
                        <div className="card feature-card">
                            <div className="feature-icon">⚡</div>
                            <h3>Lightning Fast</h3>
                            <p>
                                Mark attendance in under 1 second. No more waiting
                                in long queues or signing sheets.
                            </p>
                        </div>

                        <div className="card feature-card">
                            <div className="feature-icon">🔒</div>
                            <h3>Proxy-Proof</h3>
                            <p>
                                Advanced facial recognition ensures only the right
                                person can mark their attendance.
                            </p>
                        </div>

                        <div className="card feature-card">
                            <div className="feature-icon">📊</div>
                            <h3>Easy Reports</h3>
                            <p>
                                Access attendance records anytime. Export data
                                for analysis and reporting.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            {/* Stats Section */}
            <section style={{ padding: '60px 0', background: 'var(--yellow)', borderTop: 'var(--border)', borderBottom: 'var(--border)' }}>
                <div className="container">
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '32px', textAlign: 'center' }}>
                        <div>
                            <div style={{ fontSize: '3rem', fontWeight: 700 }}>99.9%</div>
                            <div style={{ fontWeight: 600 }}>Accuracy Rate</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '3rem', fontWeight: 700 }}>&lt;1s</div>
                            <div style={{ fontWeight: 600 }}>Recognition Time</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '3rem', fontWeight: 700 }}>24/7</div>
                            <div style={{ fontWeight: 600 }}>System Uptime</div>
                        </div>
                    </div>
                </div>
            </section>

            {/* CTA Section */}
            <section style={{ padding: '80px 0', textAlign: 'center' }}>
                <div className="container">
                    <h2 style={{ fontSize: '2.5rem', marginBottom: '24px' }}>
                        Ready to Get Started?
                    </h2>
                    <p style={{ fontSize: '1.2rem', color: '#666', marginBottom: '32px', maxWidth: '500px', margin: '0 auto 32px' }}>
                        Start marking attendance in seconds. No complicated setup required.
                    </p>
                    <Link to="/camera" className="btn btn-primary" style={{ fontSize: '1.2rem', padding: '18px 40px' }}>
                        🚀 Launch Camera
                    </Link>
                </div>
            </section>
        </div>
    )
}

export default Landing
