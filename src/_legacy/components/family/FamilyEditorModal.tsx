import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../lib/supabase';
import { useDataStore } from '../../stores/dataStore';
import { X, Save, Loader2, AlertCircle, User, Phone, Mail, MapPin, ShieldAlert } from 'lucide-react';
import type { Family } from '../../types';

interface FamilyEditorModalProps {
    family: Family;
    onClose: () => void;
}

export function FamilyEditorModal({ family, onClose }: FamilyEditorModalProps) {
    const { t } = useTranslation();
    const { updateFamily } = useDataStore();
    const [form, setForm] = useState({
        primary_contact_name: family.primary_contact_name ?? '',
        primary_contact_relationship: family.primary_contact_relationship ?? 'mare',
        email: family.email ?? '',
        email_secondary: family.email_secondary ?? '',
        phone1: family.phone1 ?? '',
        phone2: family.phone2 ?? '',
        address: family.address ?? '',
        city: family.city ?? '',
        postal_code: family.postal_code ?? '',
        emergency_contact_name: family.emergency_contact_name ?? '',
        emergency_contact_phone: family.emergency_contact_phone ?? '',
        emergency_contact_relationship: family.emergency_contact_relationship ?? '',
        notes: family.notes ?? '',
    });
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');

    const RELATIONSHIP_OPTIONS = [
        { value: 'mare', label: t('relationships.mare') },
        { value: 'pare', label: t('relationships.pare') },
        { value: 'tutor', label: t('relationships.tutor') },
        { value: 'avi', label: t('relationships.avi') },
        { value: 'altre', label: t('relationships.altre') },
    ];

    const set = (field: keyof typeof form, value: string) =>
        setForm(prev => ({ ...prev, [field]: value }));

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.primary_contact_name.trim()) {
            setError(t('family.error_name_required'));
            return;
        }

        setError('');
        setIsSaving(true);

        const patch = {
            primary_contact_name: form.primary_contact_name.trim(),
            primary_contact_relationship: form.primary_contact_relationship || undefined,
            email: form.email.trim() || undefined,
            email_secondary: form.email_secondary.trim() || undefined,
            phone1: form.phone1.trim() || undefined,
            phone2: form.phone2.trim() || undefined,
            address: form.address.trim() || undefined,
            city: form.city.trim() || undefined,
            postal_code: form.postal_code.trim() || undefined,
            emergency_contact_name: form.emergency_contact_name.trim() || undefined,
            emergency_contact_phone: form.emergency_contact_phone.trim() || undefined,
            emergency_contact_relationship: form.emergency_contact_relationship.trim() || undefined,
            notes: form.notes.trim() || undefined,
        };

        const { error: updateError } = await supabase
            .from('families')
            .update(patch)
            .eq('id', family.id);

        if (updateError) {
            setError(updateError.message);
            setIsSaving(false);
            return;
        }

        updateFamily(family.id, patch);
        onClose();
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 overflow-y-auto" onClick={onClose}>
            <div
                className="bg-white rounded-xl shadow-xl w-full max-w-2xl my-4 animate-fadeIn"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
                    <h2 className="text-lg font-semibold text-gray-900">{t('family.title')}</h2>
                    <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg text-gray-400">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <form onSubmit={handleSubmit}>
                    <div className="px-6 py-5 space-y-6">
                        {error && (
                            <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-sm text-red-700">
                                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                                {error}
                            </div>
                        )}

                        {/* Contacto principal */}
                        <section>
                            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3 flex items-center gap-2">
                                <User className="w-4 h-4" /> {t('family.main_contact')}
                            </h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="sm:col-span-2">
                                    <label className="label">{t('family.full_name')}</label>
                                    <input
                                        className="input"
                                        value={form.primary_contact_name}
                                        onChange={e => set('primary_contact_name', e.target.value)}
                                        placeholder={t('family.full_name_placeholder')}
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="label">{t('family.relationship')}</label>
                                    <select
                                        className="input"
                                        value={form.primary_contact_relationship}
                                        onChange={e => set('primary_contact_relationship', e.target.value)}
                                    >
                                        {RELATIONSHIP_OPTIONS.map(o => (
                                            <option key={o.value} value={o.value}>{o.label}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </section>

                        {/* Correo electrónico */}
                        <section>
                            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3 flex items-center gap-2">
                                <Mail className="w-4 h-4" /> {t('family.email_section')}
                            </h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="label">{t('family.email_main')}</label>
                                    <input
                                        type="email"
                                        className="input"
                                        value={form.email}
                                        onChange={e => set('email', e.target.value)}
                                        placeholder={t('family.email_main_placeholder')}
                                    />
                                </div>
                                <div>
                                    <label className="label">{t('family.email_secondary')}</label>
                                    <input
                                        type="email"
                                        className="input"
                                        value={form.email_secondary}
                                        onChange={e => set('email_secondary', e.target.value)}
                                        placeholder={t('family.email_secondary_placeholder')}
                                    />
                                </div>
                            </div>
                        </section>

                        {/* Teléfonos */}
                        <section>
                            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3 flex items-center gap-2">
                                <Phone className="w-4 h-4" /> {t('family.phones')}
                            </h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="label">{t('family.phone_main')}</label>
                                    <input
                                        type="tel"
                                        className="input"
                                        value={form.phone1}
                                        onChange={e => set('phone1', e.target.value)}
                                        placeholder={t('family.phone_main_placeholder')}
                                    />
                                </div>
                                <div>
                                    <label className="label">{t('family.phone_secondary')}</label>
                                    <input
                                        type="tel"
                                        className="input"
                                        value={form.phone2}
                                        onChange={e => set('phone2', e.target.value)}
                                        placeholder={t('family.phone_secondary_placeholder')}
                                    />
                                </div>
                            </div>
                        </section>

                        {/* Dirección */}
                        <section>
                            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3 flex items-center gap-2">
                                <MapPin className="w-4 h-4" /> {t('family.address_section')}
                            </h3>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                <div className="sm:col-span-3">
                                    <label className="label">{t('family.address')}</label>
                                    <input
                                        className="input"
                                        value={form.address}
                                        onChange={e => set('address', e.target.value)}
                                        placeholder={t('family.address_placeholder')}
                                    />
                                </div>
                                <div className="sm:col-span-2">
                                    <label className="label">{t('family.city')}</label>
                                    <input
                                        className="input"
                                        value={form.city}
                                        onChange={e => set('city', e.target.value)}
                                        placeholder={t('family.city_placeholder')}
                                    />
                                </div>
                                <div>
                                    <label className="label">{t('family.postal_code')}</label>
                                    <input
                                        className="input"
                                        value={form.postal_code}
                                        onChange={e => set('postal_code', e.target.value)}
                                        placeholder={t('family.postal_code_placeholder')}
                                    />
                                </div>
                            </div>
                        </section>

                        {/* Contacto de emergencia */}
                        <section>
                            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3 flex items-center gap-2">
                                <ShieldAlert className="w-4 h-4" /> {t('family.emergency_contact')}
                            </h3>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                <div className="sm:col-span-2">
                                    <label className="label">{t('family.emergency_name')}</label>
                                    <input
                                        className="input"
                                        value={form.emergency_contact_name}
                                        onChange={e => set('emergency_contact_name', e.target.value)}
                                        placeholder={t('family.emergency_name_placeholder')}
                                    />
                                </div>
                                <div>
                                    <label className="label">{t('family.emergency_relationship')}</label>
                                    <input
                                        className="input"
                                        value={form.emergency_contact_relationship}
                                        onChange={e => set('emergency_contact_relationship', e.target.value)}
                                        placeholder={t('family.emergency_relationship_placeholder')}
                                    />
                                </div>
                                <div className="sm:col-span-3">
                                    <label className="label">{t('family.emergency_phone')}</label>
                                    <input
                                        type="tel"
                                        className="input"
                                        value={form.emergency_contact_phone}
                                        onChange={e => set('emergency_contact_phone', e.target.value)}
                                        placeholder={t('family.emergency_phone_placeholder')}
                                    />
                                </div>
                            </div>
                        </section>

                        {/* Notas */}
                        <section>
                            <label className="label">{t('family.notes')}</label>
                            <textarea
                                className="input h-20 resize-none"
                                value={form.notes}
                                onChange={e => set('notes', e.target.value)}
                                placeholder={t('family.notes_placeholder')}
                            />
                        </section>
                    </div>

                    {/* Footer */}
                    <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-200 bg-gray-50 rounded-b-xl">
                        <button type="button" onClick={onClose} className="btn-secondary" disabled={isSaving}>
                            {t('common.cancel')}
                        </button>
                        <button type="submit" className="btn-primary inline-flex items-center gap-2" disabled={isSaving}>
                            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                            {isSaving ? t('common.saving') : t('family.save_changes')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
