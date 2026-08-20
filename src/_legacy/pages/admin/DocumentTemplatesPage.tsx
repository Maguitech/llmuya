import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import {
    FileText, Upload, Trash2, Eye, Plus, X, Loader2,
    AlertCircle, FileCheck, File,
} from 'lucide-react';
import type { DocumentTemplate, DocumentTemplateCategory } from '../../types';

const CATEGORIES: { value: DocumentTemplateCategory; labelKey: string }[] = [
    { value: 'authorization', labelKey: 'documents.cat_authorization' },
    { value: 'medical',       labelKey: 'documents.cat_medical' },
    { value: 'rules',         labelKey: 'documents.cat_rules' },
    { value: 'other',         labelKey: 'documents.cat_other' },
];

const CATEGORY_COLORS: Record<DocumentTemplateCategory, string> = {
    authorization: 'bg-blue-100 text-blue-700',
    medical:       'bg-red-100 text-red-700',
    rules:         'bg-purple-100 text-purple-700',
    other:         'bg-gray-100 text-gray-700',
};

interface UploadForm {
    name: string;
    description: string;
    category: DocumentTemplateCategory;
    file: File | null;
}

const EMPTY_FORM: UploadForm = { name: '', description: '', category: 'other', file: null };

export function DocumentTemplatesPage() {
    const { t } = useTranslation();
    const { user } = useAuth();

    const [templates, setTemplates] = useState<DocumentTemplate[]>([]);
    const [loading, setLoading] = useState(true);
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState<UploadForm>(EMPTY_FORM);
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [error, setError] = useState('');
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!user?.organization_id) return;
        load();
    }, [user?.organization_id]);

    const load = async () => {
        setLoading(true);
        const { data } = await supabase
            .from('document_templates')
            .select('*')
            .eq('organization_id', user!.organization_id!)
            .order('created_at', { ascending: false });
        setTemplates(data ?? []);
        setLoading(false);
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        if (!f) return;
        if (f.size > 10 * 1024 * 1024) {
            setError(t('documents.error_size'));
            return;
        }
        setError('');
        setForm(prev => ({ ...prev, file: f, name: prev.name || f.name.replace(/\.[^.]+$/, '') }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.file || !user?.organization_id) return;
        setError('');
        setUploading(true);
        setUploadProgress(10);

        try {
            const ext = form.file.name.split('.').pop();
            const storagePath = `${user.organization_id}/${Date.now()}-${form.file.name}`;

            setUploadProgress(30);
            const { error: storageErr } = await supabase.storage
                .from('document-templates')
                .upload(storagePath, form.file, { upsert: false });

            if (storageErr) throw new Error(storageErr.message);
            setUploadProgress(70);

            const { data, error: dbErr } = await supabase
                .from('document_templates')
                .insert({
                    organization_id: user.organization_id,
                    name: form.name.trim(),
                    description: form.description.trim() || null,
                    category: form.category,
                    file_path: storagePath,
                    file_name: form.file.name,
                    file_size: form.file.size,
                    mime_type: form.file.type || `application/${ext}`,
                    created_by: user.id,
                })
                .select()
                .single();

            if (dbErr) throw new Error(dbErr.message);
            setUploadProgress(100);
            setTemplates(prev => [data as DocumentTemplate, ...prev]);
            setForm(EMPTY_FORM);
            setShowForm(false);
            if (fileRef.current) fileRef.current.value = '';
        } catch (err) {
            setError(err instanceof Error ? err.message : t('errors.generic_save'));
        } finally {
            setUploading(false);
            setUploadProgress(0);
        }
    };

    const handleToggleActive = async (tpl: DocumentTemplate) => {
        const { error } = await supabase
            .from('document_templates')
            .update({ is_active: !tpl.is_active })
            .eq('id', tpl.id);
        if (!error) setTemplates(prev => prev.map(t => t.id === tpl.id ? { ...t, is_active: !t.is_active } : t));
    };

    const handleDelete = async (tpl: DocumentTemplate) => {
        if (!confirm(t('documents.confirm_delete', { name: tpl.name }))) return;
        setDeletingId(tpl.id);
        await supabase.storage.from('document-templates').remove([tpl.file_path]);
        const { error } = await supabase.from('document_templates').delete().eq('id', tpl.id);
        if (!error) setTemplates(prev => prev.filter(t => t.id !== tpl.id));
        setDeletingId(null);
    };

    const handlePreview = async (tpl: DocumentTemplate) => {
        const { data } = await supabase.storage
            .from('document-templates')
            .createSignedUrl(tpl.file_path, 60);
        if (data?.signedUrl) window.open(data.signedUrl, '_blank');
    };

    const formatSize = (bytes?: number) => {
        if (!bytes) return '';
        if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    };

    return (
        <div className="space-y-6 animate-fadeIn">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">{t('documents.templates_title')}</h1>
                    <p className="text-gray-500 text-sm mt-0.5">{t('documents.templates_subtitle')}</p>
                </div>
                <button onClick={() => { setShowForm(true); setError(''); }} className="btn-primary flex items-center gap-2">
                    <Plus className="w-4 h-4" />
                    {t('documents.upload_new')}
                </button>
            </div>

            {/* Formulario de subida */}
            {showForm && (
                <div className="card border-blue-200 bg-blue-50/30">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="font-semibold text-gray-900 flex items-center gap-2">
                            <Upload className="w-4 h-4 text-blue-600" />
                            {t('documents.upload_new')}
                        </h2>
                        <button onClick={() => { setShowForm(false); setForm(EMPTY_FORM); setError(''); }} className="p-1 text-gray-400 hover:text-gray-600">
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-4">
                        {/* Zona de arrastre / selección de archivo */}
                        <div
                            className="border-2 border-dashed border-gray-300 rounded-xl p-6 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition-colors"
                            onClick={() => fileRef.current?.click()}
                        >
                            {form.file ? (
                                <div className="flex items-center justify-center gap-3">
                                    <FileCheck className="w-8 h-8 text-green-500" />
                                    <div className="text-left">
                                        <p className="font-medium text-gray-900 text-sm">{form.file.name}</p>
                                        <p className="text-xs text-gray-500">{formatSize(form.file.size)}</p>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <File className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                                    <p className="text-sm text-gray-600">{t('documents.drop_hint')}</p>
                                    <p className="text-xs text-gray-400 mt-1">{t('documents.drop_types')}</p>
                                </>
                            )}
                        </div>
                        <input ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="hidden" onChange={handleFileChange} />

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="label">{t('documents.field_name')}</label>
                                <input
                                    className="input"
                                    required
                                    value={form.name}
                                    onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                                    placeholder={t('documents.field_name_placeholder')}
                                />
                            </div>
                            <div>
                                <label className="label">{t('documents.field_category')}</label>
                                <select
                                    className="input"
                                    value={form.category}
                                    onChange={e => setForm(p => ({ ...p, category: e.target.value as DocumentTemplateCategory }))}
                                >
                                    {CATEGORIES.map(c => (
                                        <option key={c.value} value={c.value}>{t(c.labelKey)}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div>
                            <label className="label">{t('documents.field_description')} <span className="text-gray-400 font-normal">({t('common.optional')})</span></label>
                            <textarea
                                className="input resize-none"
                                rows={2}
                                value={form.description}
                                onChange={e => setForm(p => ({ ...p, description: e.target.value }))}
                                placeholder={t('documents.field_description_placeholder')}
                            />
                        </div>

                        {error && (
                            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                                {error}
                            </div>
                        )}

                        {uploading && (
                            <div className="space-y-1">
                                <div className="flex justify-between text-xs text-gray-500">
                                    <span>{t('documents.uploading')}</span>
                                    <span>{uploadProgress}%</span>
                                </div>
                                <div className="w-full bg-gray-200 rounded-full h-2">
                                    <div className="bg-blue-500 h-2 rounded-full transition-all duration-300" style={{ width: `${uploadProgress}%` }} />
                                </div>
                            </div>
                        )}

                        <div className="flex gap-3 justify-end">
                            <button type="button" onClick={() => { setShowForm(false); setForm(EMPTY_FORM); }} className="btn-secondary">{t('common.cancel')}</button>
                            <button type="submit" disabled={uploading || !form.file} className="btn-primary flex items-center gap-2 disabled:opacity-50">
                                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                                {uploading ? t('documents.uploading') : t('documents.upload_btn')}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* Lista de plantillas */}
            {loading ? (
                <div className="flex justify-center py-16">
                    <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
                </div>
            ) : templates.length === 0 ? (
                <div className="card text-center py-16">
                    <FileText className="w-16 h-16 mx-auto text-gray-300 mb-4" />
                    <h3 className="text-lg font-semibold text-gray-900 mb-1">{t('documents.templates_empty_title')}</h3>
                    <p className="text-gray-500 text-sm">{t('documents.templates_empty_desc')}</p>
                </div>
            ) : (
                <div className="card p-0 overflow-hidden overflow-x-auto">
                    <table className="w-full text-sm min-w-[520px]">
                        <thead className="bg-gray-50 border-b border-gray-200">
                            <tr>
                                <th className="text-left px-4 py-3 font-semibold text-gray-700">{t('documents.col_name')}</th>
                                <th className="text-left px-4 py-3 font-semibold text-gray-700 hidden sm:table-cell">{t('documents.col_category')}</th>
                                <th className="text-left px-4 py-3 font-semibold text-gray-700 hidden md:table-cell">{t('documents.col_size')}</th>
                                <th className="text-center px-4 py-3 font-semibold text-gray-700">{t('documents.col_visible')}</th>
                                <th className="px-4 py-3"></th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {templates.map(tpl => (
                                <tr key={tpl.id} className={`hover:bg-gray-50 transition-colors ${!tpl.is_active ? 'opacity-50' : ''}`}>
                                    <td className="px-4 py-3">
                                        <div className="flex items-center gap-2">
                                            <FileText className="w-4 h-4 text-gray-400 flex-shrink-0" />
                                            <div>
                                                <p className="font-medium text-gray-900">{tpl.name}</p>
                                                {tpl.description && <p className="text-xs text-gray-500 truncate max-w-xs">{tpl.description}</p>}
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-4 py-3 hidden sm:table-cell">
                                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${CATEGORY_COLORS[tpl.category]}`}>
                                            {t(`documents.cat_${tpl.category}`)}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 text-gray-500 hidden md:table-cell">{formatSize(tpl.file_size)}</td>
                                    <td className="px-4 py-3 text-center">
                                        <button
                                            onClick={() => handleToggleActive(tpl)}
                                            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${tpl.is_active ? 'bg-green-500' : 'bg-gray-300'}`}
                                        >
                                            <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${tpl.is_active ? 'translate-x-4' : 'translate-x-1'}`} />
                                        </button>
                                    </td>
                                    <td className="px-4 py-3">
                                        <div className="flex items-center gap-1 justify-end">
                                            <button onClick={() => handlePreview(tpl)} className="p-1.5 text-gray-400 hover:text-blue-600 rounded" title={t('documents.preview')}>
                                                <Eye className="w-4 h-4" />
                                            </button>
                                            <button
                                                onClick={() => handleDelete(tpl)}
                                                disabled={deletingId === tpl.id}
                                                className="p-1.5 text-gray-400 hover:text-red-600 rounded disabled:opacity-50"
                                                title={t('common.delete')}
                                            >
                                                {deletingId === tpl.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
