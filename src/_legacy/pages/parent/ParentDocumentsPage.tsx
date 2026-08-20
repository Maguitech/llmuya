import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import {
    FileText, Download, Upload, Trash2, Check, X, Clock, Eye,
    Loader2, AlertCircle, FileCheck, File, FolderOpen, Inbox,
} from 'lucide-react';
import type {
    DocumentTemplate, DocumentTemplateCategory,
    SubmittedDocument, SubmittedDocumentStatus,
    Child, Family,
} from '../../types';

const CATEGORY_COLORS: Record<DocumentTemplateCategory, string> = {
    authorization: 'bg-blue-100 text-blue-700',
    medical:       'bg-red-100 text-red-700',
    rules:         'bg-purple-100 text-purple-700',
    other:         'bg-gray-100 text-gray-700',
};

const STATUS_CONFIG: Record<SubmittedDocumentStatus, { color: string; icon: typeof Check }> = {
    pending:  { color: 'bg-amber-100 text-amber-700',  icon: Clock },
    reviewed: { color: 'bg-blue-100 text-blue-700',    icon: Eye },
    approved: { color: 'bg-green-100 text-green-700',  icon: Check },
    rejected: { color: 'bg-red-100 text-red-700',      icon: X },
};

interface UploadState {
    file: File | null;
    templateId: string;
    childId: string;
    uploading: boolean;
    progress: number;
    error: string;
}

const EMPTY_UPLOAD: UploadState = {
    file: null, templateId: '', childId: '', uploading: false, progress: 0, error: '',
};

