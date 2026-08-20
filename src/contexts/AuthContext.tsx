import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import type { User, UserRole } from '../types';

interface AuthContextType {
    user: User | null;
    loading: boolean;
    sessionReady: boolean;
    signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
    signOut: () => Promise<void>;
    isAdmin: boolean;
    isMonitor: boolean;
    isParent: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Fetch profile from DB with 5s timeout - never hangs
async function loadUserProfile(userId: string): Promise<User | null> {
    try {
        const timeoutPromise = new Promise<{ data: null; error: { message: string } }>((resolve) =>
            setTimeout(() => resolve({ data: null, error: { message: 'timeout' } }), 5000)
        );

        const { data, error } = await Promise.race([
            Promise.resolve(supabase.from('profiles').select('*').eq('id', userId).single()),
            timeoutPromise,
        ]);

        if (error || !data) return null;

        return {
            id: data.id,
            email: data.email || '',
            role: data.role as UserRole,
            full_name: data.full_name,
            first_name: data.first_name,
            last_name: data.last_name,
            phone: data.phone,
            avatar_url: data.avatar_url,
            organization_id: data.organization_id,
            is_active: data.is_active,
            created_at: data.created_at,
        };
    } catch {
        return null;
    }
}

// Build a minimal user from Supabase auth data when profile doesn't exist yet
function buildFallbackUser(id: string, email: string): User {
    return {
        id,
        email,
        role: 'parent',
        full_name: email.split('@')[0] || 'Usuario',
        is_active: true,
        created_at: new Date().toISOString(),
    };
}

export function AuthProvider({ children }: { children: ReactNode }) {
    // Initialize user from localStorage synchronously to avoid flash
    const [user, setUser] = useState<User | null>(() => {
        const cached = localStorage.getItem('llumya_user');
        if (cached) {
            try { return JSON.parse(cached); } catch { return null; }
        }
        return null;
    });
    // If we have a cached user, skip the loading spinner entirely.
    // The dashboard renders immediately with cached data; Supabase refreshes it in the background.
    const [loading, setLoading] = useState(() => !localStorage.getItem('llumya_user'));
    // sessionReady becomes true after the first onAuthStateChange fires.
    // Data-fetching pages should wait for this before querying Supabase.
    const [sessionReady, setSessionReady] = useState(false);

    useEffect(() => {
        let mounted = true;

        // Safety timeout: if Supabase is unreachable/paused, stop loading
        const timeoutId = setTimeout(() => {
            if (mounted) {
                setSessionReady(true);
                setLoading(false);
            }
        }, 5000);

        // onAuthStateChange is the SINGLE source of truth for auth state.
        // It fires INITIAL_SESSION on setup, then SIGNED_IN / SIGNED_OUT / TOKEN_REFRESHED.
        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
            if (!mounted) return;

            if (session?.user) {
                const profile = await loadUserProfile(session.user.id);
                if (!mounted) return;

                if (profile) {
                    // Profile loaded OK - use it
                    setUser(profile);
                    localStorage.setItem('llumya_user', JSON.stringify(profile));
                } else {
                    // Profile load failed (timeout / RLS error).
                    // Prefer cached user over fallback to avoid downgrading role.
                    const cached = localStorage.getItem('llumya_user');
                    if (cached) {
                        try {
                            const cachedUser = JSON.parse(cached) as User;
                            if (cachedUser.id === session.user.id) {
                                // Same user - keep existing role, don't degrade to 'parent'
                                setUser(cachedUser);
                                clearTimeout(timeoutId);
                                setSessionReady(true);
                                setLoading(false);
                                return;
                            }
                        } catch { /* invalid cache, fall through */ }
                    }
                    // No valid cache for this user - use minimal fallback
                    const userData = buildFallbackUser(session.user.id, session.user.email || '');
                    setUser(userData);
                    localStorage.setItem('llumya_user', JSON.stringify(userData));
                }
            } else {
                setUser(null);
                localStorage.removeItem('llumya_user');
            }
            // Clear timeout only AFTER all work is done (never before)
            clearTimeout(timeoutId);
            setSessionReady(true);
            setLoading(false);
        });

        return () => {
            mounted = false;
            clearTimeout(timeoutId);
            subscription.unsubscribe();
        };
    }, []);

    const signIn = async (email: string, password: string): Promise<{ error: Error | null }> => {
        setLoading(true);

        try {
            // Wrap the entire login flow (auth + profile) in a single 12s timeout
            const result = await Promise.race([
                (async () => {
                    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
                    if (error) return { error: new Error(error.message) };

                    if (data.user) {
                        // loadUserProfile has its own 5s timeout, so it won't hang
                        const profile = await loadUserProfile(data.user.id);
                        if (profile) {
                            setUser(profile);
                            localStorage.setItem('llumya_user', JSON.stringify(profile));
                        } else {
                            // Profile failed - don't overwrite a valid cached user with wrong role
                            const cached = localStorage.getItem('llumya_user');
                            let resolvedUser: User | null = null;
                            if (cached) {
                                try {
                                    const c = JSON.parse(cached) as User;
                                    if (c.id === data.user.id) resolvedUser = c;
                                } catch { /* ignore */ }
                            }
                            const userData = resolvedUser || buildFallbackUser(data.user.id, data.user.email || '');
                            setUser(userData);
                            localStorage.setItem('llumya_user', JSON.stringify(userData));
                        }
                    }

                    return { error: null };
                })(),
                new Promise<{ error: Error }>((resolve) =>
                    setTimeout(() => resolve({ error: new Error('Tiempo de espera agotado. Verifica tu conexión a internet.') }), 12000)
                ),
            ]);

            setLoading(false);
            return result;
        } catch (err) {
            setLoading(false);
            return { error: err instanceof Error ? err : new Error('Error inesperado') };
        }
    };

    const signOut = async () => {
        setUser(null);
        localStorage.removeItem('llumya_user');
        try {
            await supabase.auth.signOut();
        } catch {
            // Ignore - onAuthStateChange will confirm the sign out
        }
    };

    const isAdmin = user?.role === 'admin' || user?.role === 'super_admin' || user?.role === 'coordinator';
    const isMonitor = user?.role === 'monitor' || isAdmin;
    const isParent = user?.role === 'parent';

    return (
        <AuthContext.Provider value={{
            user,
            loading,
            sessionReady,
            signIn,
            signOut,
            isAdmin,
            isMonitor,
            isParent,
        }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}

