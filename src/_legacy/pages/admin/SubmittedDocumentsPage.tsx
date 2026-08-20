import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import {
    Inbox, Eye, Check, X, Clock, MessageSquare,
    Loader2, AlertCircle, Download, ChevronDown, ChevronUp,
} from 'lucide-react';
import type { SubmittedDocument, SubmittedDocumentStatus } from '../../types';

interface SubmittedDocumentRow extends SubmittedDocument {
    family_name?: string;
    child_name?: string;
    template_name?: string;
}

const STATUS_CONFIG: Record<SubmittedDocumentStatus, { label: string; color: string; icon: typeof Check }> = {
    pending:  { label: 'documents.status_pending',  color: 'bg-amber-100 text-amber-700',  icon: Clock },
    reviewed: { label: 'documents.status_reviewed', color: 'bg-blue-100 text-blue-700',    icon: Eye },
    approved: { label: 'documents.status_approved', color: 'bg-green-100 text-green-700',  icon: Check },
    rejected: { label: 'documents.status_rejected', color: 'bg-red-100 text-red-700',      icon: X },
};

const FILTER_OPTIONS: SubmittedDocumentStatus[] = ['pending', 'reviewed', 'approved', 'rejected'];

export function SubmittedDocumentsPage() {
    const { t, i18n } = useTranslation();
    const { user } = useAuth();
    const locale = i18n.language === 'ca' ? 'ca-ES' : 'es-ES';

    const [docs, setDocs] = useState<SubmittedDocumentRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [filterStatus, setFilterStatus] = useState<SubmittedDocumentStatus | 'all'>('all');
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [notesMap, setNotesMap] = useState<Record<string, string>>({});
    const [savingId, setSavingId] = useState<string | null>(null);

    useEffect(() => {
        if (!user?.organization_id) return;
        load();
    }, [user?.organization_id]);

    const load = async () => {
        setLoading(true);
        const { data: rawDocs } = await supabase
            .from('submitted_documents')
            .select('*')
            .eq('organization_id', user!.organization_id!)
            .order('created_at', { ascending: false });

        if (!rawDocs || rawDocs.length === 0) { setDocs([]); setLoading(false); return; }

        const familyIds = [...new Set(rawDocs.filter(d => d.family_id).map(d => d.family_id!))];
        const childIds  = [...new Set(rawDocs.filter(d => d.child_id).map(d => d.child_id!))];
        const tplIds    = [...new Set(rawDocs.filter(d => d.template_id).map(d => d.template_id!))];

        const [famRes, childRes, tplRes] = await Promise.all([
            familyIds.length > 0 ? supabase.from('families').select('id, primary_contact_name').in('id', familyIds) : { data: [] },
            childIds.length  > 0 ? supabase.from('children').select('id, first_name, last_name').in('id', childIds)  : { data: [] },
            tplIds.length    > 0 ? supabase.from('document_templates').select('id, name').in('id', tplIds)           : { data: [] },
        ]);

        const famMap:  Record<string, string> = Object.fromEntries((famRes.data ?? []).map((f: { id: string; primary_contact_name: string }) => [f.id, f.primary_contact_name]));
        const childMap:Record<string, string> = Object.fromEntries((childRes.data ?? []).map((c: { id: string; first_name: string; last_name: string }) => [c.id, `${c.first_name} ${c.last_name}`]));
        const tplMap:  Record<string, string> = Object.fromEntries((tplRes.data ?? []).map((t: { id: string; name: string }) => [t.id, t.name]));

        setDocs(rawDocs.map(d => ({
            ...d,
            family_name:   d.family_id   ? famMap[d.family_id]   : undefined,
            child_name:    d.child_id    ? childMap[d.child_id]  : undefined,
            template_name: d.template_id ? tplMap[d.template_id] : undefined,
        })));
        setLoading(false);
    };

    const handleStatusChange = async (doc: SubmittedDocumentRow, status: SubmittedDocumentStatus) => {
        setSavingId(doc.id);
        const notes = notesMap[doc.id] ?? doc.admin_notes ?? '';
        const { error } = await supabase
            .from('submitted_documents')
            .update({
                status,
                admin_notes: notes || null,
                reviewed_by: user!.id,
                reviewed_at: new Date().toISOString(),
            })
            .eq('id', doc.id);

        if (!error) {
            setDocs(prev => prev.map(d => d.id === doc.id
                ? { ...d, status, admin_notes: notes || undefined, reviewed_by: user!.id, reviewed_at: new Date().toISOString() }
                : d
            ));
            setExpandedId(null);
        }
        setSavingId(null);
    };

    const handlePreview = async (doc: SubmittedDocumentRow) => {
        const { data } = await supabase.storage
            .from('submitted-documents')
            .createSignedUrl(doc.file_path, 60);
        if (data?.signedUrl) window.open(data.signedUrl, '_blank');
    };

    const filtered = filterStatus === 'all' ? docs : docs.filter(d => d.status === filterStatus);
    const pendingCount = docs.filter(d => d.status === 'pending').length;

    return (
        <div className="space-y-6 animate-fadeIn">
            <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                        {t('documents.submitted_title')}
                        {pendingCount > 0 && (
                            <span className="px-2 py-0.5 bg-amber-500 text-white text-sm font-bold rounded-full">{pendingCount}</span>
                        )}
                    </h1>
                    <p className="text-gray-500 text-sm mt-0.5">{t('documents.submitted_subtitle')}</p>
                </div>

                {/* Filtro de estado */}
                <div className="flex gap-2 flex-wrap">
                    <button
                        onClick={() => setFilterStatus('all')}
                        className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${filterStatus === 'all' ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                    >
                        {t('documents.filter_all')} ({docs.length})
                    </button>
                    {FILTER_OPTIONS.map(s => {
                        const cfg = STATUS_CONFIG[s];
                        const Icon = cfg.icon;
                        const count = docs.filter(d => d.status === s).length;
                        return (
                            <button
                                key={s}
                                onClick={() => setFilterStatus(s)}
                                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${filterStatus === s ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                            >
                                <Icon className="w-3.5 h-3.5" />
                                {t(cfg.label)} ({count})
                            </button>
                        );
                    })}
                </div>
            </div>

            {loading ? (
                <div className="flex justify-center py-16">
                    <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
                </div>
            ) : filtered.length === 0 ? (
                <div className="card text-center py-16">
                    <Inbox className="w-16 h-16 mx-auto text-gray-300 mb-4" />
                    <h3 className="text-lg font-semibold text-gray-900 mb-1">{t('documents.submitted_empty_title')}</h3>
                    <p className="text-gray-500 text-sm">{t('documents.submitted_empty_desc')}</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {filtered.map(doc => {
                        const cfg = STATUS_CONFIG[doc.status];
                        const Icon = cfg.icon;
                        const isExpanded = expandedId === doc.id;

                        return (
                            <div key={doc.id} className="card p-0 overflow-hidden">
                                {/* Fila principal */}
                                <div className="flex items-center gap-3 px-4 py-3">
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <p className="font-medium text-gray-900 text-sm">
                                                {doc.family_name ?? t('documents.unknown_family')}
                                                {doc.child_name && <span className="text-gray-500"> · {doc.child_name}</span>}
                                            </p>
                                            <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.color}`}>
                                                <Icon className="w-3 h-3" />
                                                {t(cfg.label)}
                                            </span>
                                        </div>
                                        <p className="text-xs text-gray-500 mt-0.5">
                                            {doc.file_name}
                                            {doc.template_name && <span> · {doc.template_name}</span>}
                                            <span> · {new Date(doc.created_at).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                                        </p>
                                    </div>

                                    <div className="flex items-center gap-1 flex-shrink-0">
                                        <button onClick={() => handlePreview(doc)} className="p-1.5 text-gray-400 hover:text-blue-600 rounded" title={t('documents.preview')}>
                                            <Download className="w-4 h-4" />
                                        </button>
                                        <button
                                            onClick={() => setExpandedId(isExpanded ? null : doc.id)}
                                            className="p-1.5 text-gray-400 hover:text-gray-700 rounded"
                                        >
                                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                        </button>
                                    </div>
                                </div>

                                {/* Panel de revisión expandible */}
                                {isExpanded && (
                                    <div className="border-t border-gray-100 px-4 py-4 bg-gray-50 space-y-3">
                                        <div>
                                            <label className="block text-xs font-semibold text-gray-600 mb-1 flex items-center gap-1">
                                                <MessageSquare className="w-3.5 h-3.5" />
                                                {t('documents.admin_notes')}
                                            </label>
                                            <textarea
                                                rows={2}
                                                className="input resize-none text-sm"
                                                placeholder={t('documents.admin_notes_placeholder')}
                                                value={notesMap[doc.id] ?? doc.admin_notes ?? ''}
                                                onChange={e => setNotesMap(prev => ({ ...prev, [doc.id]: e.target.value }))}
                                            />
                                        </div>

                                        <div className="flex gap-2 flex-wrap">
                                            <button
                                                onClick={() => handleStatusChange(doc, 'approved')}
                                                disabled={savingId === doc.id || doc.status === 'approved'}
                                                className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-lg disabled:opacity-50 transition-colors"
                                            >
                                                {savingId === doc.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                                {t('documents.action_approve')}
                                            </button>
                                            <button
                                                onClick={() => handleStatusChange(doc, 'rejected')}
                                                disabled={savingId === doc.id || doc.status === 'rejected'}
                                                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-sm font-medium rounded-lg disabled:opacity-50 transition-colors"
                                            >
                                                {savingId === doc.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />}
                                                {t('documents.action_reject')}
                                            </button>
                                            <button
                                                onClick={() => handleStatusChange(doc, 'reviewed')}
                                                disabled={savingId === doc.id || doc.status === 'reviewed'}
                                                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg disabled:opacity-50 transition-colors"
                                            >
                                                {savingId === doc.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
                                                {t('documents.action_reviewed')}
                                            </button>
                                        </div>

                                        {doc.admin_notes && (
                                            <div className="flex items-start gap-2 p-2.5 bg-blue-50 rounded-lg border border-blue-100">
                                                <AlertCircle className="w-3.5 h-3.5 text-blue-500 mt-0.5 flex-shrink-0" />
                                                <p className="text-xs text-gray-700">{doc.admin_notes}</p>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
