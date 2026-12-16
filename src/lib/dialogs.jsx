import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import i18n from "i18next";

// Diálogos modernos para reemplazar window.confirm / window.alert (que muestran
// el aviso viejo del navegador). Uso:
//   if (!(await confirmDialog({ title, message, danger: true }))) return;
//   await alertDialog({ title, message });
// Regla del proyecto: nunca usar confirm(), alert() ni prompt() del navegador.

const isEnglish = () => String(i18n?.language || document?.documentElement?.lang || "es").toLowerCase().startsWith("en");
const labels = () => (isEnglish()
    ? { confirm: "Confirm", cancel: "Cancel", ok: "OK", confirmTitle: "Please confirm", alertTitle: "Notice" }
    : { confirm: "Confirmar", cancel: "Cancelar", ok: "Entendido", confirmTitle: "Confirmar acción", alertTitle: "Aviso" });

function Dialog({ kind, title, message, confirmText, cancelText, danger, onClose }) {
    const confirmRef = useRef(null);
    useEffect(() => {
        confirmRef.current?.focus();
        const onKey = (e) => {
            if (e.key === "Escape") { e.preventDefault(); onClose(kind === "alert"); }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [kind, onClose]);
    const l = labels();
    return (
        <div
            className="fixed inset-0 z-[2147483600] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
            onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(kind === "alert"); }}
        >
            <section
                role={kind === "alert" ? "alertdialog" : "dialog"}
                aria-modal="true"
                aria-label={title || (kind === "alert" ? l.alertTitle : l.confirmTitle)}
                className={`w-full max-w-md rounded-2xl border ${danger ? "border-red-500/30" : "border-white/10"} bg-[#151515] p-5 text-white shadow-2xl space-y-3`}
            >
                <h3 className="text-lg font-bold">{title || (kind === "alert" ? l.alertTitle : l.confirmTitle)}</h3>
                {message && <p className="text-sm leading-relaxed text-white/70 whitespace-pre-line">{message}</p>}
                <div className="flex gap-3 pt-2">
                    {kind === "confirm" && (
                        <button
                            type="button"
                            onClick={() => onClose(false)}
                            className="flex-1 rounded-xl border border-white/15 bg-[#232323] py-2.5 font-semibold text-white/85 hover:bg-[#2c2c2c]"
                        >
                            {cancelText || l.cancel}
                        </button>
                    )}
                    <button
                        ref={confirmRef}
                        type="button"
                        onClick={() => onClose(true)}
                        className={`flex-1 rounded-xl py-2.5 font-semibold text-white shadow-lg ${danger
                            ? "bg-gradient-to-r from-red-500 to-red-600 hover:from-red-400 hover:to-red-500"
                            : "bg-gradient-to-r from-sky-500 to-cyan-500 hover:from-sky-400 hover:to-cyan-400"}`}
                    >
                        {confirmText || (kind === "alert" ? l.ok : l.confirm)}
                    </button>
                </div>
            </section>
        </div>
    );
}

function open(kind, options = {}) {
    const opts = typeof options === "string" ? { message: options } : options || {};
    return new Promise((resolve) => {
        const host = document.createElement("div");
        document.body.appendChild(host);
        const root = createRoot(host);
        let done = false;
        const onClose = (value) => {
            if (done) return;
            done = true;
            root.unmount();
            host.remove();
            resolve(kind === "alert" ? undefined : Boolean(value));
        };
        root.render(<Dialog kind={kind} {...opts} onClose={onClose} />);
    });
}

/** Pregunta moderna. Devuelve una promesa con true (confirmó) o false. */
export const confirmDialog = (options) => open("confirm", options);

/** Aviso moderno con un solo botón. Devuelve una promesa que se resuelve al cerrar. */
export const alertDialog = (options) => open("alert", options);
