/**
 * Configuración del SEO local de Llumya, en catalán y castellano.
 *
 * Cada entrada genera dos páginas estáticas, una por idioma, enlazadas entre
 * sí con hreflang. En el Vallès se busca en los dos idiomas y «extraescolars»
 * y «extraescolares» son términos distintos para Google: hace falta que cada
 * grafía aparezca literalmente en su página.
 *
 * Los textos no son traducciones literales. Cada idioma tiene su redacción
 * propia porque Google detecta y penaliza el contenido calcado.
 *
 * Para añadir una población basta con añadirla aquí; URLs, sitemap, enlaces
 * internos y datos estructurados se recalculan solos en el siguiente build.
 */

export const SITE = {
    domain: 'https://llumya.es',
    name: 'Llumya',
    email: 'info@llumya.es',
    /** Contacto comercial para escoles, AMPES i ajuntaments. */
    whatsapp: '34678192206',
    phoneDisplay: '+34 678 19 22 06',
};

/**
 * Idiomas. `segment` es el tramo de URL con la palabra clave en cada idioma,
 * que es justamente lo que se quiere posicionar.
 */
export const LANGS = {
    ca: {
        code: 'ca',
        locale: 'ca_ES',
        prefix: '',
        segment: 'extraescolars',
        isDefault: true,
    },
    es: {
        code: 'es',
        locale: 'es_ES',
        prefix: '/es',
        segment: 'extraescolares',
        isDefault: false,
    },
};

/** Construye la URL canónica de una página local. */
export function localUrl(langCode, slug) {
    const l = LANGS[langCode];
    return `${SITE.domain}${l.prefix}/${l.segment}/${slug}`;
}

/** Cadenas de la plantilla, por idioma. */
export const T = {
    ca: {
        tagline: 'On cada infant descobreix la seva llum',
        home: 'Inici',
        enrolLink: '/inscripcio',
        enrolLabel: 'Inscripcions',
        whatWeDo: 'Què fem',
        activitiesHere: (town) => `Activitats a ${town}`,
        activitiesThisCourse: 'Activitats disponibles aquest curs',
        whereWeWork: 'On treballem',
        otherTowns: 'Altres poblacions',
        ctaTitle: 'Voleu apuntar el vostre infant?',
        ctaText: (where) =>
            `Les inscripcions ${where} es fan en línia en pocs minuts. La quota es cobra ` +
            `per rebut domiciliat a principi de cada mes i no es paga res en el moment d'inscriure's.`,
        ctaButton: 'Inscriure el meu infant',
        ctaContact: 'Contactar amb Llumya',
        ages: (a, b) => `De ${a} a ${b} anys`,
        perMonth: '/mes',
        weekdays: ['', 'dl', 'dt', 'dc', 'dj', 'dv', 'ds', 'dg'],
        noOffer: (town) =>
            `Estem tancant l'oferta d'aquest curs a ${town}. Si sou una escola, una AMPA ` +
            `o una família interessada, escriviu-nos i us expliquem què podem muntar al vostre centre.`,
        title: (place) => `Extraescolars a ${place} | ${SITE.name}`,
        titleRegion: (place) => `Extraescolars al ${place} | ${SITE.name}`,
        h1: (place) => `Extraescolars a ${place}`,
        h1Region: (place) => `Extraescolars al ${place}`,
        desc: (place) =>
            `Activitats extraescolars per a infants a ${place}: esport, idiomes, robòtica, ` +
            `tallers i casals. Inscripció en línia i quota mensual.`,
        descRegion: (place) =>
            `Activitats extraescolars, casals i tallers per a infants al ${place}. ` +
            `Monitors titulats i quota mensual sense sorpreses.`,
        inLang: 'Català',
        otherLang: 'Castellano',
        schoolTitle: 'Voleu Llumya a la vostra escola?',
        schoolText:
            'Si sou una escola, una AMPA o un ajuntament i voleu muntar activitats ' +
            'extraescolars al vostre centre, parlem-ne. Preparem una proposta a mida ' +
            'segons les famílies i els espais de què disposeu, sense compromís.',
        schoolButton: 'Escriviu-nos per WhatsApp',
        schoolWaText:
            'Hola! Som una escola/AMPA i ens agradaria informació sobre les activitats extraescolars de Llumya.',
    },
    es: {
        tagline: 'Donde cada niño descubre su luz',
        home: 'Inicio',
        enrolLink: '/inscripcion',
        enrolLabel: 'Inscripciones',
        whatWeDo: 'Qué hacemos',
        activitiesHere: (town) => `Actividades en ${town}`,
        activitiesThisCourse: 'Actividades disponibles este curso',
        whereWeWork: 'Dónde trabajamos',
        otherTowns: 'Otras poblaciones',
        ctaTitle: '¿Queréis apuntar a vuestro hijo o hija?',
        ctaText: (where) =>
            `Las inscripciones ${where} se hacen en línea en pocos minutos. La cuota se cobra ` +
            `por recibo domiciliado a principio de cada mes y no se paga nada al inscribirse.`,
        ctaButton: 'Inscribir a mi hijo o hija',
        ctaContact: 'Contactar con Llumya',
        ages: (a, b) => `De ${a} a ${b} años`,
        perMonth: '/mes',
        weekdays: ['', 'L', 'M', 'X', 'J', 'V', 'S', 'D'],
        noOffer: (town) =>
            `Estamos cerrando la oferta de este curso en ${town}. Si sois una escuela, un AMPA ` +
            `o una familia interesada, escribidnos y os explicamos qué podemos montar en vuestro centro.`,
        title: (place) => `Extraescolares en ${place} | ${SITE.name}`,
        titleRegion: (place) => `Extraescolares en el ${place} | ${SITE.name}`,
        h1: (place) => `Extraescolares en ${place}`,
        h1Region: (place) => `Extraescolares en el ${place}`,
        desc: (place) =>
            `Actividades extraescolares para niños y niñas en ${place}: deporte, idiomas, ` +
            `robótica, talleres y casales. Inscripción en línea y cuota mensual.`,
        descRegion: (place) =>
            `Actividades extraescolares, casales y talleres para niños y niñas en el ${place}. ` +
            `Monitores titulados y cuota mensual sin sorpresas.`,
        inLang: 'Castellano',
        otherLang: 'Català',
        schoolTitle: '¿Queréis Llumya en vuestra escuela?',
        schoolText:
            'Si sois una escuela, un AMPA o un ayuntamiento y queréis montar actividades ' +
            'extraescolares en vuestro centro, hablemos. Preparamos una propuesta a medida ' +
            'según las familias y los espacios de que dispongáis, sin compromiso.',
        schoolButton: 'Escribidnos por WhatsApp',
        schoolWaText:
            'Hola! Somos una escuela/AMPA y nos gustaría información sobre las actividades extraescolares de Llumya.',
    },
};

