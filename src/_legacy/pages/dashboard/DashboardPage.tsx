import { useAuth } from '../../contexts/AuthContext';
import { AdminDashboard } from './AdminDashboard';
import { MonitorDashboard } from './MonitorDashboard';
import { ParentDashboard } from './ParentDashboard';

export function DashboardPage() {
    const { user, isAdmin, isParent } = useAuth();

    if (!user) {
        return null;
    }

    // Coordinators get the center-scoped dashboard (their assigned camp only)
    if (user.role === 'coordinator' || user.role === 'monitor') {
        return <MonitorDashboard />;
    }

    // Show role-specific dashboard
    if (isAdmin && !isParent) {
        return <AdminDashboard />;
    }

    if (isParent) {
        return <ParentDashboard />;
    }

    // Default to admin dashboard for other staff roles
    return <AdminDashboard />;
}
