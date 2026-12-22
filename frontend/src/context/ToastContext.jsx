import { createContext, useCallback, useContext, useState } from 'react'
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react'

const ToastContext = createContext(null)

export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([])

    const removeToast = useCallback((id) => {
        setToasts((prev) => prev.filter((t) => t.id !== id))
    }, [])

    const showToast = useCallback((message, type = 'info') => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        setToasts((prev) => [...prev.slice(-3), { id, message, type }])
        setTimeout(() => {
            setToasts((prev) => prev.filter((t) => t.id !== id))
        }, 3800)
    }, [])

    return (
        <ToastContext.Provider value={{ showToast }}>
            {children}
            <div className="toast-stack" role="status" aria-live="polite">
                {toasts.map((toast) => {
                    const Icon =
                        toast.type === 'success'
                            ? CheckCircle2
                            : toast.type === 'error'
                            ? AlertCircle
                            : Info
                    const iconColor =
                        toast.type === 'success'
                            ? 'var(--status-present-solid)'
                            : toast.type === 'error'
                            ? 'var(--status-absent-solid)'
                            : 'var(--accent)'

                    return (
                        <div key={toast.id} className={`toast toast-${toast.type}`}>
                            <Icon size={18} style={{ color: iconColor, flexShrink: 0, marginTop: 1 }} />
                            <span style={{ flex: 1 }}>{toast.message}</span>
                            <button
                                type="button"
                                onClick={() => removeToast(toast.id)}
                                style={{
                                    background: 'none',
                                    border: 'none',
                                    color: 'var(--text-muted)',
                                    cursor: 'pointer',
                                    padding: 0,
                                }}
                                aria-label="Dismiss notification"
                            >
                                <X size={15} />
                            </button>
                        </div>
                    )
                })}
            </div>
        </ToastContext.Provider>
    )
}

export function useToast() {
    const ctx = useContext(ToastContext)
    if (!ctx) {
        throw new Error('useToast must be used within ToastProvider')
    }
    return ctx
}
