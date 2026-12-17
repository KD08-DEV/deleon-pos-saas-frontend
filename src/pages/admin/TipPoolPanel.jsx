import { useState } from "react";
import PropTypes from "prop-types";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Download } from "lucide-react";
import api from "../../lib/api";

// Reparto de propinas entre empleados: fondo del período repartido por horas
// trabajadas (reloj de asistencia) × peso de cada rol. Solo calcula; no mueve dinero.
const ROLES = [
    ["Camarero", "Mesero / Camarero", "Server"],
    ["Cajera", "Cajera", "Cashier"],
    ["Cocina", "Cocina", "Kitchen"],
];

export default function TipPoolPanel({ from, to, money }) {
    const { i18n } = useTranslation();
    const english = String(i18n.resolvedLanguage || i18n.language || "es").startsWith("en");
    const L = (es, en) => (english ? en : es);
    const [weights, setWeights] = useState({ Camarero: 1, Cajera: 0.5, Cocina: 0.5 });
    const [applied, setApplied] = useState({ Camarero: 1, Cajera: 0.5, Cocina: 0.5 });
    const [includeServiceCharges, setIncludeServiceCharges] = useState(false);

    const params = { from, to, weights: JSON.stringify(applied), includeServiceCharges: includeServiceCharges ? "1" : "0" };
    const query = useQuery({
        queryKey: ["report/tips/pool", params],
        queryFn: async () => (await api.get("/api/order/report/tips/pool", { params })).data,
        staleTime: 15_000,
    });
    const data = query.data;
    const rows = data?.rows || [];
    const roleName = (role) => ROLES.find(([r]) => r === role)?.[english ? 2 : 1] || role;

    const exportCsv = () => {
        const header = ["Employee", "Role", "Hours", "Weight", "Share %", "Tip share"];
        const lines = rows.map((r) => [r.name, r.role, r.hours, r.weight, r.percent, r.share]);
        const csv = [header, ...lines].map((c) => c.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
        const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
        const a = document.createElement("a");
        a.href = url; a.download = `tip_pool_${from}_${to}.csv`; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    return (
        <div className="rounded-2xl border border-gray-800/30 bg-[#0b0b0b]/60 p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3 className="text-lg font-bold text-white">{L("Reparto de propinas entre empleados", "Tip pool distribution")}</h3>
                    <p className="text-sm text-white/50 max-w-2xl">{L("Se reparten las propinas del período según las horas trabajadas en el reloj de asistencia × el peso de cada rol. Dueños y administradores no participan (en EE. UU. la ley no les permite tomar del fondo). Es un cálculo: no mueve dinero.", "The period's tips are split by hours on the time clock × each role's weight. Owners and admins don't take part (US law doesn't allow them to take from the pool). This is a calculation only; no money is moved.")}</p>
                </div>
                <button type="button" onClick={exportCsv} disabled={!rows.length} className="px-3 py-2 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-200 text-sm inline-flex items-center gap-2 disabled:opacity-40">
                    <Download className="w-4 h-4" />CSV
                </button>
            </div>

            <div className="flex flex-wrap items-end gap-3">
                {ROLES.map(([role, es, en]) => (
                    <label key={role} className="grid gap-1 text-xs text-white/60">{L(`Peso ${es}`, `${en} weight`)}
                        <input type="number" min="0" max="10" step="0.1" value={weights[role]} onChange={(e) => setWeights((w) => ({ ...w, [role]: e.target.value }))} className="w-24 px-3 py-2 rounded-xl bg-[#151515] border border-white/15 text-white text-sm" />
                    </label>
                ))}
                <label className="flex items-center gap-2 text-sm text-white/80"><input type="checkbox" checked={includeServiceCharges} onChange={(e) => setIncludeServiceCharges(e.target.checked)} />{L("Incluir cargos por servicio", "Include service charges")}</label>
                <button type="button" onClick={() => setApplied(Object.fromEntries(Object.entries(weights).map(([k, v]) => [k, Number(v) || 0])))} className="rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-black">{L("Calcular", "Calculate")}</button>
            </div>

            {query.isLoading ? <p className="text-white/60 text-sm">{L("Calculando…", "Calculating…")}</p>
                : query.isError ? <p role="alert" className="text-red-300 text-sm">{L("No se pudo calcular el reparto.", "Couldn't calculate the distribution.")}</p>
                : (
                    <>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="rounded-xl bg-white/5 p-3"><p className="text-xs text-white/50">{L("Propinas", "Tips")}</p><p className="text-lg font-bold text-emerald-300">{money(data?.tips)}</p></div>
                            <div className="rounded-xl bg-white/5 p-3"><p className="text-xs text-white/50">{L("Cargos por servicio", "Service charges")}</p><p className="text-lg font-bold">{money(data?.serviceCharges)}{!data?.includeServiceCharges && <span className="ml-2 text-xs text-white/40">{L("(no incluidos)", "(not included)")}</span>}</p></div>
                            <div className="rounded-xl bg-white/5 p-3"><p className="text-xs text-white/50">{L("Fondo a repartir", "Pool to distribute")}</p><p className="text-lg font-bold text-sky-300">{money(data?.pool)}</p></div>
                        </div>
                        {data?.undistributed > 0 && <p className="text-sm text-amber-300">{L("No hay horas registradas en el reloj de asistencia para este período, así que el fondo quedó sin repartir.", "There are no time clock hours for this period, so the pool wasn't distributed.")}</p>}
                        {rows.length > 0 && (
                            <table className="w-full text-sm">
                                <thead className="text-white/50 text-left"><tr>
                                    <th className="py-2 pr-3">{L("Empleado", "Employee")}</th><th className="py-2 pr-3">{L("Rol", "Role")}</th>
                                    <th className="py-2 pr-3 text-right">{L("Horas", "Hours")}</th><th className="py-2 pr-3 text-right">{L("Peso", "Weight")}</th>
                                    <th className="py-2 pr-3 text-right">%</th><th className="py-2 text-right">{L("Le toca", "Share")}</th>
                                </tr></thead>
                                <tbody>
                                    {rows.map((r) => (
                                        <tr key={r.userId} className={`border-t border-white/5 ${r.excluded ? "opacity-50" : ""}`}>
                                            <td className="py-2 pr-3 text-white">{r.name}</td>
                                            <td className="py-2 pr-3 text-white/70">{roleName(r.role)}{r.excluded ? ` · ${L("no participa", "not eligible")}` : ""}</td>
                                            <td className="py-2 pr-3 text-right">{r.hours}</td>
                                            <td className="py-2 pr-3 text-right">{r.weight}</td>
                                            <td className="py-2 pr-3 text-right">{r.percent}%</td>
                                            <td className="py-2 text-right font-semibold text-emerald-300">{money(r.share)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </>
                )}
        </div>
    );
}

TipPoolPanel.propTypes = { from: PropTypes.string.isRequired, to: PropTypes.string.isRequired, money: PropTypes.func.isRequired };
