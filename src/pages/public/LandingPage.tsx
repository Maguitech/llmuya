import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    MapPin,
    Clock,
    Users,
    ArrowRight,
    ArrowLeft,
    Loader2,
    ChevronDown,
    ImageIcon,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import heroImg from '../../assets/brand/llumya-hero.jpeg';
import {
    ACTIVITY_TYPES,
    OFFERED_ACTIVITY_TYPES,
    formatWeekdays,
    formatTimeRange,
    formatPrice,
} from '../../lib/activityTypes';
import type { PublicOffering } from '../../types/public';

/** Dimensiones nativas de public/llumya-hero.mp4. */
const VIDEO_W = 1280;
const VIDEO_H = 720;

/**
 * Filas que se recortan por arriba, sobre las 720 nativas. El máster actual
 * viene limpio, así que no hace falta recortar nada; se deja el mecanismo por
 * si un futuro montaje vuelve a arrastrar interfaz en el borde superior.
 */
const HERO_VIDEO_CROP_TOP = 0;

/**
 * Difuminado de los cuatro bordes del vídeo. Son dos degradados cruzados que
 * se intersecan, de forma que el contorno se funde con el fondo de la página
 * y la costura deja de verse aunque los tonos no coincidan al píxel.
 */
const EDGE_FADE =
    'linear-gradient(to bottom, transparent 0, #000 4%, #000 96%, transparent 100%), ' +
    'linear-gradient(to right, transparent 0, #000 3%, #000 97%, transparent 100%)';

/**
 * Muestra u oculta la tira de los cinco pilares bajo el hero. Está en false
 * porque el propio logotipo ya los enumera y quedaba repetido.
 */
const SHOW_PILLARS = false;

