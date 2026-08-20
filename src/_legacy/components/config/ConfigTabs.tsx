import { Link, useLocation } from 'react-router-dom';
import { Coffee, Percent, Globe } from 'lucide-react';

// Weeks are managed per-camp (WeeksConfigPage redirects to /admin/camps),
// so the Configuration hub has three tabs.
const TABS = [
    { path: '/admin/config/services', label: 'Servicios', icon: <Coffee className="w-4 h-4" /> },
    { path: '/admin/config/discounts', label: 'Descuentos', icon: <Percent className="w-4 h-4" /> },
    { path: '/admin/config/portal', label: 'Portal inscripción', icon: <Globe className="w-4 h-4" /> },
];

/** Shared tab bar for the Configuration section pages. */
export function ConfigTabs() {
    const { pathname } = useLocation();
    return (
        <div className="flex gap-1 border-b border-gray-200 mb-6 overflow-x-auto">
            {TABS.map(tab => {
                const active = pathname.startsWith(tab.path);
                return (
                    <Link
                        key={tab.path}
                        to={tab.path}
                        className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors ${
                            active
                                ? 'border-blue-600 text-blue-700'
                                : 'border-transparent text-gray-500 hover:text-gray-800 hover:border-gray-300'
                        }`}
                    >
                        {tab.icon}
                        {tab.label}
                    </Link>
                );
            })}
        </div>
    );
}
