/**
 * Genera el SEO estático de Llumya en catalán y castellano: una página por
 * población e idioma, la de comarca, el sitemap y el robots.
 *
 * Por qué estático y no SSR: el sitio se sirve desde Firebase Hosting como
 * ficheros y este contenido cambia una vez por curso. Generarlo en el build
 * le da a Google HTML completo sin montar servidor ni pagar cómputo por visita.
 *
 * Las dos versiones se enlazan con hreflang para que Google entienda que son
 * la misma página en distinto idioma y no las trate como contenido duplicado.
 *
 * Se ejecuta desde `npm run build`, después de `vite build`, y escribe en
 * dist/. Si Supabase no responde, las páginas se generan igual con el texto
 * de seo-config.mjs: el SEO no debe depender de que la BD esté en pie.
 */

import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE, LANGS, T, REGION, TOWNS, PILLARS, localUrl } from './seo-config.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'dist');
const LANG_CODES = Object.keys(LANGS);

// ─── Utilidades ──────────────────────────────────────────────────────────────

const esc = (s) =>
    String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

const fmtDays = (days, t) => (days?.length ? days.map((n) => t.weekdays[n]).join(', ') : '');
const fmtTime = (a, b) => (a ? `${a.slice(0, 5)}${b ? `–${b.slice(0, 5)}` : ''}` : '');
const fmtEur = (n, lang) =>
    n == null
        ? ''
        : new Intl.NumberFormat(lang === 'es' ? 'es-ES' : 'ca-ES', {
              style: 'currency',
              currency: 'EUR',
          }).format(n);

async function readEnv() {
    const env = { ...process.env };
    const path = join(ROOT, '.env');
    if (existsSync(path)) {
        for (const line of (await readFile(path, 'utf8')).split('\n')) {
            const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
            if (m && !env[m[1]]) env[m[1]] = m[2].trim();
        }
    }
    return env;
}

