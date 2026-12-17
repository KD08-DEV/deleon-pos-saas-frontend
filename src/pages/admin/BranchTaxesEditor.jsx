import { useState } from "react";
import PropTypes from "prop-types";
import api from "../../lib/api";

// Impuestos propios de una sucursal secundaria (EE. UU.: sales tax por ciudad/condado).
// Cada fila es un impuesto de la empresa: se puede cambiar su porcentaje solo para esta
// sucursal o dejar de cobrarlo aquí. Vacío = usa el porcentaje de la empresa.
const errorText = (code, L) => ({
    BRANCH_TAXES_NOT_ALLOWED_DO: L("En República Dominicana el ITBIS es nacional: todas las sucursales usan los impuestos de la empresa.", "In the Dominican Republic all branches use the company taxes."),
    DEFAULT_BRANCH_USES_COMPANY_TAXES: L("La sucursal principal usa los impuestos de la empresa.", "The main branch uses the company taxes."),
    INVALID_TAX_RATE: L("Cada porcentaje debe estar entre 0 y 100.", "Each rate must be between 0 and 100."),
    UNKNOWN_TAX_ID: L("Uno de los impuestos ya no existe. Recarga la página.", "One of the taxes no longer exists. Reload the page."),
}[code] || L("No se pudieron guardar los impuestos.", "Could not save the taxes."));

export default function BranchTaxesEditor({ branch, taxes, L, onSaved }) {
    const initial = Object.fromEntries((branch.taxOverrides || []).map((o) => [o.taxId, o]));
    const [rows, setRows] = useState(() => taxes.map((tax) => ({
        taxId: String(tax.id),
        name: tax.name,
        companyRate: Number(tax.ratePercent || 0),
        rate: initial[tax.id]?.ratePercent ?? "",
        active: initial[tax.id]?.active !== false,
    })));
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState(null);

    const update = (taxId, patch) => setRows((list) => list.map((r) => (r.taxId === taxId ? { ...r, ...patch } : r)));

    const save = async () => {
        if (busy) return;
        setBusy(true);
        setMessage(null);
        try {
            const overrides = rows.map((r) => ({ taxId: r.taxId, ratePercent: r.rate === "" ? null : Number(r.rate), active: r.active }));
            await api.patch(`/api/clients/${encodeURIComponent(branch.clientId)}/taxes`, { overrides });
            setMessage({ ok: true, text: L("Impuestos de la sucursal guardados. Se aplican a las próximas ventas.", "Branch taxes saved. They apply to new sales.") });
            onSaved?.();
        } catch (e) {
            setMessage({ ok: false, text: errorText(e?.response?.data?.code, L) });
        } finally {
            setBusy(false);
        }
    };

    if (!taxes.length) {
        return <p className="text-sm text-gray-400">{L("Primero crea los impuestos de la empresa en Facturación y Configuración → Impuestos.", "Create the company taxes first in Billing settings → Taxes.")}</p>;
    }

    return (
        <div className="mt-3 w-full rounded-xl border border-white/10 bg-black/20 p-4 space-y-3">
            <div>
                <h4 className="font-semibold">{L("Impuestos de esta sucursal", "Taxes for this branch")}</h4>
                <p className="text-xs text-gray-400">{L("Útil cuando cada ciudad o condado cobra un porcentaje distinto. Deja el porcentaje vacío para usar el de la empresa.", "Use it when each city or county has a different rate. Leave the rate empty to use the company rate.")}</p>
            </div>
            <div className="grid gap-2">
                {rows.map((r) => (
                    <div key={r.taxId} className="grid grid-cols-1 sm:grid-cols-[1fr_9rem_auto] items-center gap-2 rounded-lg bg-white/5 p-3">
                        <div>
                            <p className="text-sm font-medium">{r.name}</p>
                            <p className="text-xs text-gray-400">{L("Empresa", "Company")}: {r.companyRate}%</p>
                        </div>
                        <label className="flex items-center gap-1 text-sm">
                            <input
                                type="number" min="0" max="100" step="0.001" inputMode="decimal"
                                aria-label={L(`Porcentaje de ${r.name} en esta sucursal`, `${r.name} rate for this branch`)}
                                disabled={!r.active || busy}
                                placeholder={String(r.companyRate)}
                                value={r.rate}
                                onChange={(e) => update(r.taxId, { rate: e.target.value })}
                                className="w-24 rounded bg-gray-800 p-2 disabled:opacity-40"
                            />%
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={r.active} disabled={busy} onChange={(e) => update(r.taxId, { active: e.target.checked })} />
                            {L("Cobrar aquí", "Charge here")}
                        </label>
                    </div>
                ))}
            </div>
            {message && <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-emerald-300" : "text-red-300"}`}>{message.text}</p>}
            <button type="button" onClick={save} disabled={busy} className="rounded bg-sky-500 px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">
                {busy ? L("Guardando…", "Saving…") : L("Guardar impuestos", "Save taxes")}
            </button>
        </div>
    );
}

BranchTaxesEditor.propTypes = {
    branch: PropTypes.object.isRequired,
    taxes: PropTypes.array.isRequired,
    L: PropTypes.func.isRequired,
    onSaved: PropTypes.func,
};
