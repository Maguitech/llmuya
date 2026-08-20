import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
    LayoutDashboard,
    Sparkles,
    Building2,
    CalendarRange,
    Users,
    Inbox,
    ClipboardCheck,
    CalendarClock,
    Euro,
    UserCog,
    Menu,
    X,
    LogOut,
    ChevronDown,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import type {
    Activity,
    ActivityGroup,
    Center,
    Course,
    BillingPeriod,
    Staff,
    Child,
    Family,
    ChildFamily,
    Enrollment,
    StaffAssignment,
    UserRole,
} from '../../types';

interface NavItem {
    to: string;
    label: string;
    icon: typeof LayoutDashboard;
    roles: UserRole[];
}

const NAV: NavItem[] = [
    {
        to: '/app',
        label: 'Panel',
        icon: LayoutDashboard,
        roles: ['super_admin', 'admin', 'coordinator', 'monitor'],
    },
    {
        to: '/app/activities',
        label: 'Actividades',
        icon: Sparkles,
        roles: ['super_admin', 'admin', 'coordinator'],
    },
    {
        to: '/app/centers',
        label: 'Centros',
        icon: Building2,
        roles: ['super_admin', 'admin', 'coordinator'],
    },
    {
        to: '/app/children',
        label: 'Niños',
        icon: Users,
        roles: ['super_admin', 'admin', 'coordinator', 'monitor'],
    },
    {
        to: '/app/requests',
        label: 'Solicitudes',
        icon: Inbox,
        roles: ['super_admin', 'admin', 'coordinator'],
    },
    {
        to: '/app/schedules',
        label: 'Horarios',
        icon: CalendarClock,
        roles: ['super_admin', 'admin', 'coordinator'],
    },
    {
        to: '/app/attendance',
        label: 'Asistencia',
        icon: ClipboardCheck,
        roles: ['super_admin', 'admin', 'coordinator', 'monitor'],
    },
    {
        to: '/app/billing',
        label: 'Facturación',
        icon: Euro,
        roles: ['super_admin', 'admin', 'coordinator'],
    },
    {
        to: '/app/staff',
        label: 'Equipo',
        icon: UserCog,
        roles: ['super_admin', 'admin', 'coordinator'],
    },
    {
        to: '/app/my-children',
        label: 'Els meus infants',
        icon: Users,
        roles: ['parent'],
    },
];

/**
 * Carga inicial de datos y chrome de la aplicación.
 *
 * Igual que en el proyecto de referencia, todas las páginas leen del store:
 * aquí se hace una única carga con `Promise.allSettled` al iniciar sesión y
 * las pantallas no vuelven a consultar Supabase salvo para datos volátiles.
 */
