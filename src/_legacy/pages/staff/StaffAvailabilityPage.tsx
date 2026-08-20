import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import {
    ArrowLeft,
    Calendar,
    CheckCircle,
    XCircle,
    ChevronLeft,
    ChevronRight
} from 'lucide-react';

export function StaffAvailabilityPage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { staff, staffAvailability, addStaffAvailability, deleteStaffAvailability } = useDataStore();

    const [currentDate, setCurrentDate] = useState(new Date());

    // Filter staff if ID is provided, otherwise show list selector logic (simplified for now to show selected or all)
    // If no ID, ideally we show a list of staff to select. 
    // To keep it simple based on the previous page flow, we assume we might arrive here with an ID or want to see general availability.
    // If no ID is provided, let's redirect to staff list or show a selector. 
    // For this implementation, let's assume we want to manage a specific staff member if ID is present.

    if (!id) {
        return (
            <div className="p-6 text-center">
                <p>Por favor selecciona un miembro del personal desde el listado.</p>
                <button onClick={() => navigate('/admin/staff')} className="btn-primary mt-4">
                    Ir al listado
                </button>
            </div>
        );
    }

    const member = staff.find(s => s.id === id);
    if (!member) return <div>Personal no encontrado</div>;

    const memberAvailability = staffAvailability.filter(sa => sa.staff_id === id);

    // Generate days for 2 weeks centered on current date or just next 2 weeks
    const daysToShow = 14;
    const dates = Array.from({ length: daysToShow }, (_, i) => {
        const d = new Date(currentDate);
        d.setDate(d.getDate() + i);
        return d;
    });

    const getAvailabilityForDate = (dateStr: string) => {
        return memberAvailability.find(sa => sa.date === dateStr);
    };

    const toggleAvailability = async (date: Date) => {
        const dateStr = date.toISOString().split('T')[0];
        const existing = getAvailabilityForDate(dateStr);

        if (existing) {
            const { error } = await supabase.from('staff_availability').delete().eq('id', existing.id);
            if (!error) deleteStaffAvailability(existing.id);
        } else {
            const { data, error } = await supabase
                .from('staff_availability')
                .insert({ staff_id: id, date: dateStr, is_available: false, reason: 'No disponible' })
                .select()
                .single();
            if (!error && data) addStaffAvailability(data);
        }
    };

    return (
        <div className="space-y-6 animate-fadeIn">
            <div className="flex items-center gap-4">
                <button
                    onClick={() => navigate('/admin/staff')}
                    className="p-2 hover:bg-gray-100 rounded-lg text-gray-500 transition-colors"
                >
                    <ArrowLeft className="w-6 h-6" />
                </button>
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">
                        Disponibilidad: {member.full_name}
                    </h1>
                    <p className="text-gray-500">Gestiona ausencias y días libres</p>
                </div>
            </div>

            <div className="card p-6">
                <div className="flex items-center justify-between mb-6">
                    <h2 className="text-lg font-semibold flex items-center gap-2">
                        <Calendar className="w-5 h-5 text-gray-500" />
                        Próximos días
                    </h2>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => {
                                const newDate = new Date(currentDate);
                                newDate.setDate(newDate.getDate() - 7);
                                setCurrentDate(newDate);
                            }}
                            className="p-1 hover:bg-gray-100 rounded-full"
                        >
                            <ChevronLeft className="w-5 h-5 text-gray-600" />
                        </button>
                        <span className="text-sm font-medium text-gray-900">
                            {currentDate.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })}
                        </span>
                        <button
                            onClick={() => {
                                const newDate = new Date(currentDate);
                                newDate.setDate(newDate.getDate() + 7);
                                setCurrentDate(newDate);
                            }}
                            className="p-1 hover:bg-gray-100 rounded-full"
                        >
                            <ChevronRight className="w-5 h-5 text-gray-600" />
                        </button>
                    </div>
                </div>

                <div className="text-sm text-gray-500 mb-4">
                    Haga clic en un día para marcarlo como <span className="font-bold text-red-600">No Disponible</span>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
                    {dates.map(date => {
                        const dateStr = date.toISOString().split('T')[0];
                        const record = getAvailabilityForDate(dateStr);
                        const isAvailable = !record || record.is_available; // Default to true if no record exists (or record says true)
                        // Actually, if record exists and is_available is false, then false. 
                        // If record exists and is_available is true (maybe explicit override), then true.

                        const isToday = dateStr === new Date().toISOString().split('T')[0];

                        return (
                            <button
                                key={dateStr}
                                onClick={() => toggleAvailability(date)}
                                className={`p-4 rounded-lg border-2 transition-all ${isAvailable
                                    ? 'border-green-100 bg-green-50 hover:border-green-300'
                                    : 'border-red-100 bg-red-50 hover:border-red-300'
                                    } ${isToday ? 'ring-2 ring-blue-500 ring-offset-2' : ''}`}
                            >
                                <div className="text-center">
                                    <div className="text-xs text-gray-500 uppercase mb-1">
                                        {date.toLocaleDateString('es-ES', { weekday: 'short' })}
                                    </div>
                                    <div className="text-xl font-bold text-gray-900 mb-2">
                                        {date.getDate()}
                                    </div>
                                    <div className={`text-sm font-medium flex items-center justify-center gap-1 ${isAvailable ? 'text-green-700' : 'text-red-700'
                                        }`}>
                                        {isAvailable ? (
                                            <>
                                                <CheckCircle className="w-4 h-4" />
                                                Disponible
                                            </>
                                        ) : (
                                            <>
                                                <XCircle className="w-4 h-4" />
                                                Ausente
                                            </>
                                        )}
                                    </div>
                                    {!isAvailable && record?.reason && (
                                        <div className="mt-2 text-xs text-red-600 truncate">
                                            {record.reason}
                                        </div>
                                    )}
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* List of unavailabilities (history/future) */}
            <div className="card p-6">
                <h3 className="text-lg font-semibold mb-4">Registro de Ausencias</h3>
                {memberAvailability.length === 0 ? (
                    <p className="text-gray-500 italic">No hay ausencias registradas.</p>
                ) : (
                    <div className="space-y-2">
                        {memberAvailability
                            .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
                            .map(record => (
                                <div key={record.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                                    <div className="flex items-center gap-3">
                                        <div className={`p-2 rounded-full ${record.is_available ? 'bg-green-100' : 'bg-red-100'}`}>
                                            {record.is_available ? <CheckCircle className="w-4 h-4 text-green-600" /> : <XCircle className="w-4 h-4 text-red-600" />}
                                        </div>
                                        <div>
                                            <p className="font-medium text-gray-900">
                                                {new Date(record.date).toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                                            </p>
                                            <p className="text-sm text-gray-600">
                                                {record.reason || 'Sin motivo especificado'}
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        onClick={async () => {
                                            const { error } = await supabase.from('staff_availability').delete().eq('id', record.id);
                                            if (!error) deleteStaffAvailability(record.id);
                                        }}
                                        className="text-red-500 hover:text-red-700 text-sm font-medium"
                                    >
                                        Eliminar
                                    </button>
                                </div>
                            ))}
                    </div>
                )}
            </div>
        </div>
    );
}
