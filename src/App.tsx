import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { MainLayout } from './components/layout/MainLayout';
import { AuthGuard, RoleGuard } from './components/guards/RoleGuard';
import { LoginPage } from './pages/auth/LoginPage';
import { AcceptInvitePage } from './pages/auth/AcceptInvitePage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { ActivitiesListPage } from './pages/activities/ActivitiesListPage';
import { ActivityEditorPage } from './pages/activities/ActivityEditorPage';
import { CentersListPage } from './pages/centers/CentersListPage';
import { CenterDetailPage } from './pages/centers/CenterDetailPage';
import { CenterEditorPage } from './pages/centers/CenterEditorPage';
import { ChildrenListPage } from './pages/children/ChildrenListPage';
import { ChildDetailPage } from './pages/children/ChildDetailPage';
import { ChildEditorPage } from './pages/children/ChildEditorPage';
import { LandingPage } from './pages/public/LandingPage';
import { PublicEnrollmentPage } from './pages/public/PublicEnrollmentPage';
import { EnrollmentRequestsPage } from './pages/admin/EnrollmentRequestsPage';
import { AttendancePage } from './pages/attendance/AttendancePage';
import { BillingPage } from './pages/billing/BillingPage';
import { MyChildrenPage } from './pages/portal/MyChildrenPage';
import { StaffListPage } from './pages/staff/StaffListPage';
import { StaffEditorPage } from './pages/staff/StaffEditorPage';
import { SchedulesPage } from './pages/schedules/SchedulesPage';
import type { UserRole } from './types';
import './index.css';

const ADMIN: UserRole[] = ['super_admin', 'admin', 'coordinator'];
const STAFF: UserRole[] = ['super_admin', 'admin', 'coordinator', 'monitor'];
const PARENT: UserRole[] = ['parent'];

/**
 * Entrada de /app. Una familia no tiene nada que hacer en el panel de gestión,
 * así que va directa a su portal.
 */
function HomeRoute() {
    const { user } = useAuth();
    if (user?.role === 'parent') return <Navigate to="/app/my-children" replace />;
    return <DashboardPage />;
}

function App() {
    return (
        <AuthProvider>
            <BrowserRouter>
                <Routes>
                    {/* Portal público — sin sesión */}
                    <Route path="/" element={<LandingPage />} />
                    <Route path="/inscripcio" element={<PublicEnrollmentPage />} />
                    <Route path="/inscripcion" element={<PublicEnrollmentPage />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/accept-invite" element={<AcceptInvitePage />} />

                    {/* Gestión — cuelga de /app para dejar la raíz al portal */}
                    <Route
                        path="/app"
                        element={
                            <AuthGuard>
                                <MainLayout />
                            </AuthGuard>
                        }
                    >
                        <Route index element={<HomeRoute />} />

                        {/* Catálogo de actividades */}
                        <Route
                            path="activities"
                            element={
                                <RoleGuard allowedRoles={ADMIN}>
                                    <ActivitiesListPage />
                                </RoleGuard>
                            }
                        />
                        <Route
                            path="activities/new"
                            element={
                                <RoleGuard allowedRoles={ADMIN}>
                                    <ActivityEditorPage />
                                </RoleGuard>
                            }
                        />
                        <Route
                            path="activities/:id"
                            element={
                                <RoleGuard allowedRoles={ADMIN}>
                                    <ActivityEditorPage />
                                </RoleGuard>
                            }
                        />

                        {/* Centros */}
                        <Route
                            path="centers"
                            element={
                                <RoleGuard allowedRoles={ADMIN}>
                                    <CentersListPage />
                                </RoleGuard>
                            }
                        />
                        <Route
                            path="centers/new"
                            element={
                                <RoleGuard allowedRoles={ADMIN}>
                                    <CenterEditorPage />
                                </RoleGuard>
                            }
                        />
                        <Route
                            path="centers/:id"
                            element={
                                <RoleGuard allowedRoles={ADMIN}>
                                    <CenterDetailPage />
                                </RoleGuard>
                            }
                        />
                        <Route
                            path="centers/:id/edit"
                            element={
                                <RoleGuard allowedRoles={ADMIN}>
                                    <CenterEditorPage />
                                </RoleGuard>
                            }
                        />

                        {/* Niños */}
                        <Route
                            path="children"
                            element={
                                <RoleGuard allowedRoles={STAFF}>
                                    <ChildrenListPage />
                                </RoleGuard>
                            }
                        />
                        <Route
                            path="children/new"
                            element={
                                <RoleGuard allowedRoles={ADMIN}>
                                    <ChildEditorPage />
                                </RoleGuard>
                            }
                        />
                        <Route
                            path="children/:id"
                            element={
                                <RoleGuard allowedRoles={STAFF}>
                                    <ChildDetailPage />
                                </RoleGuard>
                            }
                        />
                        <Route
                            path="children/:id/edit"
                            element={
                                <RoleGuard allowedRoles={ADMIN}>
                                    <ChildEditorPage />
                                </RoleGuard>
                            }
                        />

                        {/* Solicitudes del portal público */}
                        <Route
                            path="requests"
                            element={
                                <RoleGuard allowedRoles={ADMIN}>
                                    <EnrollmentRequestsPage />
                                </RoleGuard>
                            }
                        />

                        {/* Asistencia — también monitores */}
                        <Route
                            path="attendance"
                            element={
                                <RoleGuard allowedRoles={STAFF}>
                                    <AttendancePage />
                                </RoleGuard>
                            }
                        />

                        {/* Facturación */}
                        <Route
                            path="billing"
                            element={
                                <RoleGuard allowedRoles={ADMIN}>
                                    <BillingPage />
                                </RoleGuard>
                            }
                        />

                        {/* Horarios y cuotas de todos los grupos */}
                        <Route
                            path="schedules"
                            element={
                                <RoleGuard allowedRoles={ADMIN}>
                                    <SchedulesPage />
                                </RoleGuard>
                            }
                        />

                        {/* Equipo */}
                        <Route
                            path="staff"
                            element={
                                <RoleGuard allowedRoles={ADMIN}>
                                    <StaffListPage />
                                </RoleGuard>
                            }
                        />
                        <Route
                            path="staff/new"
                            element={
                                <RoleGuard allowedRoles={ADMIN}>
                                    <StaffEditorPage />
                                </RoleGuard>
                            }
                        />
                        <Route
                            path="staff/:id"
                            element={
                                <RoleGuard allowedRoles={ADMIN}>
                                    <StaffEditorPage />
                                </RoleGuard>
                            }
                        />

                        {/* Portal de familias */}
                        <Route
                            path="my-children"
                            element={
                                <RoleGuard allowedRoles={PARENT} fallback="/app">
                                    <MyChildrenPage />
                                </RoleGuard>
                            }
                        />

                        <Route path="*" element={<Navigate to="/app" replace />} />
                    </Route>

                    <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
            </BrowserRouter>
        </AuthProvider>
    );
}

export default App;
