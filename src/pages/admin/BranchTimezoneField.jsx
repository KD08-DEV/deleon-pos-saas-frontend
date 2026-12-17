import { useState } from "react";
import PropTypes from "prop-types";
import api from "../../lib/api";

// Zona horaria propia de una sucursal (EE. UU. tiene varias). Vacío = la de la empresa.
// Define qué día es "hoy" para la caja, los reportes y los vencimientos de esa sede.
const ZONES = [
    ["America/New_York", "Eastern (New York, Miami)"],
    ["America/Chicago", "Central (Chicago, Houston)"],
    ["America/Denver", "Mountain (Denver)"],
    ["America/Phoenix", "Arizona (Phoenix)"],
    ["America/Los_Angeles", "Pacific (Los Angeles)"],
    ["America/Anchorage", "Alaska"],
    ["Pacific/Honolulu", "Hawaii"],
    ["America/Puerto_Rico", "Puerto Rico"],
    ["America/Santo_Domingo", "Santo Domingo"],
];

export default function BranchTimezoneField({ branch, companyTimezone, L, onSaved }) {
    const [value, setValue] = useState(branch.timezone || "");
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState(null);
    const options = ZONES.some(([z]) => z === value) || !value ? ZONES : [[value, value], ...ZONES];

    const save = async () => {
        if (busy) return;
        setBusy(true);
        setMessage(null);
        try {
            await api.patch(`/api/clients/${encodeURIComponent(branch.clientId)}`, { timezone: value });
            setMessage({ ok: true, text: L("Zona horaria guardada. Entra de nuevo a la sucursal para verla aplicada.", "Time zone saved. Switch into the branch again to see it applied.") });
            onSaved?.();
        } catch (e) {
            setMessage({ ok: false, text: e?.response?.data?.code === "INVALID_TIMEZONE" ? L("Zona horaria no válida.", "Invalid time zone.") : L("No se pudo guardar la zona horaria.", "Could not save the time zone.") });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="mt-3 w-full rounded-xl border border-white/10 bg-black/20 p-4 space-y-2">
            <h4 className="font-semibold">{L("Zona horaria de esta sucursal", "Time zone for this branch")}</h4>
            <p className="text-xs text-gray-400">{L("Define qué día es \"hoy\" para la caja, los reportes y los vencimientos. Déjala en blanco para usar la de la empresa", "Defines what \"today\" is for the register, reports and expirations. Leave it blank to use the company's")}{companyTimezone ? ` (${companyTimezone})` : ""}.</p>
            <div className="flex flex-wrap items-center gap-2">
                <select value={value} disabled={busy} onChange={(e) => setValue(e.target.value)} aria-label={L("Zona horaria", "Time zone")} className="rounded bg-gray-800 p-2 text-sm">
                    <option value="">{L("La de la empresa", "Company time zone")}</option>
                    {options.map(([zone, label]) => <option key={zone} value={zone}>{label}</option>)}
                </select>
                <button type="button" onClick={save} disabled={busy || value === (branch.timezone || "")} className="rounded bg-sky-500 px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">
                    {busy ? L("Guardando…", "Saving…") : L("Guardar", "Save")}
                </button>
            </div>
            {message && <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-emerald-300" : "text-red-300"}`}>{message.text}</p>}
        </div>
    );
}

BranchTimezoneField.propTypes = {
    branch: PropTypes.object.isRequired,
    companyTimezone: PropTypes.string,
    L: PropTypes.func.isRequired,
    onSaved: PropTypes.func,
};