export function ParentDocumentsPage() {
    const { t, i18n } = useTranslation();
    const { user } = useAuth();
    const locale = i18n.language === 'ca' ? 'ca-ES' : 'es-ES';

    const [templates, setTemplates] = useState<DocumentTemplate[]>([]);
    const [submitted, setSubmitted] = useState<(SubmittedDocument & { template_name?: string })[]>([]);
    const [children, setChildren] = useState<Child[]>([]);
    const [primaryFamilyId, setPrimaryFamilyId] = useState<string>('');
    const [loading, setLoading] = useState(true);
    const [showUpload, setShowUpload] = useState(false);
    const [upload, setUpload] = useState<UploadState>(EMPTY_UPLOAD);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!user?.id || !user?.organization_id) return;
        loadAll();
    }, [user?.id]);

    const loadAll = async () => {
        setLoading(true);

        const orFilter = user!.email
            ? `user_id.eq.${user!.id},email.ilike.${user!.email}`
            : `user_id.eq.${user!.id}`;

        const [famRes, tplRes] = await Promise.all([
            supabase.from('families').select('id, children_families(child_id)').or(orFilter),
            supabase.from('document_templates')
                .select('*')
                .eq('organization_id', user!.organization_id!)
                .eq('is_active', true)
                .order('category')
                .order('name'),
        ]);

        const families = (famRes.data ?? []) as (Family & { children_families: { child_id: string }[] })[];
        const ids = families.map(f => f.id);
        if (ids.length > 0) setPrimaryFamilyId(ids[0]);

        const childIds = families.flatMap(f => f.children_families.map(cf => cf.child_id));

        const [childRes, submittedRes] = await Promise.all([
            childIds.length > 0
                ? supabase.from('children').select('id, first_name, last_name').in('id', childIds)
                : { data: [] },
            ids.length > 0
                ? supabase.from('submitted_documents').select('*').in('family_id', ids).order('created_at', { ascending: false })
                : { data: [] },
        ]);

        setChildren((childRes.data ?? []) as Child[]);
        setTemplates((tplRes.data ?? []) as DocumentTemplate[]);

        const tplMap: Record<string, string> = Object.fromEntries(
            (tplRes.data ?? []).map((t: DocumentTemplate) => [t.id, t.name])
        );
        setSubmitted(
            (submittedRes.data ?? []).map(d => ({
                ...d,
                template_name: d.template_id ? tplMap[d.template_id] : undefined,
            }))
        );
        setLoading(false);
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        if (!f) return;
        if (f.size > 10 * 1024 * 1024) {
            setUpload(prev => ({ ...prev, error: t('documents.error_size'), file: null }));
            return;
        }
        setUpload(prev => ({ ...prev, file: f, error: '' }));
    };

    const handleDownload = async (tpl: DocumentTemplate) => {
        const { data } = await supabase.storage
            .from('document-templates')
            .createSignedUrl(tpl.file_path, 120);
        if (data?.signedUrl) {
            const a = document.createElement('a');
            a.href = data.signedUrl;
            a.download = tpl.file_name;
            a.click();
        }
    };

    const handleUploadSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!upload.file || !primaryFamilyId || !user?.organization_id) return;
        setUpload(prev => ({ ...prev, uploading: true, progress: 10, error: '' }));

        try {
            const storagePath = `${user.organization_id}/${primaryFamilyId}/${Date.now()}-${upload.file.name}`;

            setUpload(prev => ({ ...prev, progress: 30 }));
            const { error: storageErr } = await supabase.storage
                .from('submitted-documents')
                .upload(storagePath, upload.file!, { upsert: false });

            if (storageErr) throw new Error(storageErr.message);
            setUpload(prev => ({ ...prev, progress: 70 }));

            const payload: Record<string, unknown> = {
                organization_id: user.organization_id,
                family_id: primaryFamilyId,
                file_path: storagePath,
                file_name: upload.file!.name,
                file_size: upload.file!.size,
                mime_type: upload.file!.type,
                submitted_by: user.id,
                status: 'pending',
            };
            if (upload.templateId) payload.template_id = upload.templateId;
            if (upload.childId) payload.child_id = upload.childId;

            const { data, error: dbErr } = await supabase
                .from('submitted_documents')
                .insert(payload)
                .select()
                .single();

            if (dbErr) throw new Error(dbErr.message);
            setUpload(prev => ({ ...prev, progress: 100 }));

            const tplName = upload.templateId
                ? templates.find(t => t.id === upload.templateId)?.name
                : undefined;
            setSubmitted(prev => [{ ...data, template_name: tplName } as SubmittedDocument & { template_name?: string }, ...prev]);
            setUpload(EMPTY_UPLOAD);
            setShowUpload(false);
            if (fileRef.current) fileRef.current.value = '';
        } catch (err) {
            setUpload(prev => ({
                ...prev,
                uploading: false,
                progress: 0,
                error: err instanceof Error ? err.message : t('errors.generic_save'),
            }));
        }
    };

    const handleDeleteSubmitted = async (doc: SubmittedDocument) => {
        if (!confirm(t('documents.confirm_delete_submitted'))) return;
        setDeletingId(doc.id);
        await supabase.storage.from('submitted-documents').remove([doc.file_path]);
        const { error } = await supabase.from('submitted_documents').delete().eq('id', doc.id);
        if (!error) setSubmitted(prev => prev.filter(d => d.id !== doc.id));
        setDeletingId(null);
    };

    const handleViewSubmitted = async (doc: SubmittedDocument) => {
        const { data } = await supabase.storage
            .from('submitted-documents')
            .createSignedUrl(doc.file_path, 60);
        if (data?.signedUrl) window.open(data.signedUrl, '_blank');
    };

    const formatSize = (bytes?: number) => {
        if (!bytes) return '';
        if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    };

    // Agrupar plantillas por categoría
    const byCategory = templates.reduce<Record<string, DocumentTemplate[]>>((acc, t) => {
        if (!acc[t.category]) acc[t.category] = [];
        acc[t.category].push(t);
        return acc;
    }, {});

    if (loading) {
        return (
            <div className="flex items-center justify-center py-24">
                <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    return (
        <div className="space-y-6 animate-fadeIn">
            <div>
                <h1 className="text-2xl font-bold text-gray-900">{t('documents.parent_title')}</h1>
                <p className="text-gray-500 text-sm mt-0.5">{t('documents.parent_subtitle')}</p>
            </div>

            {/* ── Sección A: Formularios para descargar ── */}
            <div className="space-y-3">
                <h2 className="font-semibold text-gray-800 flex items-center gap-2">
                    <FolderOpen className="w-5 h-5 text-blue-500" />
                    {t('documents.section_download')}
                </h2>

                {templates.length === 0 ? (
                    <div className="card text-center py-10">
                        <FileText className="w-12 h-12 mx-auto text-gray-300 mb-3" />
                        <p className="text-gray-500 text-sm">{t('documents.no_templates')}</p>
                    </div>
                ) : (
                    Object.entries(byCategory).map(([cat, tpls]) => (
                        <div key={cat} className="card p-0 overflow-hidden">
                            <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-100">
                                <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${CATEGORY_COLORS[cat as DocumentTemplateCategory]}`}>
                                    {t(`documents.cat_${cat}`)}
                                </span>
                            </div>
                            <div className="divide-y divide-gray-50">
                                {tpls.map(tpl => (
                                    <div key={tpl.id} className="flex items-center gap-3 px-4 py-3">
                                        <FileText className="w-5 h-5 text-gray-400 flex-shrink-0" />
                                        <div className="flex-1 min-w-0">
                                            <p className="font-medium text-gray-900 text-sm truncate">{tpl.name}</p>
                                            {tpl.description && (
                                                <p className="text-xs text-gray-500 truncate">{tpl.description}</p>
                                            )}
                                            {tpl.file_size && (
                                                <p className="text-xs text-gray-400">{formatSize(tpl.file_size)}</p>
                                            )}
                                        </div>
                                        <button
                                            onClick={() => handleDownload(tpl)}
                                            className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors flex-shrink-0"
                                        >
                                            <Download className="w-3.5 h-3.5" />
                                            {t('documents.download')}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))
                )}
            </div>

            {/* ── Sección B: Documentos enviados ── */}
            <div className="space-y-3">
                <div className="flex items-center justify-between">
                    <h2 className="font-semibold text-gray-800 flex items-center gap-2">
                        <Inbox className="w-5 h-5 text-green-500" />
                        {t('documents.section_submitted')}
                    </h2>
                    <button
                        onClick={() => setShowUpload(v => !v)}
                        className="btn-primary flex items-center gap-2 text-sm"
                    >
                        <Upload className="w-4 h-4" />
                        {t('documents.upload_signed')}
                    </button>
                </div>

                {/* Formulario de subida */}
                {showUpload && (
                    <div className="card border-green-200 bg-green-50/30">
                        <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                            <Upload className="w-4 h-4 text-green-600" />
                            {t('documents.upload_signed')}
                        </h3>

                        <form onSubmit={handleUploadSubmit} className="space-y-4">
                            {/* Selección de archivo */}
                            <div
                                className="border-2 border-dashed border-gray-300 rounded-xl p-5 text-center cursor-pointer hover:border-green-400 hover:bg-green-50 transition-colors"
                                onClick={() => fileRef.current?.click()}
                            >
                                {upload.file ? (
                                    <div className="flex items-center justify-center gap-3">
                                        <FileCheck className="w-7 h-7 text-green-500" />
                                        <div className="text-left">
                                            <p className="font-medium text-gray-900 text-sm">{upload.file.name}</p>
                                            <p className="text-xs text-gray-500">{formatSize(upload.file.size)}</p>
                                        </div>
                                    </div>
                                ) : (
                                    <>
                                        <File className="w-9 h-9 text-gray-300 mx-auto mb-2" />
                                        <p className="text-sm text-gray-600">{t('documents.drop_hint')}</p>
                                        <p className="text-xs text-gray-400 mt-1">{t('documents.drop_types')}</p>
                                    </>
                                )}
                            </div>
                            <input ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="hidden" onChange={handleFileChange} />

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {/* Relacionar con plantilla (opcional) */}
                                <div>
                                    <label className="label">
                                        {t('documents.relates_to')} <span className="text-gray-400 font-normal">({t('common.optional')})</span>
                                    </label>
                                    <select
                                        className="input"
                                        value={upload.templateId}
                                        onChange={e => setUpload(prev => ({ ...prev, templateId: e.target.value }))}
                                    >
                                        <option value="">{t('documents.relates_to_placeholder')}</option>
                                        {templates.map(tpl => (
                                            <option key={tpl.id} value={tpl.id}>{tpl.name}</option>
                                        ))}
                                    </select>
                                </div>

                                {/* Relacionar con hijo (opcional, si hay más de uno) */}
                                {children.length > 1 && (
                                    <div>
                                        <label className="label">
                                            {t('documents.for_child')} <span className="text-gray-400 font-normal">({t('common.optional')})</span>
                                        </label>
                                        <select
                                            className="input"
                                            value={upload.childId}
                                            onChange={e => setUpload(prev => ({ ...prev, childId: e.target.value }))}
                                        >
                                            <option value="">{t('documents.for_child_all')}</option>
                                            {children.map(c => (
                                                <option key={c.id} value={c.id}>{c.first_name} {c.last_name}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                            </div>

                            {upload.error && (
                                <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                                    {upload.error}
                                </div>
                            )}

                            {upload.uploading && (
                                <div className="space-y-1">
                                    <div className="flex justify-between text-xs text-gray-500">
                                        <span>{t('documents.uploading')}</span>
                                        <span>{upload.progress}%</span>
                                    </div>
                                    <div className="w-full bg-gray-200 rounded-full h-2">
                                        <div className="bg-green-500 h-2 rounded-full transition-all duration-300" style={{ width: `${upload.progress}%` }} />
                                    </div>
                                </div>
                            )}

                            <div className="flex gap-3 justify-end">
                                <button type="button" onClick={() => { setShowUpload(false); setUpload(EMPTY_UPLOAD); }} className="btn-secondary">
                                    {t('common.cancel')}
                                </button>
                                <button
                                    type="submit"
                                    disabled={upload.uploading || !upload.file}
                                    className="btn-primary flex items-center gap-2 disabled:opacity-50"
                                >
                                    {upload.uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                                    {upload.uploading ? t('documents.uploading') : t('documents.upload_btn')}
                                </button>
                            </div>
                        </form>
                    </div>
                )}

                {/* Lista de documentos enviados */}
                {submitted.length === 0 && !showUpload ? (
                    <div className="card text-center py-10">
                        <Inbox className="w-12 h-12 mx-auto text-gray-300 mb-3" />
                        <p className="text-gray-500 text-sm">{t('documents.no_submitted')}</p>
                    </div>
                ) : submitted.length > 0 ? (
                    <div className="card p-0 overflow-hidden">
                        <div className="divide-y divide-gray-100">
                            {submitted.map(doc => {
                                const cfg = STATUS_CONFIG[doc.status];
                                const StatusIcon = cfg.icon;
                                return (
                                    <div key={doc.id} className="flex items-center gap-3 px-4 py-3">
                                        <FileText className="w-5 h-5 text-gray-400 flex-shrink-0" />
                                        <div className="flex-1 min-w-0">
                                            <p className="font-medium text-gray-900 text-sm truncate">{doc.file_name}</p>
                                            <div className="flex items-center gap-2 flex-wrap mt-0.5">
                                                {doc.template_name && (
                                                    <span className="text-xs text-gray-500">{doc.template_name}</span>
                                                )}
                                                <span className="text-xs text-gray-400">
                                                    {new Date(doc.created_at).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}
                                                </span>
                                                <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.color}`}>
                                                    <StatusIcon className="w-3 h-3" />
                                                    {t(`documents.status_${doc.status}`)}
                                                </span>
                                            </div>
                                            {doc.admin_notes && (
                                                <p className="text-xs text-blue-600 mt-0.5 italic">{doc.admin_notes}</p>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-1 flex-shrink-0">
                                            <button
                                                onClick={() => handleViewSubmitted(doc)}
                                                className="p-1.5 text-gray-400 hover:text-blue-600 rounded"
                                                title={t('documents.preview')}
                                            >
                                                <Eye className="w-4 h-4" />
                                            </button>
                                            {doc.status === 'pending' && (
                                                <button
                                                    onClick={() => handleDeleteSubmitted(doc)}
                                                    disabled={deletingId === doc.id}
                                                    className="p-1.5 text-gray-400 hover:text-red-600 rounded disabled:opacity-50"
                                                    title={t('common.delete')}
                                                >
                                                    {deletingId === doc.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ) : null}
            </div>
        </div>
    );
}
