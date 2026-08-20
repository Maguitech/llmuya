import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { Mail, Lock, AlertCircle, Eye, EyeOff, Heart, ClipboardCheck } from 'lucide-react';
import heroImg from '../../assets/brand/llumya-hero.jpeg';

export function LoginPage() {
    const { t } = useTranslation();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [enrollOpen, setEnrollOpen] = useState(false);

    const { signIn } = useAuth();
    const navigate = useNavigate();

    // El enlace de inscripción solo se muestra si hay oferta publicada.
    useEffect(() => {
        let cancelled = false;
        supabase
            .from('public_offering')
            .select('group_id')
            .limit(1)
            .then(({ data }) => {
                if (!cancelled && data && data.length > 0) setEnrollOpen(true);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setIsLoading(true);

        try {
            const { error } = await signIn(email, password);

            if (error) {
                setError(error.message || t('auth.error_login'));
            } else {
                // La raíz es la landing pública; la gestión vive en /app.
                navigate('/app');
            }
        } catch {
            setError(t('auth.error_unexpected'));
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex">
            {/* Left panel: branding */}
            <div
                className="hidden lg:flex lg:w-1/2 flex-col items-center justify-center relative overflow-hidden p-12"
                style={{ backgroundColor: 'var(--llumya-cream)' }}
            >
                <img
                    src={heroImg}
                    alt="Llumya - On cada infant descobreix la seva llum"
                    className="w-full max-w-xl object-contain"
                />
            </div>

            {/* Right panel: login form */}
            <div className="w-full lg:w-1/2 flex flex-col items-center justify-center bg-gray-50 p-8">
                {/* Logo visible only on mobile */}
                <div className="lg:hidden mb-8">
                    <img
                        src={heroImg}
                        alt="Llumya"
                        className="h-32 w-auto object-contain"
                    />
                </div>

                <div className="w-full max-w-sm">
                    <div className="bg-white rounded-2xl shadow-xl p-8">
                        <h2 className="text-2xl font-bold text-gray-900 mb-2">{t('auth.title')}</h2>
                        <p className="text-sm text-gray-500 mb-6">{t('auth.welcome_back')}</p>

                        {error && (
                            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-red-700">
                                <AlertCircle className="w-5 h-5 flex-shrink-0" />
                                <span className="text-sm">{error}</span>
                            </div>
                        )}

                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div>
                                <label className="label">{t('auth.email')}</label>
                                <div className="relative">
                                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                                    <input
                                        type="email"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        className="input pl-10"
                                        placeholder={t('auth.email_placeholder')}
                                        required
                                        autoFocus
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="label">{t('auth.password')}</label>
                                <div className="relative">
                                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                                    <input
                                        type={showPassword ? 'text' : 'password'}
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        className="input pl-10 pr-10"
                                        placeholder="••••••••"
                                        required
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                                    >
                                        {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                                    </button>
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={isLoading}
                                className="btn-primary w-full py-3 text-base"
                            >
                                {isLoading ? (
                                    <span className="flex items-center justify-center gap-2">
                                        <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                        </svg>
                                        {t('auth.submitting')}
                                    </span>
                                ) : (
                                    t('auth.submit')
                                )}
                            </button>
                        </form>

                        {enrollOpen && (
                            <p className="text-center text-sm text-gray-500 mt-5 pt-4 border-t border-gray-100">
                                {t('auth.enroll_prompt', { defaultValue: '¿Quieres inscribir a tus hijos/as?' })}{' '}
                                <Link to="/inscripcion" className="font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1">
                                    <ClipboardCheck className="w-4 h-4" />
                                    {t('auth.enroll_link', { defaultValue: 'Inscríbete aquí' })}
                                </Link>
                            </p>
                        )}
                    </div>

                    <p className="text-center text-gray-400 text-xs mt-6">
                        {t('auth.footer')}
                    </p>
                    <p className="text-center text-gray-400 text-xs mt-2 flex items-center justify-center gap-1">
                        Powered by
                        <a
                            href="https://maguitech.com?utm_source=llumya&utm_medium=footer&utm_campaign=powered_by"
                            target="_blank"
                            rel="noopener"
                            className="font-medium text-blue-500 hover:text-blue-600 transition-colors"
                        >
                            Maguitech
                        </a>
                        <Heart className="w-3 h-3 text-red-400 fill-red-400" />
                    </p>
                </div>
            </div>
        </div>
    );
}