export function MainLayout() {
    const { user, signOut } = useAuth();
    const navigate = useNavigate();
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [bootError, setBootError] = useState<string | null>(null);

    const setCourses = useDataStore((s) => s.setCourses);
    const setCurrentCourseId = useDataStore((s) => s.setCurrentCourseId);
    const setBillingPeriods = useDataStore((s) => s.setBillingPeriods);
    const setCenters = useDataStore((s) => s.setCenters);
    const setActivities = useDataStore((s) => s.setActivities);
    const setActivityGroups = useDataStore((s) => s.setActivityGroups);
    const setStaff = useDataStore((s) => s.setStaff);
    const setChildren = useDataStore((s) => s.setChildren);
    const setFamilies = useDataStore((s) => s.setFamilies);
    const setChildFamilies = useDataStore((s) => s.setChildFamilies);
    const setEnrollments = useDataStore((s) => s.setEnrollments);
    const setStaffAssignments = useDataStore((s) => s.setStaffAssignments);

    const courses = useDataStore((s) => s.courses);
    const currentCourseId = useDataStore((s) => s.currentCourseId);

    useEffect(() => {
        if (!user?.organization_id) return;
        // Las familias no pueden leer por organización: la RLS solo les deja
        // ver lo suyo. El portal se carga sus propios datos, así que aquí no
        // se lanzan consultas que sabemos que van a volver vacías.
        if (user.role === 'parent') return;
        const org = user.organization_id;
        let cancelled = false;

        (async () => {
            const results = await Promise.allSettled([
                supabase.from('courses').select('*').eq('organization_id', org),
                supabase.from('centers').select('*').eq('organization_id', org),
                supabase.from('activities').select('*').eq('organization_id', org),
                supabase.from('activity_groups').select('*').eq('organization_id', org),
                supabase.from('staff').select('*').eq('organization_id', org),
                supabase.from('children').select('*').eq('organization_id', org),
                supabase.from('families').select('*').eq('organization_id', org),
                supabase.from('children_families').select('*'),
                supabase.from('enrollments').select('*').eq('organization_id', org),
                supabase.from('staff_assignments').select('*'),
            ]);
            if (cancelled) return;

            const rows = <T,>(i: number): T[] => {
                const r = results[i];
                if (r.status === 'fulfilled' && !r.value.error) return (r.value.data ?? []) as T[];
                return [];
            };

            const loadedCourses = rows<Course>(0);
            setCourses(loadedCourses);
            setCenters(rows<Center>(1));
            setActivities(rows<Activity>(2));
            setActivityGroups(rows<ActivityGroup>(3));
            setStaff(rows<Staff>(4));
            setChildren(rows<Child>(5));
            setFamilies(rows<Family>(6));
            setChildFamilies(rows<ChildFamily>(7));
            setEnrollments(rows<Enrollment>(8));
            setStaffAssignments(rows<StaffAssignment>(9));

            // El curso marcado como actual manda; si no hay ninguno, el más reciente.
            const current =
                loadedCourses.find((c) => c.is_current) ??
                [...loadedCourses].sort((a, b) => b.year_start - a.year_start)[0];
            if (current) {
                setCurrentCourseId(current.id);
                const { data: periods } = await supabase
                    .from('billing_periods')
                    .select('*')
                    .eq('course_id', current.id);
                if (!cancelled) setBillingPeriods((periods ?? []) as BillingPeriod[]);
            }

            const failed = results.filter((r) => r.status === 'rejected').length;
            if (failed > 0) {
                setBootError(`No se pudieron cargar ${failed} de ${results.length} conjuntos de datos.`);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [
        user?.organization_id,
        user?.role,
        setCourses,
        setCenters,
        setActivities,
        setActivityGroups,
        setStaff,
        setChildren,
        setFamilies,
        setChildFamilies,
        setEnrollments,
        setStaffAssignments,
        setCurrentCourseId,
        setBillingPeriods,
    ]);

    async function handleSignOut() {
        await signOut();
        navigate('/login');
    }

    const visibleNav = NAV.filter((item) => user && item.roles.includes(user.role));

    return (
        <div className="min-h-screen flex">
            {/* Sidebar */}
            {/* Columna flex en lugar de posicionamiento absoluto: con varios
                elementos de menú y pantalla corta, el bloque de usuario se
                solapaba con la navegación. */}
            <aside
                className={`fixed inset-y-0 left-0 z-40 w-64 text-white flex flex-col transform transition-transform lg:translate-x-0 lg:static ${
                    sidebarOpen ? 'translate-x-0' : '-translate-x-full'
                }`}
                style={{ backgroundColor: 'var(--llumya-navy)' }}
            >
                <div className="h-16 shrink-0 flex items-center justify-between px-5 border-b border-white/10">
                    <span className="text-xl font-bold tracking-tight">Llumya</span>
                    <button
                        className="lg:hidden text-white/70 hover:text-white"
                        onClick={() => setSidebarOpen(false)}
                        aria-label="Cerrar menú"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <nav className="flex-1 overflow-y-auto p-3 space-y-1">
                    {visibleNav.map(({ to, label, icon: Icon }) => (
                        <NavLink
                            key={to}
                            to={to}
                            end={to === '/app'}
                            onClick={() => setSidebarOpen(false)}
                            className={({ isActive }) =>
                                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                                    isActive
                                        ? 'bg-white/15 text-white'
                                        : 'text-white/70 hover:bg-white/10 hover:text-white'
                                }`
                            }
                        >
                            <Icon className="w-4 h-4 shrink-0" />
                            {label}
                        </NavLink>
                    ))}
                </nav>

                <div className="shrink-0 p-3 border-t border-white/10">
                    <div className="px-3 py-2 mb-1">
                        <p className="text-sm font-medium truncate">{user?.full_name}</p>
                        <p className="text-xs text-white/50 capitalize">{user?.role.replace('_', ' ')}</p>
                    </div>
                    <button
                        onClick={handleSignOut}
                        className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm font-medium text-white/70 hover:bg-white/10 hover:text-white transition-colors"
                    >
                        <LogOut className="w-4 h-4" />
                        Cerrar sesión
                    </button>
                </div>
            </aside>

            {sidebarOpen && (
                <div
                    className="fixed inset-0 bg-black/40 z-30 lg:hidden"
                    onClick={() => setSidebarOpen(false)}
                />
            )}

            {/* Contenido */}
            <div className="flex-1 min-w-0 flex flex-col">
                <header className="h-16 bg-white border-b border-gray-200 flex items-center gap-4 px-4 lg:px-6 sticky top-0 z-20">
                    <button
                        className="lg:hidden text-gray-500"
                        onClick={() => setSidebarOpen(true)}
                        aria-label="Abrir menú"
                    >
                        <Menu className="w-5 h-5" />
                    </button>

                    {courses.length > 0 && (
                        <label className="relative flex items-center gap-2 text-sm">
                            <CalendarRange className="w-4 h-4 text-gray-400" />
                            <select
                                className="appearance-none bg-transparent pr-6 font-medium text-gray-900 focus:outline-none cursor-pointer"
                                value={currentCourseId ?? ''}
                                onChange={(e) => setCurrentCourseId(e.target.value || null)}
                            >
                                {courses
                                    .slice()
                                    .sort((a, b) => b.year_start - a.year_start)
                                    .map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.name}
                                        </option>
                                    ))}
                            </select>
                            <ChevronDown className="w-4 h-4 text-gray-400 absolute right-0 pointer-events-none" />
                        </label>
                    )}
                </header>

                {bootError && (
                    <div className="bg-amber-50 border-b border-amber-200 px-4 lg:px-6 py-2 text-sm text-amber-800">
                        {bootError}
                    </div>
                )}

                <main className="flex-1 p-3 sm:p-4 lg:p-6 min-w-0">
                    <Outlet />
                </main>
            </div>
        </div>
    );
}