async function fetchOffering(env) {
    const url = env.VITE_SUPABASE_URL;
    const key = env.VITE_SUPABASE_ANON_KEY;
    if (!url || !key) {
        console.warn('  · sin credenciales de Supabase: se generan páginas sin oferta');
        return [];
    }
    try {
        const res = await fetch(`${url}/rest/v1/public_offering?select=*`, {
            headers: { apikey: key, Authorization: `Bearer ${key}` },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
    } catch (err) {
        console.warn(`  · no se pudo leer la oferta (${err.message}); se sigue sin ella`);
        return [];
    }
}

// ─── Plantilla ───────────────────────────────────────────────────────────────

const STYLE = `
:root{--navy:#1e3a5f;--cream:#e4ddd3;--teal:#3aa8a0}
*{box-sizing:border-box}
body{margin:0;background:var(--cream);color:#1f2937;
 font:16px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.wrap{max-width:960px;margin:0 auto;padding:0 20px}
header.top{background:var(--navy);color:#fff;padding:14px 0}
header.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:12px}
header.top a{color:#fff;text-decoration:none}
header.top .brand{font-weight:700;font-size:20px}
header.top .lang{font-size:14px;opacity:.85}
h1{color:var(--navy);font-size:clamp(26px,5vw,40px);line-height:1.2;margin:32px 0 8px}
h2{color:var(--navy);font-size:clamp(20px,3.5vw,28px);margin:40px 0 12px}
h3{color:var(--navy);font-size:18px;margin:0 0 6px}
.lede{font-size:18px;color:#4b5563;max-width:70ch}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));margin:20px 0}
.card{background:#fff;border-radius:12px;padding:18px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
.card .meta{color:#6b7280;font-size:14px;margin:6px 0 0}
.card .price{color:var(--navy);font-weight:700;margin-top:10px}
.pillar{border-top:4px solid var(--c)}
.cta{display:inline-block;background:var(--navy);color:#fff;padding:14px 26px;border-radius:10px;
 text-decoration:none;font-weight:600;margin:8px 8px 8px 0}
.cta.alt{background:#fff;color:var(--navy);border:1px solid #d1d5db}
.cta.wa{background:#25D366}
.school{background:#fff;border-radius:16px;padding:28px 24px;margin:44px 0 0;text-align:center}
.school h2{margin-top:0}
.school p{max-width:62ch;margin:0 auto 14px;color:#4b5563}
nav.towns{margin:28px 0}
nav.towns a{display:inline-block;background:#fff;border:1px solid #e5e7eb;border-radius:999px;
 padding:7px 15px;margin:0 6px 8px 0;color:var(--navy);text-decoration:none;font-size:14px}
nav.towns a:hover{border-color:var(--teal)}
.crumb{font-size:14px;color:#6b7280;margin:18px 0 0}
.crumb a{color:#6b7280}
footer{background:var(--navy);color:#fff;margin-top:56px;padding:28px 0}
footer a{color:#fff}
.muted{color:#6b7280;font-size:14px}
footer .muted{color:#cbd5e1}
`;

/** Alternates hreflang: le dicen a Google que son la misma página en otro idioma. */
function alternates(slug) {
    const links = LANG_CODES.map(
        (c) => `<link rel="alternate" hreflang="${c}" href="${localUrl(c, slug)}">`
    );
    const def = LANG_CODES.find((c) => LANGS[c].isDefault) ?? LANG_CODES[0];
    links.push(`<link rel="alternate" hreflang="x-default" href="${localUrl(def, slug)}">`);
    return links.join('\n');
}

function page({ lang, slug, title, description, h1, lede, body, jsonld }) {
    const t = T[lang];
    const l = LANGS[lang];
    const canonical = localUrl(lang, slug);
    const other = LANG_CODES.find((c) => c !== lang);

    return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">
${alternates(slug)}
<meta name="theme-color" content="#1e3a5f">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE.name}">
<meta property="og:locale" content="${l.locale}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${SITE.domain}/llumya-hero.jpeg">
<meta name="twitter:card" content="summary_large_image">
<style>${STYLE}</style>
<script type="application/ld+json">${JSON.stringify(jsonld)}</script>
</head>
<body>
<header class="top"><div class="wrap">
<a class="brand" href="/">${SITE.name}</a>
<a class="lang" href="${localUrl(other, slug)}" hreflang="${other}">${esc(T[other].inLang)}</a>
</div></header>
<main class="wrap">
<h1>${esc(h1)}</h1>
<p class="lede">${esc(lede)}</p>
${body}
</main>
<footer><div class="wrap">
<p><strong>${SITE.name}</strong> — ${esc(t.tagline)}</p>
<p class="muted"><a href="mailto:${SITE.email}">${SITE.email}</a> · <a href="/">${esc(t.home)}</a> · <a href="${t.enrolLink}">${esc(t.enrolLabel)}</a></p>
</div></footer>
</body>
</html>`;
}

function activityCards(rows, lang, heading) {
    if (!rows.length) return '';
    const t = T[lang];
    return `<h2>${esc(heading)}</h2><div class="grid">${rows
        .map((o) => {
            const when = [fmtDays(o.weekdays, t), fmtTime(o.time_start, o.time_end)]
                .filter(Boolean)
                .join(' · ');
            return `<article class="card">
<h3>${esc(o.activity_name)}</h3>
${o.activity_description ? `<p class="meta">${esc(o.activity_description)}</p>` : ''}
<p class="meta">${esc(o.center_name)}${when ? ` · ${esc(when)}` : ''}</p>
${o.age_min != null ? `<p class="meta">${esc(t.ages(o.age_min, o.age_max))}</p>` : ''}
${o.price_month != null ? `<p class="price">${esc(fmtEur(o.price_month, lang))}${t.perMonth}</p>` : ''}
</article>`;
        })
        .join('\n')}</div>`;
}

function pillarCards(lang) {
    return `<h2>${esc(T[lang].whatWeDo)}</h2><div class="grid">${PILLARS.map(
        (p) => `<article class="card pillar" style="--c:${p.color}">
<h3>${esc(p[lang].title)}</h3><p class="meta">${esc(p[lang].text)}</p></article>`
    ).join('\n')}</div>`;
}

/** Enlaces internos entre poblaciones del mismo idioma. */
function townNav(lang, currentSlug, heading) {
    const links = [
        `<a href="${localUrl(lang, REGION.slug)}">${esc(REGION.name)}</a>`,
        ...TOWNS.filter((t) => t.slug !== currentSlug).map(
            (t) => `<a href="${localUrl(lang, t.slug)}">${esc(t.name)}</a>`
        ),
    ];
    return `<h2>${esc(heading)}</h2><nav class="towns">${links.join('\n')}</nav>`;
}

function ctaBlock(lang, where) {
    const t = T[lang];
    return `<h2>${esc(t.ctaTitle)}</h2>
<p>${esc(t.ctaText(where))}</p>
<p><a class="cta" href="${t.enrolLink}">${esc(t.ctaButton)}</a>
<a class="cta alt" href="mailto:${SITE.email}">${esc(t.ctaContact)}</a></p>`;
}

/**
 * Captación de centros. Va al final de cada página local: quien llega hasta
 * aquí desde Google buscando su población ya ha visto la oferta, que es lo que
 * convence a una AMPA antes de escribir.
 */
function schoolCta(lang) {
    const t = T[lang];
    const wa = `https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(t.schoolWaText)}`;
    return `<section class="school">
<h2>${esc(t.schoolTitle)}</h2>
<p>${esc(t.schoolText)}</p>
<p><a class="cta wa" href="${wa}" target="_blank" rel="noopener noreferrer">${esc(t.schoolButton)}</a>
<a class="cta alt" href="mailto:${SITE.email}">${SITE.email}</a></p>
</section>`;
}

function jsonldFor({ lang, name, url, areaServed, description }) {
    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': ['LocalBusiness', 'ChildCare'],
                '@id': `${SITE.domain}/#organization`,
                name: SITE.name,
                slogan: T[lang].tagline,
                url: SITE.domain,
                email: SITE.email,
                telephone: SITE.phoneDisplay,
                image: `${SITE.domain}/llumya-hero.jpeg`,
                description,
                areaServed: areaServed.map((a) => ({ '@type': 'City', name: a })),
                address: {
                    '@type': 'PostalAddress',
                    addressRegion: 'Barcelona',
                    addressCountry: 'ES',
                },
                knowsLanguage: ['ca', 'es'],
            },
            {
                '@type': 'WebPage',
                '@id': url,
                url,
                name,
                inLanguage: lang,
                isPartOf: { '@id': `${SITE.domain}/#website` },
                breadcrumb: {
                    '@type': 'BreadcrumbList',
                    itemListElement: [
                        {
                            '@type': 'ListItem',
                            position: 1,
                            name: T[lang].home,
                            // La SPA solo tiene home en la raíz; /es no es una
                            // ruta de la aplicación, solo prefijo de las páginas SEO.
                            item: `${SITE.domain}/`,
                        },
                        { '@type': 'ListItem', position: 2, name, item: url },
                    ],
                },
            },
            {
                '@type': 'WebSite',
                '@id': `${SITE.domain}/#website`,
                url: SITE.domain,
                name: SITE.name,
                inLanguage: LANG_CODES,
            },
        ],
    };
}

