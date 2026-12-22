import { CheckCircle2, XCircle, Clock } from 'lucide-react'

function StatusBadge({ status }) {
    const normalized = status || 'Present'
    if (normalized === 'Absent') {
        return (
            <span className="badge badge-absent">
                <XCircle size={13} />
                Absent
            </span>
        )
    }
    if (normalized === 'Pending') {
        return (
            <span className="badge badge-pending">
                <Clock size={13} />
                Pending
            </span>
        )
    }
    return (
        <span className="badge badge-present">
            <CheckCircle2 size={13} />
            Present
        </span>
    )
}

export default StatusBadge
