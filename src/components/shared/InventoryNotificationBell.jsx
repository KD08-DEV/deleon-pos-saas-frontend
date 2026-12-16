import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Bell, CalendarClock, PackageMinus, PackageX } from "lucide-react";
import api from "../../lib/api";

const SEEN_KEY = "deleonsoft_inventory_alerts_seen";
const POLL_MS = 2 * 60 * 1000;

const KIND_META = {
    expired: { icon: AlertTriangle, cls: "text-red-300", badge: "bg-red-500/15 text-red-300 border-red-500/30" },
    out_of_stock: { icon: PackageX, cls: "text-red-300", badge: "bg-red-500/15 text-red-300 border-red-500/30" },
    expiring: { icon: CalendarClock, cls: "text-amber-200", badge: "bg-amber-500/15 text-amber-200 border-amber-500/30" },
    low_stock: { icon: PackageMinus, cls: "text-sky-300", badge: "bg-sky-500/15 text-sky-200 border-sky-500/30" },
};

const SECTIONS = [
    { key: "expiry", kinds: ["expired", "expiring"], labelKey: "header.alerts.sections.expiry" },
    { key: "stock", kinds: ["out_of_stock", "low_stock"], labelKey: "header.alerts.sections.stock" },
];

const readSeen = (scopeKey) => {
    try {
        const all = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}");
        return new Set(Array.isArray(all?.[scopeKey]) ? all[scopeKey] : []);
    } catch {
        return new Set();
    }
};

const writeSeen = (scopeKey, ids) => {
    try {
        const all = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}");
        all[scopeKey] = [...ids].slice(-500);
        localStorage.setItem(SEEN_KEY, JSON.stringify(all));
    } catch {
        /* sin localStorage: el contador simplemente no se marca como visto */
    }
};

const fmtQty = (n) => {
    const v = Number(n || 0);
    return Number.isInteger(v) ? String(v) : v.toFixed(2);
};

/**
 * Campanita del header: stock bajo, agotados, vencidos y por vencer.
 * Consulta /api/inventory/alerts cada 2 minutos (no solo al abrirla),
 * para que el contador esté siempre al día.
 */
