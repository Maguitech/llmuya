import { create } from 'zustand';
import { AlertTriangle, CheckCircle, XCircle, Info, X } from 'lucide-react';

// ─── Store ───────────────────────────────────────────────────────────────────

interface ConfirmOptions {
    title: string;
    message?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    /** 'danger' shows a red confirm button (destructive actions). */
    tone?: 'danger' | 'primary';
}

interface ToastItem {
    id: number;
    type: 'success' | 'error' | 'info';
    message: string;
}

interface FeedbackState {
    confirmState: (ConfirmOptions & { resolve: (ok: boolean) => void }) | null;
    toasts: ToastItem[];
    confirm: (opts: ConfirmOptions) => Promise<boolean>;
    closeConfirm: (ok: boolean) => void;
    toast: (type: ToastItem['type'], message: string) => void;
    dismissToast: (id: number) => void;
}

let toastSeq = 0;

export const useFeedback = create<FeedbackState>((set, get) => ({
    confirmState: null,
    toasts: [],
    confirm: (opts) =>
        new Promise<boolean>((resolve) => {
            set({ confirmState: { ...opts, resolve } });
        }),
    closeConfirm: (ok) => {
        get().confirmState?.resolve(ok);
        set({ confirmState: null });
    },
    toast: (type, message) => {
        const id = ++toastSeq;
        set(s => ({ toasts: [...s.toasts, { id, type, message }] }));
        setTimeout(() => get().dismissToast(id), 4000);
    },
    dismissToast: (id) => set(s => ({ toasts: s.toasts.filter(t => t.id !== id) })),
}));

/** Imperative helpers usable outside components. */
export const confirmDialog = (opts: ConfirmOptions) => useFeedback.getState().confirm(opts);
export const toast = {
    success: (m: string) => useFeedback.getState().toast('success', m),
    error: (m: string) => useFeedback.getState().toast('error', m),
    info: (m: string) => useFeedback.getState().toast('info', m),
};

// ─── Host component (render once, in MainLayout) ─────────────────────────────

const TOAST_STYLES: Record<ToastItem['type'], { cls: string; icon: React.ReactNode }> = {
    success: { cls: 'bg-green-600 text-white', icon: <CheckCircle className="w-4 h-4" /> },
    error: { cls: 'bg-red-600 text-white', icon: <XCircle className="w-4 h-4" /> },
    info: { cls: 'bg-gray-900 text-white', icon: <Info className="w-4 h-4" /> },
};

export function FeedbackHost() {
    const { confirmState, closeConfirm, toasts, dismissToast } = useFeedback();

    return (
        <>
            {/* Confirm dialog */}
            {confirmState && (
                <div
                    className="fixed inset-0 z-[80] bg-black/40 flex items-center justify-center p-4 animate-fadeIn"
                    onClick={() => closeConfirm(false)}
                >
                    <div
                        className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-5"
                        onClick={e => e.stopPropagation()}
                        role="alertdialog"
                        aria-modal="true"
                        aria-label={confirmState.title}
                    >
                        <div className="flex items-start gap-3">
                            <div className={`p-2 rounded-full flex-shrink-0 ${confirmState.tone === 'danger' ? 'bg-red-100' : 'bg-blue-100'}`}>
                                <AlertTriangle className={`w-5 h-5 ${confirmState.tone === 'danger' ? 'text-red-600' : 'text-blue-600'}`} />
                            </div>
                            <div className="min-w-0">
                                <h3 className="font-semibold text-gray-900">{confirmState.title}</h3>
                                {confirmState.message && (
                                    <p className="text-sm text-gray-600 mt-1">{confirmState.message}</p>
                                )}
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 mt-5">
                            <button onClick={() => closeConfirm(false)} className="btn-secondary text-sm py-2">
                                {confirmState.cancelLabel ?? 'Cancelar'}
                            </button>
                            <button
                                onClick={() => closeConfirm(true)}
                                autoFocus
                                className={`text-sm py-2 px-4 rounded-lg font-medium text-white transition-colors ${
                                    confirmState.tone === 'danger'
                                        ? 'bg-red-600 hover:bg-red-700'
                                        : 'bg-blue-600 hover:bg-blue-700'
                                }`}
                            >
                                {confirmState.confirmLabel ?? 'Aceptar'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Toasts */}
            {toasts.length > 0 && (
                <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[90] space-y-2 w-full max-w-sm px-4">
                    {toasts.map(t => (
                        <div
                            key={t.id}
                            className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg text-sm font-medium animate-fadeIn ${TOAST_STYLES[t.type].cls}`}
                            role="status"
                        >
                            {TOAST_STYLES[t.type].icon}
                            <span className="flex-1">{t.message}</span>
                            <button onClick={() => dismissToast(t.id)} className="opacity-70 hover:opacity-100" aria-label="Cerrar aviso">
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </>
    );
}
