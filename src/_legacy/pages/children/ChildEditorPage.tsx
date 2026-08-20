import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import {
    Save,
    ArrowLeft,
    User,
    Heart,
    Stethoscope,
    AlertCircle,
    Loader2,
    Users,
    Plus,
} from 'lucide-react';
import type { Family } from '../../types';

export function ChildEditorPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const { addChild, addFamily, addChildFamily, setChildMedicalInfo } = useDataStore();

    const [formData, setFormData] = useState({
        first_name: '',
        last_name: '',
        birth_date: '',
        gender: '',
        school: '',
        grade: '',
        tshirt_size: '',
        notes: '',
    });

    const [familyData, setFamilyData] = useState({
        primary_contact_name: '',
        email: '',
        email_secondary: '',
        phone1: '',
        phone2: '',
        address: '',
        city: '',
    });

    const [medicalData, setMedicalData] = useState({
        allergies_details: '',
        medications_details: '',
        medical_conditions: '',
        vaccinations_complete: false,
    });

    const [existingFamily, setExistingFamily] = useState<Family | null>(null);
    const [familyChoice, setFamilyChoice] = useState<'existing' | 'new' | null>(null);
    const [lookingUp, setLookingUp] = useState(false);
    const lookupTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    // Lookup existing family by email with debounce
    useEffect(() => {
        if (lookupTimeout.current) clearTimeout(lookupTimeout.current);

        const email = familyData.email.trim();
        if (!email || !user?.organization_id) {
            setExistingFamily(null);
            setFamilyChoice(null);
            return;
        }

        setLookingUp(true);
        lookupTimeout.current = setTimeout(async () => {
            const { data } = await supabase
                .from('families')
                .select('*')
                .eq('organization_id', user.organization_id)
                .ilike('email', email)
                .limit(1)
                .maybeSingle();

            setLookingUp(false);
            if (data) {
                setExistingFamily(data as Family);
                setFamilyChoice(null);
            } else {
                setExistingFamily(null);
                setFamilyChoice(null);
            }
        }, 500);

        return () => {
            if (lookupTimeout.current) clearTimeout(lookupTimeout.current);
        };
    }, [familyData.email, user?.organization_id]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!user?.organization_id) {
            setError('Tu usuario no tiene una organización asignada.');
            return;
        }

        if (!formData.first_name.trim() || !formData.last_name.trim()) {
            setError('Nombre y apellido son obligatorios.');
            return;
        }

        // If an existing family was found but no choice was made, require a decision
        if (existingFamily && familyChoice === null) {
            setError('Existe una familia con ese email. Elige si vincular a ella o crear una nueva.');
            return;
        }

        setIsSaving(true);

        try {
            const orgId = user.organization_id;

            // 1. Insert child
            const { data: childData, error: childError } = await supabase
                .from('children')
                .insert({
                    organization_id: orgId,
                    first_name: formData.first_name.trim(),
                    last_name: formData.last_name.trim(),
                    birth_date: formData.birth_date || null,
                    gender: formData.gender || null,
                    school: formData.school.trim() || null,
                    grade: formData.grade.trim() || null,
                    tshirt_size: formData.tshirt_size.trim() || null,
                    notes: formData.notes.trim() || null,
                    is_active: true,
                })
                .select()
                .single();

            if (childError) throw new Error(childError.message);

            // 2. Resolve family to link
            let familyIdToLink: string | null = null;

            if (familyChoice === 'existing' && existingFamily) {
                // Link to the already-existing family — no insert needed
                familyIdToLink = existingFamily.id;
            } else if (familyData.primary_contact_name.trim()) {
                // Create new family
                const { data: famData, error: famError } = await supabase
                    .from('families')
                    .insert({
                        organization_id: orgId,
                        primary_contact_name: familyData.primary_contact_name.trim(),
                        email: familyData.email.trim() || null,
                        email_secondary: familyData.email_secondary.trim() || null,
                        phone1: familyData.phone1.trim() || null,
                        phone2: familyData.phone2.trim() || null,
                        address: familyData.address.trim() || null,
                        city: familyData.city.trim() || null,
                        portal_access_enabled: false,
                    })
                    .select()
                    .single();

                if (famError) throw new Error(famError.message);
                familyIdToLink = famData.id;

                addFamily({
                    id: famData.id,
                    organization_id: orgId,
                    primary_contact_name: famData.primary_contact_name,
                    email: famData.email,
                    email_secondary: famData.email_secondary,
                    phone1: famData.phone1,
                    phone2: famData.phone2,
                    address: famData.address,
                    city: famData.city,
                    portal_access_enabled: false,
                });
            }

            // 3. Link child to family via children_families
            if (familyIdToLink) {
                const { error: linkError } = await supabase
                    .from('children_families')
                    .insert({
                        child_id: childData.id,
                        family_id: familyIdToLink,
                        is_primary: true,
                        can_pickup: true,
                    });

                if (linkError) throw new Error(linkError.message);

                addChildFamily({
                    child_id: childData.id,
                    family_id: familyIdToLink,
                    is_primary: true,
                    custody_rights: true,
                    can_pickup: true,
                    can_authorize_medical: false,
                });
            }

            // 4. Insert medical info if any data provided
            const hasAllergies = medicalData.allergies_details.trim();
            const hasMeds = medicalData.medications_details.trim();
            const hasConds = medicalData.medical_conditions.trim();

            if (hasAllergies || hasMeds || hasConds || medicalData.vaccinations_complete) {
                const allergies = hasAllergies
                    ? hasAllergies.split(',').map(a => a.trim()).filter(Boolean)
                    : [];
                const medications = hasMeds
                    ? hasMeds.split(',').map(m => m.trim()).filter(Boolean)
                    : [];
                const conditions = hasConds
                    ? hasConds.split(',').map(c => c.trim()).filter(Boolean)
                    : [];

                const { data: medData, error: medError } = await supabase
                    .from('child_medical_info')
                    .insert({
                        child_id: childData.id,
                        allergies: allergies,
                        allergies_details: hasAllergies || null,
                        medications: medications,
                        medications_details: hasMeds || null,
                        medical_conditions: conditions,
                        vaccinations_complete: medicalData.vaccinations_complete,
                        epipen_required: false,
                        inhaler_required: false,
                    })
                    .select()
                    .single();

                if (!medError && medData) {
                    setChildMedicalInfo(childData.id, medData);
                }
            }

            // 5. Update store cache
            addChild({
                id: childData.id,
                organization_id: orgId,
                first_name: childData.first_name,
                last_name: childData.last_name,
                birth_date: childData.birth_date,
                gender: childData.gender,
                school: childData.school,
                grade: childData.grade,
                tshirt_size: childData.tshirt_size,
                notes: childData.notes,
                is_active: childData.is_active,
                created_at: childData.created_at,
            });

            navigate('/children');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error guardando el niño');
        } finally {
            setIsSaving(false);
        }
    };

    const showFamilyForm = !existingFamily || familyChoice === 'new';

    return (
        <div className="max-w-4xl mx-auto space-y-6 animate-fadeIn">
            <div className="flex items-center gap-4">
                <button
                    onClick={() => navigate('/children')}
                    className="p-2 hover:bg-gray-100 rounded-full text-gray-500 transition-colors"
                >
                    <ArrowLeft className="w-6 h-6" />
                </button>
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Nuevo Niño</h1>
                    <p className="text-gray-500">Registra un nuevo niño manualmente</p>
                </div>
            </div>

            {error && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3 text-red-700">
                    <AlertCircle className="w-5 h-5 flex-shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
                {/* Personal Data */}
                <div className="card space-y-4">
                    <h2 className="text-lg font-semibold flex items-center gap-2">
                        <User className="w-5 h-5 text-blue-600" />
                        Datos Personales
                    </h2>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className="label">Nombre *</label>
                            <input
                                type="text"
                                value={formData.first_name}
                                onChange={(e) => setFormData(prev => ({ ...prev, first_name: e.target.value }))}
                                required
                                className="input"
                                placeholder="Nombre del niño"
                            />
                        </div>
                        <div>
                            <label className="label">Apellido *</label>
                            <input
                                type="text"
                                value={formData.last_name}
                                onChange={(e) => setFormData(prev => ({ ...prev, last_name: e.target.value }))}
                                required
                                className="input"
                                placeholder="Apellido del niño"
                            />
                        </div>
                        <div>
                            <label className="label">Fecha de Nacimiento</label>
                            <input
                                type="date"
                                value={formData.birth_date}
                                onChange={(e) => setFormData(prev => ({ ...prev, birth_date: e.target.value }))}
                                className="input"
                            />
                        </div>
                        <div>
                            <label className="label">Género</label>
                            <select
                                value={formData.gender}
                                onChange={(e) => setFormData(prev => ({ ...prev, gender: e.target.value }))}
                                className="input"
                            >
                                <option value="">Sin especificar</option>
                                <option value="male">Masculino</option>
                                <option value="female">Femenino</option>
                                <option value="other">Otro</option>
                            </select>
                        </div>
                        <div>
                            <label className="label">Escuela</label>
                            <input
                                type="text"
                                value={formData.school}
                                onChange={(e) => setFormData(prev => ({ ...prev, school: e.target.value }))}
                                className="input"
                                placeholder="Ej: Escola Sant Jordi"
                            />
                        </div>
                        <div>
                            <label className="label">Curso</label>
                            <input
                                type="text"
                                value={formData.grade}
                                onChange={(e) => setFormData(prev => ({ ...prev, grade: e.target.value }))}
                                className="input"
                                placeholder="Ej: P4, 1r Primària"
                            />
                        </div>
                        <div>
                            <label className="label">Talla Camiseta</label>
                            <input
                                type="text"
                                value={formData.tshirt_size}
                                onChange={(e) => setFormData(prev => ({ ...prev, tshirt_size: e.target.value }))}
                                className="input"
                                placeholder="Ej: 6, 8, 10, S, M"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="label">Notas</label>
                        <textarea
                            value={formData.notes}
                            onChange={(e) => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                            className="input h-20 resize-none"
                            placeholder="Notas adicionales..."
                        />
                    </div>
                </div>

                {/* Family / Contact */}
                <div className="card space-y-4">
                    <h2 className="text-lg font-semibold flex items-center gap-2">
                        <Heart className="w-5 h-5 text-red-500" />
                        Familia / Contacto
                    </h2>

                    {/* Email field always visible — triggers the lookup */}
                    <div>
                        <label className="label">Email Principal</label>
                        <div className="relative">
                            <input
                                type="email"
                                value={familyData.email}
                                onChange={(e) => setFamilyData(prev => ({ ...prev, email: e.target.value }))}
                                className="input pr-8"
                                placeholder="correo@ejemplo.com"
                            />
                            {lookingUp && (
                                <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 animate-spin" />
                            )}
                        </div>
                    </div>

                    {/* Banner: existing family found */}
                    {existingFamily && familyChoice === null && (
                        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-3">
                            <div className="flex items-start gap-3">
                                <Users className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                                <div>
                                    <p className="font-semibold text-amber-800 text-sm">Ya existe una familia con este email</p>
                                    <p className="text-sm text-amber-700 mt-0.5">
                                        <span className="font-medium">{existingFamily.primary_contact_name}</span>
                                        {existingFamily.phone1 && <> · {existingFamily.phone1}</>}
                                        {existingFamily.city && <> · {existingFamily.city}</>}
                                    </p>
                                </div>
                            </div>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => setFamilyChoice('existing')}
                                    className="flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-amber-600 text-white text-sm font-medium rounded-lg hover:bg-amber-700 transition-colors"
                                >
                                    <Users className="w-4 h-4" />
                                    Vincular a esta familia
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setFamilyChoice('new')}
                                    className="flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-white border border-amber-300 text-amber-700 text-sm font-medium rounded-lg hover:bg-amber-50 transition-colors"
                                >
                                    <Plus className="w-4 h-4" />
                                    Crear familia nueva
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Linked to existing family: show read-only summary */}
                    {familyChoice === 'existing' && existingFamily && (
                        <div className="p-4 bg-green-50 border border-green-200 rounded-xl flex items-start gap-3">
                            <Users className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                            <div className="flex-1 min-w-0">
                                <p className="font-semibold text-green-800 text-sm">El niño se vinculará a:</p>
                                <p className="text-sm text-gray-800 mt-0.5 font-medium">{existingFamily.primary_contact_name}</p>
                                {existingFamily.phone1 && <p className="text-xs text-gray-500">{existingFamily.phone1}</p>}
                                {existingFamily.city && <p className="text-xs text-gray-500">{existingFamily.city}</p>}
                            </div>
                            <button
                                type="button"
                                onClick={() => setFamilyChoice(null)}
                                className="text-xs text-gray-400 hover:text-gray-600 flex-shrink-0"
                            >
                                Cambiar
                            </button>
                        </div>
                    )}

                    {/* Full form: new family or no existing found */}
                    {showFamilyForm && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="md:col-span-2">
                                <label className="label">Nombre del Padre/Madre/Tutor</label>
                                <input
                                    type="text"
                                    value={familyData.primary_contact_name}
                                    onChange={(e) => setFamilyData(prev => ({ ...prev, primary_contact_name: e.target.value }))}
                                    className="input"
                                    placeholder="Nombre completo del contacto principal"
                                />
                            </div>
                            <div>
                                <label className="label">Email Secundario</label>
                                <input
                                    type="email"
                                    value={familyData.email_secondary}
                                    onChange={(e) => setFamilyData(prev => ({ ...prev, email_secondary: e.target.value }))}
                                    className="input"
                                    placeholder="correo2@ejemplo.com"
                                />
                            </div>
                            <div>
                                <label className="label">Teléfono 1</label>
                                <input
                                    type="tel"
                                    value={familyData.phone1}
                                    onChange={(e) => setFamilyData(prev => ({ ...prev, phone1: e.target.value }))}
                                    className="input"
                                    placeholder="+34 600 000 000"
                                />
                            </div>
                            <div>
                                <label className="label">Teléfono 2</label>
                                <input
                                    type="tel"
                                    value={familyData.phone2}
                                    onChange={(e) => setFamilyData(prev => ({ ...prev, phone2: e.target.value }))}
                                    className="input"
                                    placeholder="+34 600 000 000"
                                />
                            </div>
                            <div>
                                <label className="label">Dirección</label>
                                <input
                                    type="text"
                                    value={familyData.address}
                                    onChange={(e) => setFamilyData(prev => ({ ...prev, address: e.target.value }))}
                                    className="input"
                                    placeholder="Calle, número, piso..."
                                />
                            </div>
                            <div>
                                <label className="label">Población</label>
                                <input
                                    type="text"
                                    value={familyData.city}
                                    onChange={(e) => setFamilyData(prev => ({ ...prev, city: e.target.value }))}
                                    className="input"
                                    placeholder="Ciudad o pueblo"
                                />
                            </div>
                        </div>
                    )}
                </div>

                {/* Medical Info */}
                <div className="card space-y-4">
                    <h2 className="text-lg font-semibold flex items-center gap-2">
                        <Stethoscope className="w-5 h-5 text-green-600" />
                        Información Médica
                    </h2>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="md:col-span-2">
                            <label className="label">Alergias</label>
                            <input
                                type="text"
                                value={medicalData.allergies_details}
                                onChange={(e) => setMedicalData(prev => ({ ...prev, allergies_details: e.target.value }))}
                                className="input"
                                placeholder="Separar con comas: frutos secos, lactosa..."
                            />
                        </div>
                        <div className="md:col-span-2">
                            <label className="label">Medicación</label>
                            <input
                                type="text"
                                value={medicalData.medications_details}
                                onChange={(e) => setMedicalData(prev => ({ ...prev, medications_details: e.target.value }))}
                                className="input"
                                placeholder="Separar con comas: ventolín, insulina..."
                            />
                        </div>
                        <div className="md:col-span-2">
                            <label className="label">Enfermedades / Condiciones</label>
                            <input
                                type="text"
                                value={medicalData.medical_conditions}
                                onChange={(e) => setMedicalData(prev => ({ ...prev, medical_conditions: e.target.value }))}
                                className="input"
                                placeholder="Separar con comas: asma, diabetes..."
                            />
                        </div>
                        <div>
                            <label className="flex items-center gap-3 cursor-pointer p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
                                <input
                                    type="checkbox"
                                    checked={medicalData.vaccinations_complete}
                                    onChange={(e) => setMedicalData(prev => ({ ...prev, vaccinations_complete: e.target.checked }))}
                                    className="w-4 h-4 text-blue-600 rounded"
                                />
                                <span className="font-medium text-gray-900">Vacunación completa</span>
                            </label>
                        </div>
                    </div>
                </div>

                {/* Actions */}
                <div className="flex justify-end gap-4 pt-4">
                    <button
                        type="button"
                        onClick={() => navigate('/children')}
                        className="btn-secondary"
                        disabled={isSaving}
                    >
                        Cancelar
                    </button>
                    <button
                        type="submit"
                        className="btn-primary inline-flex items-center gap-2"
                        disabled={isSaving}
                    >
                        {isSaving ? (
                            <Loader2 className="w-5 h-5 animate-spin" />
                        ) : (
                            <Save className="w-5 h-5" />
                        )}
                        {isSaving ? 'Guardando...' : 'Crear Niño'}
                    </button>
                </div>
            </form>
        </div>
    );
}