export default function InventoryNotificationBell({ enabled, tenantKey = "default" }) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const ref = useRef(null);
    const [open, setOpen] = useState(false);
    const [seen, setSeen] = useState(() => readSeen(tenantKey));

    useEffect(() => setSeen(readSeen(tenantKey)), [tenantKey]);

    const alertsQuery = useQuery({
        queryKey: ["inventory/alerts", tenantKey],
        enabled: Boolean(enabled),
        queryFn: async () => {
            const res = await api.get("/api/inventory/alerts");
            return {
                alerts: Array.isArray(res?.data?.alerts) ? res.data.alerts : [],
                counts: res?.data?.counts || {},
            };
        },
        refetchInterval: POLL_MS,
        refetchOnWindowFocus: true,
        staleTime: 30_000,
        retry: (count, error) => error?.response?.status !== 403 && count < 1,
    });

    // 403 = el plan o el rol no tiene inventario: la campanita queda inactiva.
    const forbidden = alertsQuery.error?.response?.status === 403;
    const active = Boolean(enabled) && !forbidden;

    useEffect(() => {
        const onClick = (event) => {
            if (ref.current && !ref.current.contains(event.target)) setOpen(false);
        };
        document.addEventListener("mousedown", onClick);
        return () => document.removeEventListener("mousedown", onClick);
    }, []);

    const alerts = useMemo(() => alertsQuery.data?.alerts || [], [alertsQuery.data]);
    const unseenCount = alerts.filter((a) => !seen.has(a.id)).length;
    const hasCritical = alerts.some((a) => a.severity === "critical" && !seen.has(a.id));

    const markAllSeen = () => {
        const next = new Set(alerts.map((a) => a.id));
        setSeen(next);
        writeSeen(tenantKey, next);
    };

    const goTo = (inventoryTab) => {
        setOpen(false);
        markAllSeen();
        const params = new URLSearchParams({ tab: "inventory-stock" });
        if (inventoryTab) params.set("inventoryTab", inventoryTab);
        navigate(`/admin?${params.toString()}`);
        try {
            window.dispatchEvent(new CustomEvent("deleonsoft:inventory-tab", { detail: inventoryTab || "stock" }));
        } catch {
            /* navegadores viejos */
        }
    };

    const describe = (alert) => {
        if (alert.kind === "expired") return t("header.alerts.expired", { qty: fmtQty(alert.qty), unit: alert.unit || "", days: Math.abs(Number(alert.daysLeft || 0)) });
        if (alert.kind === "expiring") return Number(alert.daysLeft) <= 0
            ? t("header.alerts.expiresToday", { qty: fmtQty(alert.qty), unit: alert.unit || "" })
            : t("header.alerts.expiring", { qty: fmtQty(alert.qty), unit: alert.unit || "", days: alert.daysLeft });
        if (alert.kind === "out_of_stock") return t("header.alerts.outOfStock", { min: fmtQty(alert.stockMin), unit: alert.unit || "" });
        return t("header.alerts.lowStock", { qty: fmtQty(alert.qty), min: fmtQty(alert.stockMin), unit: alert.unit || "" });
    };

    return (
        <div className="relative" ref={ref}>
            <button
                type="button"
                onClick={() => active && setOpen((v) => !v)}
                disabled={!active}
                title={active ? t("header.inventoryNotifications") : t("header.inventoryPlanRequired")}
                className={`relative bg-gradient-to-br from-[#1f1f1f] to-[#252525] rounded-xl p-3 border transition-all duration-200 group ${
                    active
                        ? "cursor-pointer border-[#2a2a2a]/50 hover:border-sky-500/50 hover:scale-105 active:scale-95"
                        : "border-[#2a2a2a]/30 opacity-60 cursor-not-allowed"
                }`}
            >
                <Bell className={`text-xl transition-colors ${unseenCount > 0 ? "text-sky-300" : "text-[#f5f5f5]"} group-hover:text-sky-400`} />
                {active && unseenCount > 0 && (
                    <span className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-bold flex items-center justify-center border border-black/40 ${hasCritical ? "bg-red-500 text-white" : "bg-sky-500 text-black"}`}>
                        {unseenCount > 99 ? "99+" : unseenCount}
                    </span>
                )}
            </button>

            <AnimatePresence>
                {open && active && (
                    <motion.div
                        initial={{ opacity: 0, y: -10, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -10, scale: 0.98 }}
                        transition={{ duration: 0.18 }}
                        className="absolute right-0 mt-2 w-[22rem] max-w-[92vw] bg-gradient-to-br from-[#1f1f1f] to-[#252525] rounded-xl shadow-2xl border border-[#2a2a2a]/50 overflow-hidden z-50"
                    >
                        <div className="px-4 py-3 border-b border-[#2a2a2a]/50 flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-[#f5f5f5]">{t("header.alerts.title")}</p>
                            {alerts.length > 0 && (
                                <button type="button" onClick={markAllSeen} className="text-xs text-sky-400 hover:text-sky-300">
                                    {t("header.alerts.markSeen")}
                                </button>
                            )}
                        </div>

                        <div className="max-h-96 overflow-auto">
                            {alertsQuery.isLoading ? (
                                <div className="px-4 py-4 text-sm text-[#ababab]">{t("header.loading")}</div>
                            ) : alertsQuery.isError ? (
                                <div className="px-4 py-4 text-sm text-[#ababab]">{t("header.alerts.loadError")}</div>
                            ) : alerts.length === 0 ? (
                                <div className="px-4 py-4 text-sm text-[#ababab]">{t("header.alerts.empty")}</div>
                            ) : (
                                SECTIONS.map((section) => {
                                    const rows = alerts.filter((a) => section.kinds.includes(a.kind));
                                    if (!rows.length) return null;
                                    return (
                                        <div key={section.key}>
                                            <div className="px-4 pt-3 pb-1 text-[11px] uppercase tracking-wide text-[#8a8a8a] flex items-center justify-between">
                                                <span>{t(section.labelKey)}</span>
                                                <span>{rows.length}</span>
                                            </div>
                                            {rows.slice(0, 15).map((alert) => {
                                                const meta = KIND_META[alert.kind] || KIND_META.low_stock;
                                                const Icon = meta.icon;
                                                return (
                                                    <button
                                                        key={alert.id}
                                                        type="button"
                                                        onClick={() => goTo(section.key === "expiry" ? "lots" : "stock")}
                                                        className={`w-full text-left px-4 py-3 hover:bg-sky-500/10 transition-colors border-b border-[#2a2a2a]/30 ${seen.has(alert.id) ? "opacity-70" : ""}`}
                                                    >
                                                        <div className="flex items-start gap-3">
                                                            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${meta.cls}`} />
                                                            <div className="min-w-0 flex-1">
                                                                <p className="text-sm text-[#f5f5f5] font-semibold truncate">{alert.itemName}</p>
                                                                <p className="text-xs text-[#ababab]">{describe(alert)}</p>
                                                            </div>
                                                            <span className={`text-[10px] px-1.5 py-0.5 rounded border whitespace-nowrap ${meta.badge}`}>
                                                                {t(`header.alerts.kinds.${alert.kind}`)}
                                                            </span>
                                                        </div>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        <div className="px-4 py-3 flex items-center justify-between gap-2">
                            <button type="button" onClick={() => goTo("lots")} className="text-sm font-semibold text-sky-400 hover:text-sky-300">
                                {t("header.alerts.viewExpirations")}
                            </button>
                            <button type="button" onClick={() => goTo("stock")} className="text-sm text-[#ababab] hover:text-white">
                                {t("header.viewInventory")}
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