/** Contacto directo para escoles i AMPES que quieran la oferta en su centro. */
const WHATSAPP_NUMBER = '34678192206';
const WHATSAPP_TEXT = encodeURIComponent(
    'Hola! Som una escola/AMPA i ens agradaria informació sobre les activitats extraescolars de Llumya.'
);
const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}?text=${WHATSAPP_TEXT}`;

/**
 * Etapas educativas. Una familia no busca «robòtica», busca qué hay para su
 * hijo de 4 años, así que la primera decisión de la landing es la etapa.
 *
 * Los rangos se solapan a propósito con las edades de las actividades: una
 * actividad de 3 a 12 años aparece en las dos, que es lo correcto.
 */
export type StageKey = 'infantil' | 'primaria';

const STAGES: {
    key: StageKey;
    title: string;
    grades: string;
    text: string;
    ageMin: number;
    ageMax: number;
    color: string;
}[] = [
    {
        key: 'infantil',
        title: 'Infantil',
        grades: 'P3 · P4 · P5',
        text: 'Activitats de descoberta per als més menuts, amb grups reduïts i molt de joc.',
        ageMin: 3,
        ageMax: 5,
        color: '#f5b83d',
    },
    {
        key: 'primaria',
        title: 'Primària',
        grades: '1r a 6è',
        text: 'Esport, idiomes, tecnologia i art per acompanyar-los tot el curs.',
        ageMin: 6,
        ageMax: 12,
        color: '#3aa8a0',
    },
];

/** Una actividad pertenece a la etapa si sus edades se solapan con ella. */
function matchesStage(o: PublicOffering, stage: StageKey): boolean {
    const s = STAGES.find((x) => x.key === stage)!;
    const min = o.age_min ?? 0;
    const max = o.age_max ?? 99;
    return min <= s.ageMax && max >= s.ageMin;
}

/** Los cinco pilares tal como aparecen en el logotipo. */
const PILLARS: { type: (typeof OFFERED_ACTIVITY_TYPES)[number]; title: string; text: string }[] = [
    {
        type: 'extraescolar',
        title: 'Extraescolars',
        text: 'Activitats setmanals durant tot el curs: esport, idiomes, tecnologia i art.',
    },
    {
        type: 'animacion',
        title: 'Animacions',
        text: 'Animació de festes majors, aniversaris i celebracions.',
    },
    {
        type: 'evento',
        title: 'Esdeveniments',
        text: 'Jornades, mostres i esdeveniments per a escoles i AMPES.',
    },
    {
        type: 'casal',
        title: 'Casals i colònies',
        text: 'Casals de Nadal, Setmana Santa i estiu, amb sortides i colònies.',
    },
    {
        type: 'taller',
        title: 'Tallers i joc',
        text: 'Tallers monogràfics i ludoteca per descobrir jugant.',
    },
];

/**
 * Landing pública. Lee la oferta del curso actual de la vista
 * `public_offering`, que solo expone lo publicado.
 */
export function LandingPage() {
    const [offering, setOffering] = useState<PublicOffering[]>([]);
    const [loading, setLoading] = useState(true);
    const [centerFilter, setCenterFilter] = useState<string>('all');
    /** Etapa elegida. null = aún no ha escogido y ve las dos tarjetas. */
    const [stage, setStage] = useState<StageKey | null>(null);

    /** Quien pide menos animación ve la imagen fija en vez del vídeo. */
    const [reducedMotion, setReducedMotion] = useState(
        () =>
            typeof window !== 'undefined' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );

    useEffect(() => {
        const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
        const onChange = () => setReducedMotion(mq.matches);
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
    }, []);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            const { data } = await supabase
                .from('public_offering')
                .select('*')
                .order('center_name')
                .order('activity_name');
            if (!cancelled) {
                setOffering((data ?? []) as PublicOffering[]);
                setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    const centers = useMemo(() => {
        const map = new Map<string, { id: string; name: string; city: string | null }>();
        for (const o of offering) {
            map.set(o.center_id, { id: o.center_id, name: o.center_name, city: o.center_city });
        }
        return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
    }, [offering]);

    /**
     * La oferta se presenta por centro: una familia entra buscando su escuela,
     * no una actividad suelta. Dentro de cada centro van sus grupos.
     */
    const byCenter = useMemo(() => {
        const map = new Map<string, { center: (typeof centers)[number]; groups: PublicOffering[] }>();
        for (const o of offering) {
            if (centerFilter !== 'all' && o.center_id !== centerFilter) continue;
            if (stage && !matchesStage(o, stage)) continue;
            const entry = map.get(o.center_id) ?? {
                center: { id: o.center_id, name: o.center_name, city: o.center_city },
                groups: [],
            };
            entry.groups.push(o);
            map.set(o.center_id, entry);
        }
        return [...map.values()]
            .map((e) => ({
                ...e,
                groups: e.groups.sort(
                    (a, b) =>
                        a.activity_type.localeCompare(b.activity_type) ||
                        a.activity_name.localeCompare(b.activity_name, 'ca')
                ),
            }))
            .sort((a, b) => a.center.name.localeCompare(b.center.name, 'ca'));
    }, [offering, centerFilter, centers, stage]);

    const courseName = offering[0]?.course_name;

    return (
        <div className="min-h-screen" style={{ backgroundColor: 'var(--llumya-cream)' }}>
            {/* ── Hero ──────────────────────────────────────────────────────
                Ocupa la altura real del viewport (dvh, no vh, para que la barra
                del navegador móvil no lo recorte) y reparte el espacio con
                flex: la imagen crece hasta llenar lo que sobra y los botones
                quedan siempre anclados abajo, visibles sin hacer scroll.
                ────────────────────────────────────────────────────────────── */}
            <header className="min-h-[100dvh] flex flex-col items-center px-4 sm:px-6 pt-6 pb-8 sm:pb-10">
                <div className="flex-1 w-full flex items-center justify-center min-h-0">
                    {reducedMotion ? (
                        <img
                            src={heroImg}
                            alt="Llumya — On cada infant descobreix la seva llum"
                            className="w-full max-w-4xl max-h-full object-contain"
                        />
                    ) : (
                        /* El máster trae restos de la interfaz de grabación en
                           la franja superior, así que se recorta por CSS: la
                           ventana deja fuera las primeras filas y el vídeo se
                           desplaza hacia arriba dentro de ella. Se hace aquí y
                           no recodificando para no perder calidad; ajustar
                           HERO_VIDEO_CROP_TOP si hiciera falta más o menos. */
                        <div
                            className="w-full max-w-4xl max-h-full overflow-hidden relative"
                            style={{ aspectRatio: `${VIDEO_W} / ${VIDEO_H - HERO_VIDEO_CROP_TOP}` }}
                        >
                            <video
                                src="/llumya-hero.mp4"
                                poster={heroImg}
                                autoPlay
                                muted
                                playsInline
                                preload="auto"
                                aria-label="Llumya — On cada infant descobreix la seva llum"
                                className="absolute inset-x-0 w-full"
                                style={{
                                    top: `${(-HERO_VIDEO_CROP_TOP / (VIDEO_H - HERO_VIDEO_CROP_TOP)) * 100}%`,
                                    // Bordes difuminados hacia el fondo. El
                                    // navegador pinta el vídeo con un tono algo
                                    // distinto al del fichero (rango limitado
                                    // expandido a completo), así que igualar el
                                    // color exacto no basta; con el fundido la
                                    // costura desaparece sea cual sea la
                                    // diferencia. Si el navegador no soporta
                                    // máscaras, simplemente no se aplica.
                                    maskImage: EDGE_FADE,
                                    WebkitMaskImage: EDGE_FADE,
                                    maskComposite: 'intersect',
                                    WebkitMaskComposite: 'source-in',
                                }}
                            />
                        </div>
                    )}
                </div>

                <div className="w-full max-w-md sm:max-w-none shrink-0 flex flex-col sm:flex-row gap-3 sm:justify-center mt-6 sm:mt-8">
                    <Link
                        to="/inscripcio"
                        className="btn-primary text-base px-6 py-3.5 text-center"
                    >
                        Inscriure el meu infant
                    </Link>
                    <a
                        href="#oferta"
                        className="btn-secondary text-base px-6 py-3.5 text-center"
                    >
                        Veure l'oferta
                    </a>
                </div>

                <a
                    href="#oferta"
                    aria-label="Anar a l'oferta"
                    className="shrink-0 mt-6 text-gray-400 hover:text-gray-600 transition-colors animate-bounce"
                >
                    <ChevronDown className="w-6 h-6" />
                </a>
            </header>

            {/* ── Pilares ──────────────────────────────────────────────────────
                Ocultos a petición: el logotipo del hero ya nombra los cinco
                pilares, así que repetirlos justo debajo era redundante. El
                bloque se conserva para poder recuperarlo con SHOW_PILLARS.
                Nota: en las páginas SEO estáticas sí se mantiene, porque ahí
                ese texto es contenido indexable que aporta.
                ────────────────────────────────────────────────────────────── */}
            {SHOW_PILLARS && (
            <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-14">
                <div className="grid gap-4 sm:gap-5 sm:grid-cols-2 lg:grid-cols-5">
                    {PILLARS.map((p) => {
                        const meta = ACTIVITY_TYPES[p.type];
                        return (
                            <article
                                key={p.type}
                                className="bg-white rounded-xl p-5 border-t-4 shadow-sm"
                                style={{ borderTopColor: meta.color }}
                            >
                                <h2
                                    className="font-semibold mb-2"
                                    style={{ color: 'var(--llumya-navy)' }}
                                >
                                    {p.title}
                                </h2>
                                <p className="text-sm text-gray-600 leading-relaxed">{p.text}</p>
                            </article>
                        );
                    })}
                </div>
            </section>
            )}

            {/* ── Oferta ───────────────────────────────────────────────────── */}
            <section id="oferta" className="max-w-6xl mx-auto px-4 sm:px-6 pb-16 sm:pb-20 scroll-mt-4">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
                    <div>
                        <h2
                            className="text-xl sm:text-2xl font-bold"
                            style={{ color: 'var(--llumya-navy)' }}
                        >
                            {stage
                                ? STAGES.find((s) => s.key === stage)!.title
                                : `Oferta ${courseName ?? 'del curs'}`}
                        </h2>
                        <p className="text-sm text-gray-500 mt-1">
                            {stage
                                ? `${byCenter.reduce((n, c) => n + c.groups.length, 0)} activitats en ${byCenter.length} centre${byCenter.length === 1 ? '' : 's'}`
                                : "Trieu l'etapa del vostre infant"}
                        </p>
                    </div>

                    {/* El filtro de centro solo tiene sentido una vez elegida etapa */}
                    {stage && centers.length > 1 && (
                        <select
                            className="input bg-white sm:w-auto"
                            value={centerFilter}
                            onChange={(e) => setCenterFilter(e.target.value)}
                        >
                            <option value="all">Tots els centres</option>
                            {centers.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                    )}
                </div>

                {loading ? (
                    <div className="flex justify-center py-16 text-gray-400">
                        <Loader2 className="w-6 h-6 animate-spin" />
                    </div>
                ) : !stage ? (
                    /* ── Paso 1: elegir etapa ───────────────────────────── */
                    <div className="grid gap-5 sm:grid-cols-2">
                        {STAGES.map((s) => {
                            const count = offering.filter((o) => matchesStage(o, s.key)).length;
                            return (
                                <button
                                    key={s.key}
                                    onClick={() => setStage(s.key)}
                                    className="group bg-white rounded-2xl p-7 sm:p-10 shadow-sm text-left transition-all hover:shadow-lg hover:-translate-y-0.5 border-t-8"
                                    style={{ borderTopColor: s.color }}
                                >
                                    <h3
                                        className="text-2xl sm:text-3xl font-bold"
                                        style={{ color: 'var(--llumya-navy)' }}
                                    >
                                        {s.title}
                                    </h3>
                                    <p className="text-sm font-medium mt-1" style={{ color: s.color }}>
                                        {s.grades}
                                    </p>
                                    <p className="text-gray-600 leading-relaxed mt-4">{s.text}</p>
                                    <span
                                        className="inline-flex items-center gap-2 mt-6 font-semibold group-hover:gap-3 transition-all"
                                        style={{ color: 'var(--llumya-navy)' }}
                                    >
                                        Veure {count} activitat{count === 1 ? '' : 's'}
                                        <ArrowRight className="w-4 h-4" />
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                ) : (
                    /* ── Paso 2: actividades de la etapa, por centro ─────── */
                    <>
                        <button
                            onClick={() => {
                                setStage(null);
                                setCenterFilter('all');
                            }}
                            className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 mb-6"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            Canviar d'etapa
                        </button>

                        {byCenter.length === 0 ? (
                            <div className="bg-white rounded-xl p-12 text-center text-gray-500">
                                Encara no hi ha activitats publicades per a aquesta etapa.
                            </div>
                        ) : (
                            <div className="space-y-8 sm:space-y-10">
                                {byCenter.map(({ center, groups }) => (
                                    <section key={center.id}>
                                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-4 pb-3 border-b-2 border-gray-200">
                                            <h3
                                                className="text-lg sm:text-xl font-bold flex items-center gap-2"
                                                style={{ color: 'var(--llumya-navy)' }}
                                            >
                                                <MapPin className="w-4 h-4 shrink-0 text-gray-400" />
                                                {center.name}
                                            </h3>
                                            {center.city && (
                                                <span className="text-sm text-gray-500">
                                                    {center.city}
                                                </span>
                                            )}
                                            <span className="text-sm text-gray-400 sm:ml-auto">
                                                {groups.length} activitat
                                                {groups.length === 1 ? '' : 's'}
                                            </span>
                                        </div>

                                        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                                            {groups.map((o) => (
                                                <ActivityCard key={o.group_id} offering={o} />
                                            ))}
                                        </div>
                                    </section>
                                ))}
                            </div>
                        )}
                    </>
                )}
            </section>

            {/* ── Captación de centros ─────────────────────────────────────
                Va después de la oferta a propósito: quien llega hasta aquí ya
                ha visto qué hacemos y en qué escoles, que es lo que convence a
                una AMPA. ─────────────────────────────────────────────────── */}
            <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-16 sm:pb-20">
                <div className="bg-white rounded-2xl p-6 sm:p-10 shadow-sm text-center">
                    <h2
                        className="text-xl sm:text-2xl font-bold mb-3"
                        style={{ color: 'var(--llumya-navy)' }}
                    >
                        Voleu Llumya a la vostra escola?
                    </h2>
                    <p className="text-gray-600 max-w-2xl mx-auto leading-relaxed mb-6">
                        Si sou una escola, una AMPA o un ajuntament i voleu muntar activitats
                        extraescolars al vostre centre, parlem-ne. Preparem una proposta a mida
                        segons les famílies i els espais de què disposeu, sense compromís.
                    </p>
                    <a
                        href={WHATSAPP_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2.5 text-white font-semibold px-7 py-3.5 rounded-xl transition-opacity hover:opacity-90"
                        style={{ backgroundColor: '#25D366' }}
                    >
                        <WhatsAppIcon />
                        Escriviu-nos per WhatsApp
                    </a>
                    <p className="text-sm text-gray-500 mt-4">
                        O bé a{' '}
                        <a
                            href="mailto:info@llumya.es"
                            className="font-medium"
                            style={{ color: 'var(--llumya-teal)' }}
                        >
                            info@llumya.es
                        </a>
                    </p>
                </div>
            </section>

            <footer
                className="text-white py-8 sm:py-10 px-4 sm:px-6"
                style={{ backgroundColor: 'var(--llumya-navy)' }}
            >
                <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                        <p className="font-bold text-lg">Llumya</p>
                        <p className="text-sm text-white/60">On cada infant descobreix la seva llum.</p>
                    </div>
                    <Link to="/login" className="text-sm text-white/70 hover:text-white">
                        Accés per a l'equip
                    </Link>
                </div>
            </footer>
        </div>
    );
}


/**
 * Tarjeta de una actividad, con foto de cabecera.
 *
 * Mientras la actividad no tenga imagen se muestra un marcador con el color
 * de su pilar: así la retícula no baila cuando unas tienen foto y otras no.
 */
function ActivityCard({ offering: o }: { offering: PublicOffering }) {
    const meta = ACTIVITY_TYPES[o.activity_type];
    const color = o.color ?? meta.color;
    const full = o.max_capacity != null && o.current_enrollment >= o.max_capacity;

    return (
        <article className="bg-white rounded-xl shadow-sm flex flex-col overflow-hidden">
            {/* Cabecera visual: foto si la hay, si no un marcador de marca */}
            <div
                className="relative aspect-[16/9] w-full overflow-hidden"
                style={{ backgroundColor: color + '1a' }}
            >
                {o.activity_cover_image_url ? (
                    <img
                        src={o.activity_cover_image_url}
                        alt={o.activity_name}
                        loading="lazy"
                        className="w-full h-full object-cover"
                    />
                ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-1.5">
                        <ImageIcon className="w-7 h-7" style={{ color, opacity: 0.45 }} />
                        <span
                            className="text-xs font-medium"
                            style={{ color, opacity: 0.7 }}
                        >
                            {meta.labelCa}
                        </span>
                    </div>
                )}
                {full && (
                    <span className="absolute top-3 right-3 chip bg-white/95 text-amber-700 shadow-sm">
                        Complet
                    </span>
                )}
            </div>

            <div className="p-4 sm:p-5 flex flex-col flex-1">
                <div className="flex items-start gap-3">
                    <span
                        className="w-1.5 self-stretch rounded-full shrink-0"
                        style={{ backgroundColor: color }}
                    />
                    <div className="flex-1 min-w-0">
                        <h4 className="font-semibold text-gray-900">{o.activity_name}</h4>
                        <span className={`chip ${meta.bg} ${meta.text} mt-1.5`}>
                            {meta.labelCa}
                        </span>
                    </div>
                </div>

                {o.activity_description && (
                    <p className="text-sm text-gray-600 mt-3 leading-relaxed">
                        {o.activity_description}
                    </p>
                )}

                <dl className="mt-4 space-y-1.5 text-sm text-gray-600">
                    <div className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                        {formatWeekdays(o.weekdays)} {formatTimeRange(o.time_start, o.time_end)}
                    </div>
                    {(o.age_min != null || o.age_max != null) && (
                        <div className="flex items-center gap-2">
                            <Users className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                            De {o.age_min} a {o.age_max} anys
                        </div>
                    )}
                </dl>

                <div className="mt-auto pt-4 border-t border-gray-100 flex items-center justify-between gap-2">
                    <span
                        className="font-semibold whitespace-nowrap"
                        style={{ color: 'var(--llumya-navy)' }}
                    >
                        {formatPrice(o.price_month, o.billing_mode)}
                    </span>
                    <Link
                        to={`/inscripcio?grup=${o.group_id}`}
                        className="text-sm font-medium flex items-center gap-1 hover:gap-2 transition-all whitespace-nowrap"
                        style={{ color: 'var(--llumya-teal)' }}
                    >
                        Inscriure'm
                        <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                </div>
            </div>
        </article>
    );
}

/** Logotipo de WhatsApp. Lucide no lo incluye, así que va como SVG propio. */
function WhatsAppIcon() {
    return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5" aria-hidden="true">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a12.8 12.8 0 0 0-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.71.306 1.263.489 1.694.625.712.227 1.36.195 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884a9.82 9.82 0 0 1 6.988 2.896 9.82 9.82 0 0 1 2.893 6.994c-.003 5.45-4.437 9.886-9.885 9.886m8.413-18.297A11.82 11.82 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.88 11.88 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893A11.82 11.82 0 0 0 20.465 3.49" />
        </svg>
    );
}
