import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useDataStore } from '../../stores/dataStore';
import { supabase } from '../../lib/supabase';
import {
    ArrowLeft,
    Save,
    User,
    Heart,
    Users,
    FileCheck,
    AlertTriangle,
    Phone,
    Mail,
    MapPin,
    School,
    Building2,
    Plus,
    Calendar,
    Loader2,
    AlertCircle,
    Paperclip,
    Upload,
    Download,
    Trash2,
    X,
    FileText,
    Image,
    File,
    Send,
    CheckCircle2,
    RefreshCw,
    ShieldOff,
    KeyRound,
} from 'lucide-react';
import type { Child, ChildMedicalInfo, Enrollment, Family } from '../../types';
import { EnrollChildModal } from '../../components/enrollment/EnrollChildModal';
import { FamilyEditorModal } from '../../components/family/FamilyEditorModal';
import { EnrollmentServicesEditor } from '../../components/enrollment/EnrollmentServicesEditor';
import { ScholarshipCard } from '../../components/billing/ScholarshipCard';
import { useAttendanceScope } from '../../hooks/useAttendanceScope';

type Tab = 'personal' | 'medical' | 'family' | 'enrollments' | 'documents' | 'authorizations';

const STORAGE_BUCKET = 'documentos-ninos';

const DOCUMENT_TYPES = [
    { value: 'authorization_photos', label: 'Autorización Fotos' },
    { value: 'authorization_outings', label: 'Autorización Salidas' },
    { value: 'authorization_medical', label: 'Autorización Médica' },
    { value: 'authorization_rrss', label: 'Autorización RRSS' },
    { value: 'authorization_leave_alone', label: 'Autorización Salida Solo' },
    { value: 'medical_report', label: 'Informe Médico' },
    { value: 'medical_certificate', label: 'Certificado Médico' },
    { value: 'insurance_card', label: 'Tarjeta Sanitaria' },
    { value: 'dni_child', label: 'DNI Niño/a' },
    { value: 'dni_parent', label: 'DNI Padre/Madre' },
    { value: 'payment_proof', label: 'Justificante de Pago' },
    { value: 'enrollment_form', label: 'Ficha de Inscripción' },
    { value: 'code_of_conduct', label: 'Código de Conducta' },
    { value: 'photo_release', label: 'Cesión de Imagen' },
    { value: 'emergency_contact', label: 'Contacto de Emergencia' },
    { value: 'special_diet', label: 'Dieta Especial' },
    { value: 'medication_authorization', label: 'Autorización Medicación' },
    { value: 'other', label: 'Otro' },
];

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
    draft: { label: 'Borrador', color: 'bg-gray-100 text-gray-700' },
    pending: { label: 'Pendiente', color: 'bg-yellow-100 text-yellow-700' },
    waitlist: { label: 'Lista espera', color: 'bg-orange-100 text-orange-700' },
    approved: { label: 'Aprobado', color: 'bg-blue-100 text-blue-700' },
    confirmed: { label: 'Confirmado', color: 'bg-green-100 text-green-700' },
    cancelled: { label: 'Cancelado', color: 'bg-red-100 text-red-700' },
    completed: { label: 'Completado', color: 'bg-purple-100 text-purple-700' },
};

interface ChildDocument {
    id: string;
    document_name: string;
    document_type: string;
    file_url: string;
    file_size_kb: number;
    mime_type: string;
    status: string;
    created_at: string;
}

