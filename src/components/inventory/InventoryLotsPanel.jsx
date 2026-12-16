import { confirmDialog } from "../../lib/dialogs";
import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSnackbar } from "notistack";
import { useTranslation } from "react-i18next";
import { AlertTriangle, CalendarClock, PackageOpen, Search, Trash2 } from "lucide-react";
import api from "../../lib/api";
import { formatDate, formatDateTime } from "../../lib/localization";

const cardCls = "rounded-2xl border border-gray-800/30 bg-[#0b0b0b]/60 backdrop-blur";
const inputCls =
    "w-full px-4 py-3 border border-white/15 rounded-xl bg-[#151515] text-white text-sm placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-sky-500/50";

const STATUS_STYLES = {
    expired: "bg-red-500/15 text-red-300 border-red-500/30",
    expiring: "bg-amber-500/15 text-amber-200 border-amber-500/30",
    ok: "bg-emerald-500/15 text-emerald-200 border-emerald-500/30",
    no_expiry: "bg-white/5 text-white/60 border-white/10",
    consumed: "bg-white/5 text-white/40 border-white/10",
    discarded: "bg-white/5 text-white/40 border-white/10 line-through",
};

const STATUS_FILTERS = ["active", "expired", "expiring", "all"];

const fmtQty = (n) => {
    const v = Number(n || 0);
    return Number.isInteger(v) ? String(v) : v.toFixed(2);
};

/**
 * Entradas de inventario con fecha de vencimiento.
 * Cada entrada (lote) muestra: cuánto entró, cuánto queda (FIFO),
 * cuándo entró, cuándo vence y su estado.
 */
