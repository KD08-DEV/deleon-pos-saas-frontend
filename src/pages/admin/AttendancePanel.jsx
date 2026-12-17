import { useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import useTenant from "../../hooks/useTenant";
import { getTenantLocalization, formatDate, formatTime, formatMoney } from "../../lib/localization";
import { timeClockApi, clockError, formatHours, thisWeekRange, toZonedInput, fromZonedInput } from "../../lib/timeClock";

// Asistencia: horas por empleado (regulares y extra), registros de entrada/salida,
// correcciones auditadas, registros manuales y exportación para nómina.
function EntryEditor({ entry, employees, timezone, L, english, onClose, onSaved }) {
    const isNew = !entry;
    const [userId, setUserId] = useState(entry?.userId ? String(entry.userId) : "");
    const [inAt, setInAt] = useState(toZonedInput(entry?.clockInAt, timezone));
    const [outAt, setOutAt] = useState(toZonedInput(entry?.clockOutAt, timezone));
    const [breakMinutes, setBreakMinutes] = useState(String(entry?.manualBreakMinutes ?? 0));
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const lock = useRef(false);

    const save = async () => {
        if (lock.current) return;
        if (isNew && !userId) { setError(L("Elige el empleado.", "Choose the employee.")); return; }
        const clockInAt = fromZonedInput(inAt, timezone);
        const clockOutAt = outAt ? fromZonedInput(outAt, timezone) : null;
        if (!clockInAt) { setError(L("Indica la hora de entrada.", "Enter the clock-in time.")); return; }
        lock.current = true; setBusy(true); setError("");
        try {
            const body = { clockInAt: clockInAt.toISOString(), clockOutAt: clockOutAt ? clockOutAt.toISOString() : undefined, breakMinutes: Number(breakMinutes) || 0, reason };
            if (isNew) await timeClockApi.addEntry({ ...body, userId });
            else await timeClockApi.editEntry(entry._id, body);
            onSaved();
        } catch (e) {
            setError(clockError(e, english));
        } finally {
            lock.current = false; setBusy(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
            <section role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl border border-white/10 bg-[#151515] p-5 text-white shadow-2xl space-y-3">
                <h3 className="text-lg font-bold">{isNew ? L("Registro manual", "Manual entry") : L("Corregir registro", "Edit entry")}</h3>
                <p className="text-xs text-gray-400">{L("Horas en la zona horaria de la sucursal", "Times in the branch time zone")}: {timezone}</p>
                {isNew ? (
                    <label className="grid gap-1 text-sm">{L("Empleado", "Employee")}
                        <select value={userId} onChange={(e) => setUserId(e.target.value)} className="rounded bg-gray-800 p-2">
                            <option value="">{L("Selecciona…", "Select…")}</option>
                            {employees.map((m) => <option key={m.userId} value={m.userId}>{m.name} ({m.role})</option>)}
                        </select>
                    </label>
                ) : <p className="text-sm font-semibold">{entry.employeeName}</p>}
                <label className="grid gap-1 text-sm">{L("Entrada", "Clock in")}
                    <input type="datetime-local" value={inAt} onChange={(e) => setInAt(e.target.value)} className="rounded bg-gray-800 p-2" />
                </label>
                <label className="grid gap-1 text-sm">{L("Salida", "Clock out")}
                    <input type="datetime-local" value={outAt} onChange={(e) => setOutAt(e.target.value)} className="rounded bg-gray-800 p-2" />
                </label>
                <label className="grid gap-1 text-sm">{L("Descanso adicional (minutos)", "Extra break (minutes)")}
                    <input type="number" min="0" max="600" value={breakMinutes} onChange={(e) => setBreakMinutes(e.target.value)} className="rounded bg-gray-800 p-2" />
                </label>
                <label className="grid gap-1 text-sm">{L("Motivo (queda en el historial)", "Reason (kept in the history)")}
                    <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder={L("Ej: olvidó marcar la salida", "E.g.: forgot to clock out")} className="rounded bg-gray-800 p-2" />
                </label>
                {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
                <div className="flex gap-3 pt-1">
                    <button type="button" disabled={busy} onClick={onClose} className="flex-1 rounded-xl border border-white/15 bg-[#232323] py-2.5 font-semibold">{L("Cancelar", "Cancel")}</button>
                    <button type="button" disabled={busy} onClick={save} className="flex-1 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-500 py-2.5 font-semibold disabled:opacity-50">{busy ? L("Guardando…", "Saving…") : L("Guardar", "Save")}</button>
                </div>
            </section>
        </div>
    );
}
EntryEditor.propTypes = { entry: PropTypes.object, employees: PropTypes.array.isRequired, timezone: PropTypes.string.isRequired, L: PropTypes.func.isRequired, english: PropTypes.bool, onClose: PropTypes.func.isRequired, onSaved: PropTypes.func.isRequired };

function RateCell({ row, L, english, onSaved }) {
    const [value, setValue] = useState(row.hourlyRate ?? "");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const changed = String(value) !== String(row.hourlyRate ?? "");
    const save = async () => {
        setBusy(true); setError("");
        try { await timeClockApi.setRate(row.userId, value === "" ? null : Number(value)); onSaved(); }
        catch (e) { setError(clockError(e, english)); }
        finally { setBusy(false); }
    };
    return (
        <div className="flex items-center gap-1">
            <input type="number" min="0" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} aria-label={L("Pago por hora", "Hourly rate")} className="w-20 rounded bg-gray-800 p-1 text-right" />
            {changed && <button type="button" disabled={busy} onClick={save} className="rounded bg-sky-600 px-2 py-1 text-xs">{L("Guardar", "Save")}</button>}
            {error && <span className="text-xs text-red-300">{error}</span>}
        </div>
    );
}
RateCell.propTypes = { row: PropTypes.object.isRequired, L: PropTypes.func.isRequired, english: PropTypes.bool, onSaved: PropTypes.func.isRequired };

export default function AttendancePanel() {
    const { i18n } = useTranslation();
    const english = String(i18n.resolvedLanguage || i18n.language || "es").startsWith("en");
    const L = (es, en) => (english ? en : es);
    const qc = useQueryClient();
    const { tenantInfo } = useTenant();
    const localization = getTenantLocalization(tenantInfo);
    const timezone = localization.timezone;
    const initial = useMemo(() => thisWeekRange(timezone), [timezone]);
    const [range, setRange] = useState(initial);
    const [draft, setDraft] = useState(initial);
    const [daily, setDaily] = useState(false);
    const [editing, setEditing] = useState(null); // null | "new" | entry

    const params = { ...range, ...(daily ? { dailyOvertimeHours: 8 } : {}) };
    const summary = useQuery({ queryKey: ["time-clock", "summary", params], queryFn: () => timeClockApi.summary(params), staleTime: 0 });
    const entries = useQuery({ queryKey: ["time-clock", "entries", range], queryFn: () => timeClockApi.entries(range), staleTime: 0 });
    const employees = useQuery({ queryKey: ["time-clock", "employees"], queryFn: timeClockApi.employees, staleTime: 60000 });
    const zone = summary.data?.range?.timezone || timezone;
    const rows = summary.data?.data || [];
    const money = (n) => formatMoney(n, localization);
    const refresh = () => qc.invalidateQueries({ queryKey: ["time-clock"] });

    const exportCsv = () => {
        const header = ["Employee", "Role", "Days", "Regular hours", "Overtime hours", "Total hours", "Break minutes", "Hourly rate", "Estimated pay"];
        const lines = rows.map((r) => [r.employeeName, r.roleName, r.days, r.regularHours, r.overtimeHours, r.totalHours, r.breakMinutes, r.hourlyRate ?? "", r.estimatedPay ?? ""]);
        const csv = [header, ...lines].map((cols) => cols.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
        const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
        const a = document.createElement("a");
        a.href = url; a.download = `timesheet_${range.from}_${range.to}.csv`; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const totals = rows.reduce((t, r) => ({ reg: t.reg + r.regularHours, ot: t.ot + r.overtimeHours, pay: t.pay + (r.estimatedPay || 0) }), { reg: 0, ot: 0, pay: 0 });

    return (
        <section className="space-y-5 text-white">
            <div>
                <h2 className="text-2xl font-bold">{L("Asistencia", "Attendance")}</h2>
                <p className="text-sm text-gray-400">{L("Cada empleado marca su entrada, descansos y salida con el reloj del encabezado. Horas extra: lo que pase de 40 horas por semana (lunes a domingo), a 1.5x.", "Each employee clocks in, takes breaks and clocks out with the clock in the header. Overtime: hours over 40 per week (Monday–Sunday), at 1.5x.")}</p>
            </div>

            <div className="flex flex-wrap items-end gap-3 rounded-xl border border-white/10 bg-[#171717] p-4">
                <label className="grid gap-1 text-sm">{L("Desde", "From")}<input type="date" value={draft.from} onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))} className="rounded bg-gray-800 p-2" /></label>
                <label className="grid gap-1 text-sm">{L("Hasta", "To")}<input type="date" value={draft.to} onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))} className="rounded bg-gray-800 p-2" /></label>
                <button type="button" onClick={() => setRange(draft)} className="rounded-lg bg-sky-500 px-4 py-2 font-semibold text-black">{L("Aplicar", "Apply")}</button>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={daily} onChange={(e) => setDaily(e.target.checked)} />{L("Extra diaria después de 8 h (ej. California)", "Daily overtime after 8 h (e.g. California)")}</label>
                <div className="ml-auto flex gap-2">
                    <button type="button" onClick={() => setEditing("new")} className="rounded-lg border border-white/15 px-3 py-2 text-sm">{L("Registro manual", "Manual entry")}</button>
                    <button type="button" disabled={!rows.length} onClick={exportCsv} className="rounded-lg border border-emerald-500/50 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200 disabled:opacity-40">{L("Exportar para nómina (CSV)", "Export for payroll (CSV)")}</button>
                </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-white/10">
                <table className="w-full text-sm">
                    <thead className="bg-white/5 text-left text-gray-300"><tr>
                        <th className="p-3">{L("Empleado", "Employee")}</th><th className="p-3">{L("Días", "Days")}</th>
                        <th className="p-3">{L("Regulares", "Regular")}</th><th className="p-3">{L("Extra", "Overtime")}</th>
                        <th className="p-3">{L("Descanso", "Breaks")}</th><th className="p-3">{L("Pago/hora", "Rate/hour")}</th><th className="p-3">{L("Pago estimado", "Estimated pay")}</th>
                    </tr></thead>
                    <tbody>
                        {summary.isLoading && <tr><td className="p-3" colSpan={7}>{L("Cargando…", "Loading…")}</td></tr>}
                        {summary.isError && <tr><td className="p-3 text-red-300" colSpan={7}>{clockError(summary.error, english)}</td></tr>}
                        {!summary.isLoading && !rows.length && !summary.isError && <tr><td className="p-3 text-gray-400" colSpan={7}>{L("Sin registros en este período.", "No entries in this period.")}</td></tr>}
                        {rows.map((r) => (
                            <tr key={r.userId} className="border-t border-white/5">
                                <td className="p-3"><div className="font-medium">{r.employeeName}</div><div className="text-xs text-gray-400">{r.roleName}{r.openEntries ? ` · ${L("turno abierto", "open shift")}` : ""}</div></td>
                                <td className="p-3">{r.days}</td>
                                <td className="p-3">{formatHours(r.regularHours)}</td>
                                <td className={`p-3 ${r.overtimeHours > 0 ? "text-amber-300 font-semibold" : ""}`}>{formatHours(r.overtimeHours)}</td>
                                <td className="p-3">{r.breakMinutes} min</td>
                                <td className="p-3"><RateCell row={r} L={L} english={english} onSaved={refresh} /></td>
                                <td className="p-3">{r.estimatedPay === null ? "—" : money(r.estimatedPay)}</td>
                            </tr>
                        ))}
                    </tbody>
                    {rows.length > 0 && <tfoot className="border-t border-white/10 bg-white/5 font-semibold"><tr>
                        <td className="p-3">{L("Total", "Total")}</td><td />
                        <td className="p-3">{formatHours(totals.reg)}</td><td className="p-3">{formatHours(totals.ot)}</td><td /><td />
                        <td className="p-3">{money(totals.pay)}</td>
                    </tr></tfoot>}
                </table>
            </div>
            <p className="text-xs text-gray-500">{L("El pago estimado es una referencia (horas × pago por hora, extra a 1.5x). No incluye propinas, impuestos ni deducciones.", "Estimated pay is a reference (hours × rate, overtime at 1.5x). It doesn't include tips, taxes or deductions.")}</p>

            <div className="space-y-2">
                <h3 className="text-lg font-semibold">{L("Registros", "Entries")}</h3>
                {entries.isLoading ? <p>{L("Cargando…", "Loading…")}</p> : (
                    <div className="grid gap-2">
                        {(entries.data?.data || []).map((e) => (
                            <div key={e._id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#171717] p-3 text-sm">
                                <div>
                                    <p className="font-medium">{e.employeeName} <span className="text-xs text-gray-400">{formatDate(e.clockInAt, { ...localization, timezone: zone })}</span></p>
                                    <p className="text-xs text-gray-400">
                                        {formatTime(e.clockInAt, { ...localization, timezone: zone })} → {e.clockOutAt ? formatTime(e.clockOutAt, { ...localization, timezone: zone }) : <span className="text-emerald-300">{L("en turno", "on shift")}</span>}
                                        {" · "}{formatHours(e.workedHours)}
                                        {e.source === "manual" && <span className="ml-2 rounded bg-white/10 px-1">{L("manual", "manual")}</span>}
                                        {e.edits?.length > 0 && <span className="ml-2 rounded bg-amber-500/20 px-1 text-amber-200" title={e.edits.map((x) => `${x.byName}: ${x.reason}`).join("\n")}>{L("corregido", "edited")}</span>}
                                    </p>
                                </div>
                                <button type="button" onClick={() => setEditing(e)} className="rounded border border-white/15 px-3 py-1">{e.clockOutAt ? L("Corregir", "Edit") : L("Cerrar turno", "Close shift")}</button>
                            </div>
                        ))}
                        {!entries.data?.data?.length && <p className="text-sm text-gray-400">{L("Sin registros en este período.", "No entries in this period.")}</p>}
                    </div>
                )}
            </div>

            {editing && (
                <EntryEditor
                    entry={editing === "new" ? null : editing}
                    employees={employees.data || []}
                    timezone={zone}
                    L={L}
                    english={english}
                    onClose={() => setEditing(null)}
                    onSaved={() => { setEditing(null); refresh(); }}
                />
            )}
        </section>
    );
}