export const REGION = {
    slug: 'valles-oriental',
    name: 'Vallès Oriental',
    intro: {
        ca:
            'Llumya gestiona activitats extraescolars, casals i tallers a escoles, AMPES i ' +
            'equipaments municipals del Vallès Oriental. Treballem amb cada centre per muntar ' +
            'una oferta a mida, amb monitors titulats i una quota mensual clara, sense sorpreses.',
        es:
            'Llumya gestiona actividades extraescolares, casales y talleres en escuelas, AMPAs ' +
            'y equipamientos municipales del Vallès Oriental. Trabajamos con cada centro para ' +
            'montar una oferta a medida, con monitores titulados y una cuota mensual clara.',
    },
};

/**
 * Poblaciones donde opera Llumya. Cada `intro` está redactada de cero en su
 * idioma: no son la misma frase traducida.
 */
export const TOWNS = [
    {
        slug: 'mollet-del-valles',
        name: 'Mollet del Vallès',
        intro: {
            ca:
                'A Mollet del Vallès portem les extraescolars a escoles i AMPES de tota la ciutat. ' +
                "Robòtica, anglès, esport i expressió en horari de tarda, just en acabar les classes, " +
                'perquè les famílies no hagin de fer desplaçaments.',
            es:
                'En Mollet del Vallès llevamos las actividades extraescolares a escuelas y AMPAs de ' +
                'toda la ciudad. Robótica, inglés, deporte y expresión en horario de tarde, justo al ' +
                'acabar las clases, para que las familias no tengan que hacer desplazamientos.',
        },
    },
    {
        slug: 'parets-del-valles',
        name: 'Parets del Vallès',
        intro: {
            ca:
                "A Parets del Vallès oferim extraescolars i servei d'acollida matinal als centres " +
                "educatius del municipi. Muntem els grups amb l'AMPA de cada escola segons la demanda " +
                'real de cada curs.',
            es:
                'En Parets del Vallès ofrecemos extraescolares y servicio de acogida matinal en los ' +
                'centros educativos del municipio. Montamos los grupos junto al AMPA de cada escuela ' +
                'según la demanda real de cada curso.',
        },
    },
    {
        slug: 'montornes-del-valles',
        name: 'Montornès del Vallès',
        intro: {
            ca:
                'A Montornès del Vallès combinem activitats extraescolars durant el curs amb casals ' +
                'de Nadal i Setmana Santa, de manera que les famílies tenen coberts també els períodes ' +
                'de vacances escolars.',
            es:
                'En Montornès del Vallès combinamos las actividades extraescolares del curso con ' +
                'casales de Navidad y Semana Santa, de forma que las familias tienen cubiertos también ' +
                'los periodos de vacaciones escolares.',
        },
    },
    {
        slug: 'martorelles',
        name: 'Martorelles',
        intro: {
            ca:
                'A Martorelles treballem amb grups reduïts, adaptats a la mida dels centres del ' +
                "municipi. Això ens permet una atenció més propera i ajustar l'activitat al ritme " +
                'de cada infant.',
            es:
                'En Martorelles trabajamos con grupos reducidos, adaptados al tamaño de los centros ' +
                'del municipio. Eso nos permite una atención más cercana y ajustar la actividad al ' +
                'ritmo de cada niño.',
        },
    },
    {
        slug: 'la-llagosta',
        name: 'La Llagosta',
        intro: {
            ca:
                'A La Llagosta oferim extraescolars esportives i creatives en horari de tarda, i ' +
                'tallers puntuals de cap de setmana per a famílies que busquen activitats sense ' +
                'compromís de curs sencer.',
            es:
                'En La Llagosta ofrecemos extraescolares deportivas y creativas en horario de tarde, ' +
                'y talleres puntuales de fin de semana para familias que buscan actividades sin ' +
                'compromiso de curso entero.',
        },
    },
    {
        slug: 'santa-perpetua-de-mogoda',
        name: 'Santa Perpètua de Mogoda',
        intro: {
            ca:
                'A Santa Perpètua de Mogoda donem servei a escoles i equipaments municipals, amb ' +
                'activitats que van de la ludoteca per als més petits a la robòtica i els idiomes ' +
                'per a primària.',
            es:
                'En Santa Perpètua de Mogoda damos servicio a escuelas y equipamientos municipales, ' +
                'con actividades que van de la ludoteca para los más pequeños a la robótica y los ' +
                'idiomas para primaria.',
        },
    },
    {
        slug: 'granollers',
        name: 'Granollers',
        intro: {
            ca:
                'A Granollers, capital del Vallès Oriental, oferim el catàleg complet: extraescolars ' +
                'de curs, casals de vacances, animacions de festes i esdeveniments per a escoles i ' +
                'entitats de la ciutat.',
            es:
                'En Granollers, capital del Vallès Oriental, ofrecemos el catálogo completo: ' +
                'extraescolares de curso, casales de vacaciones, animaciones de fiestas y eventos ' +
                'para escuelas y entidades de la ciudad.',
        },
    },
];

