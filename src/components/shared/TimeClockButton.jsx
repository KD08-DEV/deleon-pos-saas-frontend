import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Clock } from "lucide-react";
import { timeClockApi, clockError, formatHours } from "../../lib/timeClock";
import { confirmDialog } from "../../lib/dialogs";
import useTenant from "../../hooks/useTenant";
import { getTenantLocalization, formatTime } from "../../lib/localization";

// Reloj de entrada/salida en el encabezado: cada empleado marca su turno y descansos.
export default function TimeClockButton() {
    const { i18n } = useTranslation();
    const english = String(i18n.resolvedLanguage || i18n.language || "es").startsWith("en");
    const L = (es, en) => (english ? en : es);
    const qc = useQueryClient();
    const { tenantInfo } = useTenant();
    const localization = getTenantLocalization(tenantInfo);
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const ref = useRef(null);
    const lock = useRef(false);

    const { data } = useQuery({
        queryKey: ["time-clock", "me"],
        queryFn: timeClockApi.me,
        refetchInterval: 60000,
        refetchOnWindowFocus: true,
        retry: false,
    });
    const entry = data?.open || null;
    const state = !entry ? "off" : entry.onBreak ? "break" : "working";

    useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
        document.addEventListener("mousedown", onDown);
        return () => document.removeEventListener("mousedown", onDown);
    }, [open]);

    const run = async (action) => {
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        setError("");
        try {
            if (action === "out") {
                const ok = await confirmDialog({
                    title: L("¿Marcar salida?", "Clock out?"),
                    message: L(`Llevas ${formatHours(entry?.workedHours)} trabajadas en este turno.`, `You've worked ${formatHours(entry?.workedHours)} this shift.`),
                    confirmText: L("Sí, marcar salida", "Yes, clock out"),
                    cancelText: L("Volver", "Back"),
                });
                if (!ok) return;
            }
            const fn = { in: timeClockApi.clockIn, out: timeClockApi.clockOut, breakStart: timeClockApi.breakStart, breakEnd: timeClockApi.breakEnd }[action];
            await fn();
            await qc.invalidateQueries({ queryKey: ["time-clock"] });
        } catch (e) {
            setError(clockError(e, english));
            await qc.invalidateQueries({ queryKey: ["time-clock", "me"] });
        } finally {
            lock.current = false;
            setBusy(false);
        }
    };

    const dot = state === "working" ? "bg-emerald-400" : state === "break" ? "bg-amber-400" : "bg-gray-500";
    const statusText = state === "working"
        ? L("Trabajando", "Clocked in")
        : state === "break" ? L("En descanso", "On break") : L("Fuera de turno", "Clocked out");

    return (
        <div className="relative" ref={ref}>
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                title={L("Reloj de asistencia", "Time clock")}
                aria-label={`${L("Reloj de asistencia", "Time clock")}: ${statusText}`}
                className="relative bg-gradient-to-br from-[#1f1f1f] to-[#252525] rounded-xl p-3 border border-[#2a2a2a]/50 hover:border-sky-500/50 hover:scale-105 active:scale-95 transition-all duration-200"
            >
                <Clock className="w-5 h-5 text-[#f5f5f5]" />
                <span className={`absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full ${dot}`} />
            </button>
            {open && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-white/10 bg-[#151515] p-4 text-white shadow-2xl z-50 space-y-3">
                    <div>
                        <p className="text-xs uppercase tracking-wide text-gray-400">{L("Reloj de asistencia", "Time clock")}</p>
                        <p className="flex items-center gap-2 text-lg font-bold"><span className={`h-2.5 w-2.5 rounded-full ${dot}`} />{statusText}</p>
                        {entry && <p className="text-xs text-gray-400">{L("Entrada", "In")}: {formatTime(entry.clockInAt, localization)} · {L("Turno", "Shift")}: {formatHours(entry.workedHours)}</p>}
                        {data?.otherBranch && <p className="text-xs text-amber-300">{L("Tu turno abierto es de otra sucursal.", "Your open shift is in another branch.")}</p>}
                        <p className="text-xs text-gray-400">{L("Hoy", "Today")}: {formatHours(data?.todayHours)}</p>
                    </div>
                    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
                    <div className="grid gap-2">
                        {state === "off" && (
                            <button type="button" disabled={busy} onClick={() => run("in")} className="rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 py-2.5 font-semibold disabled:opacity-50">{L("Marcar entrada", "Clock in")}</button>
                        )}
                        {state === "working" && (
                            <button type="button" disabled={busy} onClick={() => run("breakStart")} className="rounded-xl border border-amber-500/50 bg-amber-500/10 py-2.5 font-semibold text-amber-200 disabled:opacity-50">{L("Iniciar descanso", "Start break")}</button>
                        )}
                        {state === "break" && (
                            <button type="button" disabled={busy} onClick={() => run("breakEnd")} className="rounded-xl bg-gradient-to-r from-sky-500 to-cyan-500 py-2.5 font-semibold disabled:opacity-50">{L("Terminar descanso", "End break")}</button>
                        )}
                        {state !== "off" && (
                            <button type="button" disabled={busy} onClick={() => run("out")} className="rounded-xl border border-red-500/40 bg-red-500/10 py-2.5 font-semibold text-red-200 disabled:opacity-50">{L("Marcar salida", "Clock out")}</button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