export function ChildDetailsPage() {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const { user } = useAuth();
    const {
        children,
        childMedicalInfo,
        enrollments,
        camps,
        updateChild,
        setChildMedicalInfo,
        updateEnrollment,
        updateFamily,
        setChildFamilies,
        childFamilies,
        setFamilies,
        getFamiliesByChildId,
    } = useDataStore();

    // Si el dato médico no está en el store (navegación directa), cargarlo desde la BD
    useEffect(() => {
        if (!id || childMedicalInfo[id]) return;
        supabase.from('child_medical_info').select('*').eq('child_id', id).single()
            .then(({ data }) => {
                if (data) setChildMedicalInfo(id, data as import('../../types').ChildMedicalInfo);
            });
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    const scope = useAttendanceScope();
    const isAdmin = scope.mode === 'admin';

    const child = children.find(c => c.id === id);
    // Primary family: the one linked as is_primary, or the first one found
    const family = child ? (getFamiliesByChildId(child.id).find(f => {
        const link = childFamilies.find(cf => cf.child_id === child.id && cf.family_id === f.id);
        return link?.is_primary;
    }) ?? getFamiliesByChildId(child.id)[0]) : undefined;

    const medicalInfo = (id && childMedicalInfo[id]) || {
        id: crypto.randomUUID(),
        child_id: id || '',
        vaccinations_complete: false,
        epipen_required: false,
        inhaler_required: false
    };

    const childEnrollments = enrollments.filter(e => e.child_id === id);

    const [activeTab, setActiveTab] = useState<Tab>('personal');
    const [isEditing, setIsEditing] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');
    const [showEnrollModal, setShowEnrollModal] = useState(false);

    // Documents state
    const [documents, setDocuments] = useState<ChildDocument[]>([]);
    const [isLoadingDocs, setIsLoadingDocs] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [uploadDocName, setUploadDocName] = useState('');
    const [uploadDocType, setUploadDocType] = useState('other');
    const [uploadFile, setUploadFile] = useState<File | null>(null);
    const [showUploadForm, setShowUploadForm] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Form states
    const [formData, setFormData] = useState<Partial<Child>>(child || {});
    const [medicalData, setMedicalData] = useState<Partial<ChildMedicalInfo>>(medicalInfo);

    // Sincronizar medicalData cuando el store recibe los datos médicos de forma asíncrona
    // (ocurre cuando se navega directamente a la URL sin haber pasado por el listado)
    const storedMedInfo = id ? childMedicalInfo[id] : undefined;
    useEffect(() => {
        if (storedMedInfo && !isEditing) {
            setMedicalData(storedMedInfo);
        }
    }, [storedMedInfo]); // eslint-disable-line react-hooks/exhaustive-deps

    // Cancel enrollment modal
    const [enrollmentToCancel, setEnrollmentToCancel] = useState<Enrollment | null>(null);
    const [isCancelling, setIsCancelling] = useState(false);

    // Family editor modal
    const [showFamilyEditor, setShowFamilyEditor] = useState(false);

    // Invite parent state
    const [isInviting, setIsInviting] = useState(false);
    const [inviteResult, setInviteResult] = useState<'idle' | 'success' | 'error'>('idle');
    const [inviteError, setInviteError] = useState('');

    // Reset password state
    const [isResetting, setIsResetting] = useState(false);
    const [resetResult, setResetResult] = useState<'idle' | 'success' | 'error'>('idle');
    const [resetError, setResetError] = useState('');

    // Load children_families + families for this child if not already in the store
    useEffect(() => {
        if (!id || childFamilies.some(cf => cf.child_id === id)) return;
        Promise.all([
            supabase.from('children_families').select('*').eq('child_id', id),
            supabase.from('families').select('*'),
        ]).then(([cfRes, famRes]) => {
            if (cfRes.data) setChildFamilies([...childFamilies, ...cfRes.data]);
            if (famRes.data) setFamilies(famRes.data as Family[]);
        });
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    // Load documents when tab is opened
    useEffect(() => {
        if (activeTab !== 'documents' || !id) return;
        setIsLoadingDocs(true);
        Promise.resolve(
            supabase.from('documents').select('*').eq('child_id', id).order('created_at', { ascending: false })
        ).then(({ data, error: fetchError }) => {
            if (!fetchError && data) setDocuments(data as ChildDocument[]);
            setIsLoadingDocs(false);
        });
    }, [activeTab, id]);

    if (!child) {
        return (
            <div className="text-center py-12">
                <h2 className="text-2xl font-bold text-gray-900">Niño no encontrado</h2>
                <button onClick={() => navigate('/children')} className="btn-primary mt-4">
                    Volver al listado
                </button>
            </div>
        );
    }

    const getCampName = (campId: string) => camps.find(c => c.id === campId)?.name || 'Centro desconocido';

    const handleInviteParent = async () => {
        if (!family?.email || !user?.organization_id) return;
        setIsInviting(true);
        setInviteResult('idle');
        setInviteError('');
        try {
            const { data: sessionData } = await supabase.auth.getSession();
            const token = sessionData.session?.access_token;
            const res = await fetch(
                `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/invite-user`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({
                        email: family.email,
                        role: 'parent',
                        full_name: family.primary_contact_name,
                        organization_id: user.organization_id,
                        family_id: family.id,
                    }),
                }
            );
            const json = await res.json();
            if (!json.success) throw new Error(json.error || 'Error al enviar invitación');
            updateFamily(family.id, { user_id: json.user_id, portal_access_enabled: true });
            setInviteResult('success');
        } catch (err) {
            setInviteError(err instanceof Error ? err.message : 'Error desconocido');
            setInviteResult('error');
        } finally {
            setIsInviting(false);
        }
    };

    const handleResetPassword = async () => {
        if (!family?.email) return;
        setIsResetting(true);
        setResetResult('idle');
        setResetError('');
        try {
            const appUrl = import.meta.env.VITE_APP_URL ?? window.location.origin;
            const { error } = await supabase.auth.resetPasswordForEmail(family.email, {
                redirectTo: `${appUrl}/accept-invite`,
            });
            if (error) throw error;
            setResetResult('success');
        } catch (err) {
            setResetError(err instanceof Error ? err.message : 'Error desconocido');
            setResetResult('error');
        } finally {
            setIsResetting(false);
        }
    };

    const handleSave = async () => {
        if (!id) return;
        setError('');
        setIsSaving(true);
        try {
            const { error: childError } = await supabase
                .from('children')
                .update({
                    first_name: formData.first_name,
                    last_name: formData.last_name,
                    birth_date: formData.birth_date || null,
                    gender: formData.gender || null,
                    school: formData.school || null,
                    grade: formData.grade || null,
                    tshirt_size: formData.tshirt_size || null,
                    notes: formData.notes || null,
                })
                .eq('id', id);

            if (childError) throw new Error(childError.message);

            const { error: medError } = await supabase
                .from('child_medical_info')
                .upsert({
                    child_id: id,
                    allergies: medicalData.allergies || [],
                    allergies_details: medicalData.allergies_details || null,
                    medications: medicalData.medications || [],
                    medications_details: medicalData.medications_details || null,
                    medical_conditions: medicalData.medical_conditions || [],
                    vaccinations_complete: medicalData.vaccinations_complete || false,
                    epipen_required: medicalData.epipen_required || false,
                    inhaler_required: medicalData.inhaler_required || false,
                }, { onConflict: 'child_id' });

            if (medError) throw new Error(medError.message);

            updateChild(id, formData);
            setChildMedicalInfo(id, { ...medicalInfo, ...medicalData } as ChildMedicalInfo);
            setIsEditing(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error guardando');
        } finally {
            setIsSaving(false);
        }
    };

    const handleStatusChange = async (enrollment: Enrollment, newStatus: string) => {
        try {
            const { error: updateError } = await supabase
                .from('enrollments')
                .update({ status: newStatus })
                .eq('id', enrollment.id);
            if (updateError) throw new Error(updateError.message);
            updateEnrollment(enrollment.id, { status: newStatus as Enrollment['status'] });
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error actualizando inscripción');
        }
    };

    const handleCancelEnrollment = (enrollment: Enrollment) => {
        setEnrollmentToCancel(enrollment);
    };

    const confirmCancelEnrollment = async () => {
        if (!enrollmentToCancel) return;
        setIsCancelling(true);
        try {
            const { error: updateError } = await supabase
                .from('enrollments')
                .update({ status: 'cancelled' })
                .eq('id', enrollmentToCancel.id);
            if (updateError) throw new Error(updateError.message);
            updateEnrollment(enrollmentToCancel.id, { status: 'cancelled' });
            setEnrollmentToCancel(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error cancelando inscripción');
        } finally {
            setIsCancelling(false);
        }
    };

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setUploadFile(file);
            if (!uploadDocName) setUploadDocName(file.name.replace(/\.[^.]+$/, ''));
        }
    };

    const handleUpload = async () => {
        if (!uploadFile || !uploadDocName.trim() || !id || !user?.organization_id) return;

        setIsUploading(true);
        setError('');

        try {
            const orgId = user.organization_id;
            const ext = uploadFile.name.split('.').pop();
            const storagePath = `${orgId}/${id}/${Date.now()}_${uploadDocName.trim().replace(/\s+/g, '_')}.${ext}`;

            // Upload to Storage
            const { error: uploadError } = await supabase.storage
                .from(STORAGE_BUCKET)
                .upload(storagePath, uploadFile, { upsert: false });

            if (uploadError) throw new Error('Error subiendo archivo: ' + uploadError.message);

            // Get public URL
            const { data: urlData } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);

            // Save to documents table
            const { data: docData, error: insertError } = await supabase
                .from('documents')
                .insert({
                    organization_id: orgId,
                    child_id: id,
                    document_name: uploadDocName.trim(),
                    document_type: uploadDocType,
                    file_url: urlData.publicUrl,
                    file_size_kb: Math.round(uploadFile.size / 1024),
                    mime_type: uploadFile.type || 'application/octet-stream',
                    status: 'uploaded',
                    uploaded_by: user.id,
                })
                .select()
                .single();

            if (insertError) throw new Error('Error guardando documento: ' + insertError.message);

            setDocuments(prev => [docData as ChildDocument, ...prev]);
            setUploadFile(null);
            setUploadDocName('');
            setUploadDocType('other');
            setShowUploadForm(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error subiendo archivo');
        } finally {
            setIsUploading(false);
        }
    };

    const handleDeleteDocument = async (doc: ChildDocument) => {
        if (!confirm(`¿Eliminar el documento "${doc.document_name}"?`)) return;
        try {
            // Extract storage path from URL
            const url = new URL(doc.file_url);
            const pathParts = url.pathname.split(`/${STORAGE_BUCKET}/`);
            const storagePath = pathParts[1];

            if (storagePath) {
                await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
            }

            const { error: deleteError } = await supabase
                .from('documents')
                .delete()
                .eq('id', doc.id);

            if (deleteError) throw new Error(deleteError.message);
            setDocuments(prev => prev.filter(d => d.id !== doc.id));
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error eliminando documento');
        }
    };

    const getFileIcon = (mimeType: string) => {
        if (mimeType.startsWith('image/')) return <Image className="w-5 h-5 text-blue-500" />;
        if (mimeType === 'application/pdf') return <FileText className="w-5 h-5 text-red-500" />;
        return <File className="w-5 h-5 text-gray-500" />;
    };

    const formatFileSize = (kb: number) => {
        if (kb < 1024) return `${kb} KB`;
        return `${(kb / 1024).toFixed(1)} MB`;
    };

    const activeEnrollments = childEnrollments.filter(e => e.status !== 'cancelled');
    const cancelledEnrollments = childEnrollments.filter(e => e.status === 'cancelled');

    return (
        <div className="space-y-6 animate-fadeIn">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center gap-4">
                    <button onClick={() => navigate('/children')} className="p-2 hover:bg-gray-100 rounded-lg text-gray-500">
                        <ArrowLeft className="w-6 h-6" />
                    </button>
                    <div>
                        <h1 className="text-2xl font-bold text-gray-900">{child.first_name} {child.last_name}</h1>
                        <p className="text-gray-500">Ficha del alumno</p>
                    </div>
                </div>
                {isAdmin && (
                    <div className="flex gap-2">
                        {isEditing ? (
                            <>
                                <button onClick={() => setIsEditing(false)} className="btn-secondary" disabled={isSaving}>Cancelar</button>
                                <button onClick={handleSave} className="btn-primary flex items-center gap-2" disabled={isSaving}>
                                    {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                    Guardar
                                </button>
                            </>
                        ) : (
                            <button onClick={() => setIsEditing(true)} className="btn-primary">Editar</button>
                        )}
                    </div>
                )}
            </div>

            {error && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between text-red-700">
                    <div className="flex items-center gap-3">
                        <AlertCircle className="w-5 h-5 flex-shrink-0" />
                        <span>{error}</span>
                    </div>
                    <button onClick={() => setError('')}><X className="w-4 h-4" /></button>
                </div>
            )}

            {medicalInfo.allergies && medicalInfo.allergies.length > 0 && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3 text-red-700">
                    <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                    <div>
                        <p className="font-bold">Alergias registradas:</p>
                        <p>{medicalInfo.allergies.join(', ')}</p>
                    </div>
                </div>
            )}

            {/* Tabs */}
            <div className="border-b border-gray-200">
                <nav className="flex gap-1 overflow-x-auto">
                    {([
                        { key: 'personal', icon: <User className="w-4 h-4" />, label: 'Personal' },
                        { key: 'medical', icon: <Heart className="w-4 h-4" />, label: 'Médico' },
                        { key: 'family', icon: <Users className="w-4 h-4" />, label: 'Familia' },
                        { key: 'enrollments', icon: <Building2 className="w-4 h-4" />, label: `Centros (${activeEnrollments.length})` },
                        { key: 'documents', icon: <Paperclip className="w-4 h-4" />, label: `Documentos (${documents.length})` },
                        { key: 'authorizations', icon: <FileCheck className="w-4 h-4" />, label: 'Autorizaciones' },
                    ] as const).map(({ key, icon, label }) => (
                        <TabButton key={key} active={activeTab === key} onClick={() => setActiveTab(key)} icon={icon} label={label} />
                    ))}
                </nav>
            </div>

            {/* Content */}
            <div className="card">
                {/* PERSONAL TAB */}
                {activeTab === 'personal' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <Field label="Nombre" value={formData.first_name} onChange={v => setFormData({ ...formData, first_name: v })} isEditing={isEditing} />
                        <Field label="Apellidos" value={formData.last_name} onChange={v => setFormData({ ...formData, last_name: v })} isEditing={isEditing} />
                        <Field label="Fecha de Nacimiento" value={formData.birth_date} type="date" onChange={v => setFormData({ ...formData, birth_date: v })} isEditing={isEditing} />
                        <Field label="Talla Camiseta" value={formData.tshirt_size} onChange={v => setFormData({ ...formData, tshirt_size: v })} isEditing={isEditing} />
                        <div className="col-span-2">
                            <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                                <School className="w-5 h-5 text-gray-400" />Escolarización
                            </h3>
                        </div>
                        <Field label="Escuela" value={formData.school} onChange={v => setFormData({ ...formData, school: v })} isEditing={isEditing} />
                        <Field label="Curso" value={formData.grade} onChange={v => setFormData({ ...formData, grade: v })} isEditing={isEditing} />
                        <div className="col-span-2">
                            <label className="block text-sm font-medium text-gray-700 mb-1">Notas Internas</label>
                            {isEditing ? (
                                <textarea className="input" rows={4} value={formData.notes || ''} onChange={e => setFormData({ ...formData, notes: e.target.value })} />
                            ) : (
                                <p className="text-gray-900 p-3 bg-gray-50 rounded-lg">{formData.notes || 'Sin notas'}</p>
                            )}
                        </div>
                    </div>
                )}

                {/* MEDICAL TAB */}
                {activeTab === 'medical' && (
                    <div className="space-y-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="space-y-4">
                                <h3 className="font-semibold text-gray-900">Alergias</h3>
                                {isEditing ? (
                                    <input className="input" value={medicalData.allergies?.join(', ') || ''} onChange={e => setMedicalData({ ...medicalData, allergies: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} placeholder="Separar por comas..." />
                                ) : (
                                    <div className="flex flex-wrap gap-2">
                                        {medicalData.allergies?.length ? medicalData.allergies.map(a => <span key={a} className="px-2 py-1 bg-red-100 text-red-700 rounded text-sm">{a}</span>) : <span className="text-gray-500">Ninguna</span>}
                                    </div>
                                )}
                                <Field label="Detalle Alergias" value={medicalData.allergies_details} onChange={v => setMedicalData({ ...medicalData, allergies_details: v })} isEditing={isEditing} />
                            </div>
                            <div className="space-y-4">
                                <h3 className="font-semibold text-gray-900">Medicación</h3>
                                {isEditing ? (
                                    <input className="input" value={medicalData.medications?.join(', ') || ''} onChange={e => setMedicalData({ ...medicalData, medications: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} placeholder="Separar por comas..." />
                                ) : (
                                    <div className="flex flex-wrap gap-2">
                                        {medicalData.medications?.length ? medicalData.medications.map(m => <span key={m} className="px-2 py-1 bg-blue-100 text-blue-700 rounded text-sm">{m}</span>) : <span className="text-gray-500">Ninguna</span>}
                                    </div>
                                )}
                                <Field label="Detalle Medicación" value={medicalData.medications_details} onChange={v => setMedicalData({ ...medicalData, medications_details: v })} isEditing={isEditing} />
                            </div>
                        </div>
                        <div className="border-t border-gray-100 pt-6">
                            <h3 className="font-semibold text-gray-900 mb-4">Autorizaciones Médicas</h3>
                            <div className="flex flex-wrap gap-6">
                                <Checkbox label="Vacunación completa" checked={!!medicalData.vaccinations_complete} onChange={v => setMedicalData({ ...medicalData, vaccinations_complete: v })} isEditing={isEditing} />
                                <Checkbox label="Requiere EpiPen" checked={!!medicalData.epipen_required} onChange={v => setMedicalData({ ...medicalData, epipen_required: v })} isEditing={isEditing} />
                                <Checkbox label="Requiere Inhalador" checked={!!medicalData.inhaler_required} onChange={v => setMedicalData({ ...medicalData, inhaler_required: v })} isEditing={isEditing} />
                            </div>
                        </div>
                    </div>
                )}

                {/* FAMILY TAB */}
                {activeTab === 'family' && (
                    <div className="space-y-6">
                        {family ? (
                            <>
                                <div className="flex items-center justify-between">
                                    <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                                        <Users className="w-5 h-5 text-gray-400" /> Datos de familia
                                    </h3>
                                    {isAdmin && (
                                        <button
                                            onClick={() => setShowFamilyEditor(true)}
                                            className="btn-secondary text-sm inline-flex items-center gap-2"
                                        >
                                            <User className="w-4 h-4" /> Editar familia
                                        </button>
                                    )}
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="space-y-4">
                                        <h3 className="font-semibold text-gray-900 flex items-center gap-2"><User className="w-5 h-5 text-gray-400" />Contacto Principal</h3>
                                        <div className="p-4 bg-gray-50 rounded-lg space-y-3">
                                            <p className="font-medium text-lg">{family.primary_contact_name}</p>
                                            {family.primary_contact_relationship && (
                                                <p className="text-xs text-gray-500 uppercase tracking-wide">{family.primary_contact_relationship}</p>
                                            )}
                                            <p className="flex items-center gap-2 text-gray-600"><Mail className="w-4 h-4" />{family.email || 'No especificado'}</p>
                                            {family.email_secondary && (
                                                <p className="flex items-center gap-2 text-gray-600"><Mail className="w-4 h-4" />{family.email_secondary} <span className="text-xs text-gray-400">(secundario)</span></p>
                                            )}
                                            <p className="flex items-center gap-2 text-gray-600"><Phone className="w-4 h-4" />{family.phone1 || 'No especificado'}</p>
                                            {family.phone2 && <p className="flex items-center gap-2 text-gray-600"><Phone className="w-4 h-4" />{family.phone2} <span className="text-xs text-gray-400">(secundario)</span></p>}
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <h3 className="font-semibold text-gray-900 flex items-center gap-2"><MapPin className="w-5 h-5 text-gray-400" />Dirección</h3>
                                        <div className="p-4 bg-gray-50 rounded-lg">
                                            <p>{family.address || 'No especificada'}</p>
                                            <p>{family.city}</p>
                                        </div>
                                    </div>
                                </div>

                                {/* Portal access section */}
                                <div className="border-t border-gray-200 pt-6">
                                    <h3 className="font-semibold text-gray-900 flex items-center gap-2 mb-4">
                                        <Users className="w-5 h-5 text-gray-400" />
                                        Acceso al portal familiar
                                    </h3>

                                    {!family.email ? (
                                        <div className="flex items-center gap-3 p-4 bg-gray-50 rounded-lg text-gray-500">
                                            <ShieldOff className="w-5 h-5 flex-shrink-0" />
                                            <p className="text-sm">Sin email registrado — no se puede enviar invitación.</p>
                                        </div>
                                    ) : family.portal_access_enabled ? (
                                        <div className="p-4 bg-green-50 rounded-lg space-y-3">
                                            <div className="flex items-center gap-3">
                                                <CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0" />
                                                <div>
                                                    <p className="text-sm font-medium text-green-800">Acceso activado</p>
                                                    <p className="text-xs text-green-600">{family.email}</p>
                                                </div>
                                            </div>
                                            <div className="flex gap-2 flex-wrap">
                                                <button
                                                    onClick={handleInviteParent}
                                                    disabled={isInviting || isResetting}
                                                    className="btn-secondary text-sm inline-flex items-center gap-2"
                                                >
                                                    {isInviting ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                                                    Reenviar invitación
                                                </button>
                                                <button
                                                    onClick={handleResetPassword}
                                                    disabled={isInviting || isResetting}
                                                    className="btn-secondary text-sm inline-flex items-center gap-2"
                                                >
                                                    {isResetting ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                                                    Resetear contraseña
                                                </button>
                                            </div>
                                            {resetResult === 'success' && (
                                                <p className="flex items-center gap-2 text-green-700 text-sm">
                                                    <CheckCircle2 className="w-4 h-4" />
                                                    Email de reset enviado a {family.email}
                                                </p>
                                            )}
                                            {resetResult === 'error' && (
                                                <p className="flex items-center gap-2 text-red-600 text-sm">
                                                    <AlertCircle className="w-4 h-4" />
                                                    {resetError}
                                                </p>
                                            )}
                                        </div>
                                    ) : (
                                        <div className="flex items-center justify-between p-4 bg-blue-50 rounded-lg">
                                            <div className="flex items-center gap-3">
                                                <Mail className="w-5 h-5 text-blue-600 flex-shrink-0" />
                                                <div>
                                                    <p className="text-sm font-medium text-blue-800">Sin acceso al portal</p>
                                                    <p className="text-xs text-blue-600">{family.email}</p>
                                                </div>
                                            </div>
                                            <button
                                                onClick={handleInviteParent}
                                                disabled={isInviting}
                                                className="btn-primary text-sm inline-flex items-center gap-2"
                                            >
                                                {isInviting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                                                Invitar al portal
                                            </button>
                                        </div>
                                    )}

                                    {inviteResult === 'success' && (
                                        <div className="mt-3 flex items-center gap-2 text-green-700 text-sm">
                                            <CheckCircle2 className="w-4 h-4" />
                                            Invitación enviada correctamente a {family.email}
                                        </div>
                                    )}
                                    {inviteResult === 'error' && (
                                        <div className="mt-3 flex items-center gap-2 text-red-600 text-sm">
                                            <AlertCircle className="w-4 h-4" />
                                            {inviteError}
                                        </div>
                                    )}
                                </div>
                            </>
                        ) : (
                            <div className="text-center py-8 text-gray-500">
                                <Users className="w-12 h-12 mx-auto mb-2 text-gray-300" />
                                <p>No hay ninguna familia vinculada a este niño.</p>
                            </div>
                        )}
                    </div>
                )}

                {/* ENROLLMENTS TAB */}
                {activeTab === 'enrollments' && (
                    <div className="space-y-6">
                        {isAdmin && child && <ScholarshipCard childId={child.id} />}
                        <div className="flex items-center justify-between">
                            <h3 className="font-semibold text-gray-900">Inscripciones Activas</h3>
                            {isAdmin && (
                                <button onClick={() => setShowEnrollModal(true)} className="btn-primary inline-flex items-center gap-2 text-sm">
                                    <Plus className="w-4 h-4" />Inscribir en Centro
                                </button>
                            )}
                        </div>

                        {activeEnrollments.length === 0 ? (
                            <div className="text-center py-8 text-gray-500">
                                <Building2 className="w-12 h-12 mx-auto mb-2 text-gray-300" />
                                <p>No está inscrito en ningún centro activo.</p>
                                <button onClick={() => setShowEnrollModal(true)} className="btn-primary mt-4 inline-flex items-center gap-2">
                                    <Plus className="w-4 h-4" />Inscribir en Centro
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {activeEnrollments.map((enrollment) => {
                                    const camp = camps.find(c => c.id === enrollment.camp_id);
                                    const statusInfo = STATUS_LABELS[enrollment.status] || { label: enrollment.status, color: 'bg-gray-100 text-gray-700' };
                                    return (
                                        <div key={enrollment.id} className="p-4 border border-gray-200 rounded-lg flex flex-col gap-2">
                                            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                                                <div className="flex items-center gap-3 flex-1 min-w-0">
                                                    <div className="p-2 bg-blue-100 rounded-lg">
                                                        <Building2 className="w-5 h-5 text-blue-600" />
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <h4 className="font-medium text-gray-900">{getCampName(enrollment.camp_id)}</h4>
                                                        <p className="text-sm text-gray-500 flex items-center gap-1">
                                                            <Calendar className="w-3 h-3" />
                                                            {camp?.start_date && camp?.end_date
                                                                ? `${new Date(camp.start_date).toLocaleDateString('es-ES')} - ${new Date(camp.end_date).toLocaleDateString('es-ES')}`
                                                                : 'Sin fechas'}
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <select
                                                        value={enrollment.status}
                                                        onChange={(e) => handleStatusChange(enrollment, e.target.value)}
                                                        className={`text-xs font-medium px-3 py-1.5 rounded-full border-0 cursor-pointer ${statusInfo.color}`}
                                                    >
                                                        <option value="draft">Borrador</option>
                                                        <option value="pending">Pendiente</option>
                                                        <option value="waitlist">Lista espera</option>
                                                        <option value="approved">Aprobado</option>
                                                        <option value="confirmed">Confirmado</option>
                                                        <option value="completed">Completado</option>
                                                    </select>
                                                    <button
                                                        onClick={() => handleCancelEnrollment(enrollment)}
                                                        className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                                        title="Cancelar inscripción"
                                                    >
                                                        <X className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </div>
                                            {isAdmin && (
                                                <EnrollmentServicesEditor
                                                    enrollmentId={enrollment.id}
                                                    campId={enrollment.camp_id}
                                                />
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* Cancelled enrollments */}
                        {cancelledEnrollments.length > 0 && (
                            <div className="mt-6">
                                <h4 className="text-sm font-medium text-gray-500 mb-3">Canceladas / Historial</h4>
                                <div className="space-y-2">
                                    {cancelledEnrollments.map((enrollment) => (
                                        <div key={enrollment.id} className="p-3 border border-gray-100 rounded-lg flex items-center gap-3 opacity-60">
                                            <Building2 className="w-4 h-4 text-gray-400" />
                                            <span className="text-sm text-gray-600 flex-1">{getCampName(enrollment.camp_id)}</span>
                                            <span className="text-xs px-2 py-0.5 bg-red-100 text-red-600 rounded-full">Cancelado</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* DOCUMENTS TAB */}
                {activeTab === 'documents' && (
                    <div className="space-y-6">
                        <div className="flex items-center justify-between">
                            <h3 className="font-semibold text-gray-900">Documentos Adjuntos</h3>
                            <button
                                onClick={() => setShowUploadForm(!showUploadForm)}
                                className="btn-primary inline-flex items-center gap-2 text-sm"
                            >
                                <Upload className="w-4 h-4" />
                                Subir Archivo
                            </button>
                        </div>

                        {/* Upload form */}
                        {showUploadForm && (
                            <div className="p-4 border-2 border-dashed border-blue-200 rounded-xl bg-blue-50 space-y-4">
                                <h4 className="font-medium text-blue-900">Nuevo documento</h4>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <label className="label">Nombre del documento</label>
                                        <input
                                            type="text"
                                            value={uploadDocName}
                                            onChange={e => setUploadDocName(e.target.value)}
                                            className="input"
                                            placeholder="Ej: Certificado médico 2025"
                                        />
                                    </div>
                                    <div>
                                        <label className="label">Tipo</label>
                                        <select value={uploadDocType} onChange={e => setUploadDocType(e.target.value)} className="input">
                                            {DOCUMENT_TYPES.map(t => (
                                                <option key={t.value} value={t.value}>{t.label}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                                <div>
                                    <label className="label">Archivo</label>
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        onChange={handleFileSelect}
                                        className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-blue-100 file:text-blue-700 hover:file:bg-blue-200 cursor-pointer"
                                        accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx"
                                    />
                                    {uploadFile && (
                                        <p className="text-sm text-gray-600 mt-1">
                                            {uploadFile.name} ({formatFileSize(Math.round(uploadFile.size / 1024))})
                                        </p>
                                    )}
                                </div>
                                <div className="flex justify-end gap-3">
                                    <button onClick={() => { setShowUploadForm(false); setUploadFile(null); setUploadDocName(''); }} className="btn-secondary text-sm" disabled={isUploading}>
                                        Cancelar
                                    </button>
                                    <button
                                        onClick={handleUpload}
                                        disabled={!uploadFile || !uploadDocName.trim() || isUploading}
                                        className="btn-primary inline-flex items-center gap-2 text-sm"
                                    >
                                        {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                                        {isUploading ? 'Subiendo...' : 'Subir'}
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Document list */}
                        {isLoadingDocs ? (
                            <div className="flex items-center justify-center py-8">
                                <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                            </div>
                        ) : documents.length === 0 ? (
                            <div className="text-center py-10 text-gray-500">
                                <Paperclip className="w-12 h-12 mx-auto mb-2 text-gray-300" />
                                <p>No hay documentos adjuntos.</p>
                                <button onClick={() => setShowUploadForm(true)} className="btn-primary mt-4 inline-flex items-center gap-2">
                                    <Upload className="w-4 h-4" />Subir primer documento
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-2">
                                {documents.map((doc) => {
                                    const typeLabel = DOCUMENT_TYPES.find(t => t.value === doc.document_type)?.label || doc.document_type;
                                    return (
                                        <div key={doc.id} className="flex items-center gap-4 p-3 border border-gray-200 rounded-lg hover:bg-gray-50 group">
                                            <div className="flex-shrink-0">
                                                {getFileIcon(doc.mime_type || '')}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="font-medium text-gray-900 truncate">{doc.document_name}</p>
                                                <p className="text-sm text-gray-500">
                                                    {typeLabel} · {formatFileSize(doc.file_size_kb || 0)} · {new Date(doc.created_at).toLocaleDateString('es-ES')}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                <a
                                                    href={doc.file_url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="p-1.5 text-blue-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg"
                                                    title="Descargar"
                                                >
                                                    <Download className="w-4 h-4" />
                                                </a>
                                                <button
                                                    onClick={() => handleDeleteDocument(doc)}
                                                    className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                                                    title="Eliminar"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}

                {/* AUTHORIZATIONS TAB */}
                {activeTab === 'authorizations' && (
                    <div className="text-center py-8 text-gray-500">
                        <FileCheck className="w-12 h-12 mx-auto mb-2 text-gray-300" />
                        <p>Autorizaciones y permisos.</p>
                        <p className="text-sm mt-2">Derechos de imagen, salidas, recogida por terceros, etc.</p>
                    </div>
                )}
            </div>

            {/* Enroll Modal */}
            {showEnrollModal && child && user?.organization_id && (
                <EnrollChildModal
                    child={child}
                    organizationId={user.organization_id}
                    existingCampIds={activeEnrollments.map(e => e.camp_id)}
                    onClose={() => setShowEnrollModal(false)}
                />
            )}

            {enrollmentToCancel && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm animate-scaleIn">
                        <div className="flex items-center justify-between p-6 border-b border-gray-100">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 bg-red-100 rounded-xl flex items-center justify-center">
                                    <X className="w-5 h-5 text-red-600" />
                                </div>
                                <h2 className="text-lg font-bold text-gray-900">Cancelar inscripción</h2>
                            </div>
                            <button onClick={() => setEnrollmentToCancel(null)} className="p-2 text-gray-400 hover:text-gray-600 rounded-lg">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="p-6 space-y-4">
                            <p className="text-gray-700">
                                ¿Seguro que quieres cancelar la inscripción de{' '}
                                <strong>{child?.first_name} {child?.last_name}</strong>{' '}
                                en <strong>{getCampName(enrollmentToCancel.camp_id)}</strong>?
                            </p>
                            <p className="text-sm text-gray-500">
                                La inscripción pasará a estado <em>cancelada</em> y quedará en el historial.
                            </p>
                        </div>
                        <div className="flex gap-3 px-6 pb-6">
                            <button
                                onClick={() => setEnrollmentToCancel(null)}
                                disabled={isCancelling}
                                className="btn-secondary flex-1"
                            >
                                Volver
                            </button>
                            <button
                                onClick={confirmCancelEnrollment}
                                disabled={isCancelling}
                                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white font-medium rounded-xl transition-colors disabled:opacity-50"
                            >
                                {isCancelling && <Loader2 className="w-4 h-4 animate-spin" />}
                                {isCancelling ? 'Cancelando...' : 'Sí, cancelar'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Family editor modal */}
            {showFamilyEditor && family && (
                <FamilyEditorModal
                    family={family}
                    onClose={() => setShowFamilyEditor(false)}
                />
            )}
        </div>
    );
}

function TabButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
    return (
        <button
            onClick={onClick}
            className={`flex items-center gap-2 pb-3 px-2 border-b-2 transition-colors whitespace-nowrap text-sm ${
                active ? 'border-blue-600 text-blue-600 font-medium' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
        >
            {icon}{label}
        </button>
    );
}

function Field({ label, value, onChange, type = 'text', isEditing }: {
    label: string; value?: string; onChange: (val: string) => void; type?: string; isEditing: boolean;
}) {
    return (
        <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
            {isEditing ? (
                <input type={type} className="input" value={value || ''} onChange={e => onChange(e.target.value)} />
            ) : (
                <p className="font-medium text-gray-900 border-b border-gray-100 pb-1 min-h-[1.5rem]">{value || '-'}</p>
            )}
        </div>
    );
}

function Checkbox({ label, checked, onChange, isEditing }: {
    label: string; checked: boolean; onChange: (val: boolean) => void; isEditing: boolean;
}) {
    return (
        <label className={`flex items-center gap-2 ${isEditing ? 'cursor-pointer' : ''}`}>
            <input
                type="checkbox"
                className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                checked={checked}
                onChange={e => onChange(e.target.checked)}
                disabled={!isEditing}
            />
            <span className="text-gray-700">{label}</span>
        </label>
    );
}