/** Los cinco pilares de la marca. */
export const PILLARS = [
    {
        color: '#3aa8a0',
        ca: { title: 'Extraescolars', text: 'Activitats setmanals durant tot el curs escolar, amb quota mensual.' },
        es: { title: 'Extraescolares', text: 'Actividades semanales durante todo el curso escolar, con cuota mensual.' },
    },
    {
        color: '#ef6b4f',
        ca: { title: 'Animacions', text: 'Animació de festes majors, aniversaris i celebracions.' },
        es: { title: 'Animaciones', text: 'Animación de fiestas mayores, cumpleaños y celebraciones.' },
    },
    {
        color: '#8b6bb1',
        ca: { title: 'Esdeveniments', text: 'Jornades i mostres per a escoles, AMPES i ajuntaments.' },
        es: { title: 'Eventos', text: 'Jornadas y muestras para escuelas, AMPAs y ayuntamientos.' },
    },
    {
        color: '#8fb03e',
        ca: { title: 'Casals i colònies', text: 'Casals de Nadal, Setmana Santa i estiu, amb sortides i colònies.' },
        es: { title: 'Casales y colonias', text: 'Casales de Navidad, Semana Santa y verano, con salidas y colonias.' },
    },
    {
        color: '#f5b83d',
        ca: { title: 'Tallers i joc', text: 'Tallers monogràfics i ludoteca per descobrir jugant.' },
        es: { title: 'Talleres y juego', text: 'Talleres monográficos y ludoteca para descubrir jugando.' },
    },
];