// ─── Generación ──────────────────────────────────────────────────────────────

async function write(relPath, contents) {
    const full = join(OUT, relPath);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, contents, 'utf8');
}

/** Ruta en disco a partir de la URL canónica. */
const pathFor = (lang, slug) =>
    `${LANGS[lang].prefix ? LANGS[lang].prefix.slice(1) + '/' : ''}${LANGS[lang].segment}/${slug}/index.html`;

async function main() {
    if (!existsSync(OUT)) {
        console.error('dist/ no existe. Ejecuta "vite build" antes que este script.');
        process.exit(1);
    }

    console.log('SEO local de Llumya (ca + es)');
    const env = await readEnv();
    const offering = await fetchOffering(env);
    console.log(`  · ${offering.length} grupos publicados leídos`);

    /** slug -> páginas por idioma, para el sitemap con alternates. */
    const pages = [];

    for (const lang of LANG_CODES) {
        const t = T[lang];

        // Comarca
        await write(
            pathFor(lang, REGION.slug),
            page({
                lang,
                slug: REGION.slug,
                title: t.titleRegion(REGION.name),
                description: t.descRegion(REGION.name),
                h1: t.h1Region(REGION.name),
                lede: REGION.intro[lang],
                body: [
                    pillarCards(lang),
                    activityCards(offering, lang, t.activitiesThisCourse),
                    `<h2>${esc(t.whereWeWork)}</h2><nav class="towns">${TOWNS.map(
                        (x) => `<a href="${localUrl(lang, x.slug)}">${esc(x.name)}</a>`
                    ).join('\n')}</nav>`,
                    ctaBlock(lang, lang === 'ca' ? `al ${REGION.name}` : `en el ${REGION.name}`),
                    schoolCta(lang),
                ].join('\n'),
                jsonld: jsonldFor({
                    lang,
                    name: t.h1Region(REGION.name),
                    url: localUrl(lang, REGION.slug),
                    areaServed: TOWNS.map((x) => x.name),
                    description: REGION.intro[lang],
                }),
            })
        );

        // Poblaciones
        for (const town of TOWNS) {
            const rows = offering.filter(
                (o) => (o.center_city ?? '').toLowerCase() === town.name.toLowerCase()
            );
            await write(
                pathFor(lang, town.slug),
                page({
                    lang,
                    slug: town.slug,
                    title: t.title(town.name),
                    description: t.desc(town.name),
                    h1: t.h1(town.name),
                    lede: town.intro[lang],
                    body: [
                        `<p class="crumb"><a href="${localUrl(lang, REGION.slug)}">${esc(REGION.name)}</a> › ${esc(town.name)}</p>`,
                        pillarCards(lang),
                        rows.length
                            ? activityCards(rows, lang, t.activitiesHere(town.name))
                            : `<h2>${esc(t.activitiesHere(town.name))}</h2><p>${esc(t.noOffer(town.name))}</p>`,
                        ctaBlock(lang, lang === 'ca' ? `a ${town.name}` : `en ${town.name}`),
                        townNav(lang, town.slug, t.otherTowns),
                        schoolCta(lang),
                    ].join('\n'),
                    jsonld: jsonldFor({
                        lang,
                        name: t.h1(town.name),
                        url: localUrl(lang, town.slug),
                        areaServed: [town.name, REGION.name],
                        description: town.intro[lang],
                    }),
                })
            );
        }
        console.log(`  · ${lang}: ${TOWNS.length + 1} páginas en /${LANGS[lang].segment}/`);
    }

    for (const slug of [REGION.slug, ...TOWNS.map((t) => t.slug)]) pages.push(slug);

    // ─── sitemap.xml con alternates hreflang ────────────────────────────────
    const today = new Date().toISOString().slice(0, 10);
    const entries = [];

    entries.push(
        `  <url>
    <loc>${SITE.domain}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>`,
        `  <url>
    <loc>${SITE.domain}/inscripcio</loc>
    <lastmod>${today}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.9</priority>
  </url>`
    );

    for (const slug of pages) {
        for (const lang of LANG_CODES) {
            const alts = LANG_CODES.map(
                (c) =>
                    `    <xhtml:link rel="alternate" hreflang="${c}" href="${localUrl(c, slug)}"/>`
            ).join('\n');
            entries.push(
                `  <url>
    <loc>${localUrl(lang, slug)}</loc>
${alts}
    <lastmod>${today}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
  </url>`
            );
        }
    }

    await write(
        'sitemap.xml',
        `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join('\n')}
</urlset>
`
    );

    await write(
        'robots.txt',
        `User-agent: *
Allow: /
Disallow: /app
Disallow: /login
Disallow: /accept-invite

Sitemap: ${SITE.domain}/sitemap.xml
`
    );

    console.log(`  · sitemap.xml con ${entries.length} URLs`);
    console.log('  · robots.txt');
}

main().catch((err) => {
    console.error('Error generando el SEO:', err);
    process.exit(1);
});
