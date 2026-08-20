import { ConfigTabs } from '../../components/config/ConfigTabs';
import { Users, GraduationCap, Package, Info } from 'lucide-react';

/**
 * Con la tarifa 2026 (QUOTES PDF) los descuentos dejan de ser un % configurable:
 * la "cuota especial" (hermanos 2º+, monoparental, numerosa) y los packs están
 * integrados en el motor de precios semanal. Esta página documenta las reglas.
 */
export function DiscountsConfigPage() {
    return (
        <div className="space-y-6 animate-fadeIn">
            <ConfigTabs />
            <div className="max-w-2xl space-y-6">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Descuentos y cuotas especiales</h1>
                    <p className="text-gray-500">Reglas de la tarifa 2026, aplicadas automáticamente en Facturación.</p>
                </div>

                <div className="card space-y-3">
                    <div className="flex items-center gap-2">
                        <Users className="w-5 h-5 text-indigo-600" />
                        <h2 className="font-semibold text-gray-900">Cuota especial</h2>
                    </div>
                    <p className="text-sm text-gray-600">
                        Se aplica a <strong>2º hermano en adelante</strong> (detección automática por familia) y a
                        familias <strong>monoparentales o numerosas</strong> (marca "Cuota especial" en el ticket del niño).
                    </p>
                    <p className="text-sm text-gray-600">
                        Efecto: <strong>Matins a 52€</strong> (en vez de 57€) a partir de la <strong>3ª semana participada</strong>,
                        y packs con total reducido (Matins 301€/405€).
                    </p>
                </div>

                <div className="card space-y-3">
                    <div className="flex items-center gap-2">
                        <Package className="w-5 h-5 text-indigo-600" />
                        <h2 className="font-semibold text-gray-900">Packs de semanas juntas</h2>
                    </div>
                    <p className="text-sm text-gray-600">
                        Reserva de <strong>6 semanas</strong> (julio): Acollida 82€ · Matins 321€ (especial 301€) · Menjador 233€ · Tardes 140€.
                        <br />
                        Reserva de <strong>8 semanas</strong> (julio+agosto): 102€ · 425€ (especial 405€) · 305€ · 180€.
                    </p>
                    <p className="text-sm text-gray-600">
                        Se marca manualmente por niño en su ticket de Facturación ("Pack 6/8 setmanes") y el descuento
                        aparece como línea negativa si tiene todas las semanas contratadas.
                    </p>
                </div>

                <div className="card space-y-3 bg-gray-50">
                    <div className="flex items-center gap-2">
                        <GraduationCap className="w-5 h-5 text-gray-500" />
                        <h2 className="font-semibold text-gray-700">Becas y descuento manual</h2>
                    </div>
                    <p className="text-sm text-gray-500">
                        La <strong>beca</strong> se asigna por niño en su ficha (pestaña Inscripciones), como % o € fijo.
                        El <strong>descuento manual</strong> se aplica por factura desde el ticket. Ambos se restan del total.
                    </p>
                </div>

                <div className="flex items-start gap-2 p-3 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-700">
                    <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <p>
                        Los precios semanales (semana 1 reducida, agosto, esporádicos y extras: camisetas 5€, vivac 11€,
                        no escolar +5€, matrícula Tramolla 25€) están definidos en el motor de facturación según el
                        documento de cuotas 2026.
                    </p>
                </div>
            </div>
        </div>
    );
}