export default function InventoryLotsPanel({ tenantId, canUseInventory, localization, money }) {
    const { t } = useTranslation();
    const { enqueueSnackbar } = useSnackbar();
    const qc = useQueryClient();

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("active");
    const [selectedItemId, setSelectedItemId] = useState("");

    const lotsQuery = useQuery({
        queryKey: ["inventory/lots", tenantId],
        enabled: Boolean(canUseInventory && tenantId),
        queryFn: async () => {
            const res = await api.get("/api/inventory/lots");
            return Array.isArray(res?.data?.lots) ? res.data.lots : [];
        },
        staleTime: 30_000,
    });

    const discardMutation = useMutation({
        mutationFn: async (lotId) => {
            const res = await api.post(`/api/inventory/lots/${encodeURIComponent(lotId)}/discard`);
            return res.data;
        },
        onSuccess: async () => {
            enqueueSnackbar(t("inventoryPage.lots.messages.discarded"), { variant: "success" });
            await Promise.all([
                qc.invalidateQueries({ queryKey: ["inventory/lots"] }),
                qc.invalidateQueries({ queryKey: ["inventory/alerts"] }),
                qc.invalidateQueries({ queryKey: ["inventory/items"] }),
                qc.invalidateQueries({ queryKey: ["inventory/movements"] }),
            ]);
        },
        onError: (e) => {
            const code = e?.response?.data?.message || e?.message;
            enqueueSnackbar(`${t("inventoryPage.lots.messages.discardError")}${code ? `: ${code}` : ""}`, { variant: "error" });
        },
    });

    const lots = lotsQuery.data || [];

    const items = useMemo(() => {
        const map = new Map();
        lots.forEach((lot) => {
            const key = String(lot.itemId);
            if (!map.has(key)) map.set(key, { itemId: key, itemName: lot.itemName, unit: lot.unit, entries: 0, remaining: 0, expired: 0, expiring: 0 });
            const row = map.get(key);
            row.entries += 1;
            row.remaining += Number(lot.qtyRemaining || 0);
            if (lot.status === "expired") row.expired += 1;
            if (lot.status === "expiring") row.expiring += 1;
        });
        return [...map.values()].sort((a, b) => (b.expired - a.expired) || (b.expiring - a.expiring) || a.itemName.localeCompare(b.itemName));
    }, [lots]);

    const summary = useMemo(() => ({
        expired: lots.filter((l) => l.status === "expired").length,
        expiring: lots.filter((l) => l.status === "expiring").length,
        active: lots.filter((l) => Number(l.qtyRemaining || 0) > 0).length,
        total: lots.length,
    }), [lots]);

    const visibleLots = useMemo(() => {
        const q = search.trim().toLowerCase();
        return lots.filter((lot) => {
            if (selectedItemId && String(lot.itemId) !== selectedItemId) return false;
            if (q && !String(lot.itemName || "").toLowerCase().includes(q) && !String(lot.lotCode || "").toLowerCase().includes(q)) return false;
            if (statusFilter === "active") return Number(lot.qtyRemaining || 0) > 0;
            if (statusFilter === "expired") return lot.status === "expired";
            if (statusFilter === "expiring") return lot.status === "expiring";
            return true;
        });
    }, [lots, search, statusFilter, selectedItemId]);

    const statusLabel = (lot) => {
        if (lot.status === "expired") return t("inventoryPage.lots.status.expired", { days: Math.abs(Number(lot.daysLeft || 0)) });
        if (lot.status === "expiring") return Number(lot.daysLeft) <= 0
            ? t("inventoryPage.lots.status.expiresToday")
            : t("inventoryPage.lots.status.expiring", { days: lot.daysLeft });
        return t(`inventoryPage.lots.status.${lot.status}`);
    };

    if (lotsQuery.isLoading) {
        return <div className={`${cardCls} p-6 mt-4 text-white/60`}>{t("inventoryPage.lots.loading")}</div>;
    }

    return (
        <div className="mt-4 space-y-4">
            {/* RESUMEN */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <button type="button" onClick={() => setStatusFilter("expired")} className={`${cardCls} p-4 text-left border-red-500/20`}>
                    <div className="text-white/60 text-sm flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-red-400" />{t("inventoryPage.lots.summary.expired")}</div>
                    <div className="text-2xl font-bold text-red-300 mt-1">{summary.expired}</div>
                </button>
                <button type="button" onClick={() => setStatusFilter("expiring")} className={`${cardCls} p-4 text-left`}>
                    <div className="text-white/60 text-sm flex items-center gap-2"><CalendarClock className="w-4 h-4 text-amber-300" />{t("inventoryPage.lots.summary.expiring")}</div>
                    <div className="text-2xl font-bold text-amber-200 mt-1">{summary.expiring}</div>
                </button>
                <button type="button" onClick={() => setStatusFilter("active")} className={`${cardCls} p-4 text-left`}>
                    <div className="text-white/60 text-sm flex items-center gap-2"><PackageOpen className="w-4 h-4 text-sky-300" />{t("inventoryPage.lots.summary.active")}</div>
                    <div className="text-2xl font-bold text-white mt-1">{summary.active}</div>
                </button>
                <button type="button" onClick={() => setStatusFilter("all")} className={`${cardCls} p-4 text-left`}>
                    <div className="text-white/60 text-sm">{t("inventoryPage.lots.summary.total")}</div>
                    <div className="text-2xl font-bold text-white mt-1">{summary.total}</div>
                </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4">
                {/* PRODUCTOS */}
                <div className={`${cardCls} p-3 max-h-[560px] overflow-y-auto`}>
                    <div className="text-white/70 text-sm font-semibold px-2 mb-2">{t("inventoryPage.lots.byProduct")}</div>
                    <button
                        type="button"
                        onClick={() => setSelectedItemId("")}
                        className={`w-full text-left px-3 py-2 rounded-xl text-sm mb-1 ${!selectedItemId ? "bg-sky-500/15 text-sky-200" : "text-white/70 hover:bg-white/5"}`}
                    >
                        {t("inventoryPage.lots.allProducts")}
                    </button>
                    {items.map((row) => (
                        <button
                            key={row.itemId}
                            type="button"
                            onClick={() => setSelectedItemId(row.itemId)}
                            className={`w-full text-left px-3 py-2 rounded-xl text-sm mb-1 ${selectedItemId === row.itemId ? "bg-sky-500/15 text-sky-200" : "text-white/80 hover:bg-white/5"}`}
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="truncate">{row.itemName}</span>
                                <span className="flex gap-1">
                                    {row.expired > 0 && <span className="px-1.5 rounded bg-red-500/20 text-red-300 text-xs">{row.expired}</span>}
                                    {row.expiring > 0 && <span className="px-1.5 rounded bg-amber-500/20 text-amber-200 text-xs">{row.expiring}</span>}
                                </span>
                            </div>
                            <div className="text-white/40 text-xs">
                                {t("inventoryPage.lots.entriesCount", { count: row.entries })} · {fmtQty(row.remaining)} {row.unit || ""}
                            </div>
                        </button>
                    ))}
                    {!items.length && <div className="text-white/40 text-xs px-3 py-4">{t("inventoryPage.lots.empty")}</div>}
                </div>

                {/* ENTRADAS */}
                <div className={`${cardCls} p-4`}>
                    <div className="flex flex-col md:flex-row gap-3 mb-4">
                        <div className="relative flex-1">
                            <Search className="w-4 h-4 text-white/40 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                                className={`${inputCls} pl-9`}
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder={t("inventoryPage.lots.searchPlaceholder")}
                            />
                        </div>
                        <div className="flex gap-2 flex-wrap">
                            {STATUS_FILTERS.map((key) => (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() => setStatusFilter(key)}
                                    className={`px-3 py-2 rounded-xl text-sm border ${statusFilter === key ? "bg-sky-500/15 border-sky-500/30 text-sky-200" : "bg-white/5 border-white/10 text-white/70"}`}
                                >
                                    {t(`inventoryPage.lots.filters.${key}`)}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="text-white/50 text-left border-b border-white/10">
                                    <th className="py-2 pr-3">{t("inventoryPage.lots.columns.product")}</th>
                                    <th className="py-2 pr-3">{t("inventoryPage.lots.columns.receivedAt")}</th>
                                    <th className="py-2 pr-3 text-right">{t("inventoryPage.lots.columns.qtyIn")}</th>
                                    <th className="py-2 pr-3 text-right">{t("inventoryPage.lots.columns.qtyRemaining")}</th>
                                    <th className="py-2 pr-3">{t("inventoryPage.lots.columns.expiresAt")}</th>
                                    <th className="py-2 pr-3">{t("inventoryPage.lots.columns.status")}</th>
                                    <th className="py-2 pr-3 text-right">{t("inventoryPage.lots.columns.cost")}</th>
                                    <th className="py-2" />
                                </tr>
                            </thead>
                            <tbody>
                                {visibleLots.map((lot) => (
                                    <tr key={lot._id} className="border-b border-white/5 text-white/90">
                                        <td className="py-2 pr-3">
                                            <div className="font-medium">{lot.itemName}</div>
                                            {(lot.lotCode || lot.note) && (
                                                <div className="text-white/40 text-xs">{[lot.lotCode, lot.note].filter(Boolean).join(" · ")}</div>
                                            )}
                                        </td>
                                        <td className="py-2 pr-3 whitespace-nowrap">{formatDateTime(lot.receivedAt, localization)}</td>
                                        <td className="py-2 pr-3 text-right">{fmtQty(lot.qtyIn)} {lot.unit || ""}</td>
                                        <td className="py-2 pr-3 text-right font-semibold">{fmtQty(lot.qtyRemaining)} {lot.unit || ""}</td>
                                        <td className="py-2 pr-3 whitespace-nowrap">{lot.expiresAt ? formatDate(lot.expiresAt, localization) : "—"}</td>
                                        <td className="py-2 pr-3">
                                            <span className={`inline-block px-2 py-1 rounded-lg border text-xs ${STATUS_STYLES[lot.status] || STATUS_STYLES.no_expiry}`}>
                                                {statusLabel(lot)}
                                            </span>
                                        </td>
                                        <td className="py-2 pr-3 text-right whitespace-nowrap">{lot.unitCost != null ? money(lot.unitCost) : "—"}</td>
                                        <td className="py-2 text-right">
                                            {lot.status === "expired" && Number(lot.qtyRemaining) > 0 && (
                                                <button
                                                    type="button"
                                                    disabled={discardMutation.isPending}
                                                    onClick={async () => {
                                                        if (await confirmDialog({ danger: true, message: t("inventoryPage.lots.confirmDiscard", { qty: fmtQty(lot.qtyRemaining), unit: lot.unit || "", name: lot.itemName }) })) {
                                                            discardMutation.mutate(lot._id);
                                                        }
                                                    }}
                                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-500/15 text-red-300 border border-red-500/30 text-xs hover:bg-red-500/25"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                    {t("inventoryPage.lots.discard")}
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {!visibleLots.length && (
                            <div className="text-white/40 text-sm py-8 text-center">{t("inventoryPage.lots.emptyFiltered")}</div>
                        )}
                    </div>
                    <div className="text-white/35 text-xs mt-3">{t("inventoryPage.lots.fifoNote")}</div>
                </div>
            </div>
        </div>
    );
}
