import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { HandCoins, Download } from "lucide-react";
import api from "../../lib/api";
import useTenant from "../../hooks/useTenant";
import { formatMoney, getTenantLocalization, getTodayYMD } from "../../lib/localization";
import TipPoolPanel from "./TipPoolPanel";

const cardCls = "rounded-2xl border border-gray-800/30 bg-[#0b0b0b]/60 p-4";
const inputCls = "px-3 py-2 rounded-xl bg-[#151515] border border-white/15 text-white text-sm";

/**
 * Propinas por empleado (mesero = quien creó la orden, cajero = quien cobró).
 */
export default function TipsReport() {
    const { t } = useTranslation();
    const { tenantInfo } = useTenant();
    const localization = getTenantLocalization(tenantInfo);
    const money = (v) => formatMoney(Number(v || 0), localization);

    const today = getTodayYMD(localization);
    const [from, setFrom] = useState(today);
    const [to, setTo] = useState(today);
    const [groupBy, setGroupBy] = useState("waiter");

    const query = useQuery({
        queryKey: ["report/tips", from, to, groupBy],
        queryFn: async () => (await api.get("/api/order/report/tips", { params: { from, to, groupBy } })).data,
        staleTime: 15_000,
    });

    const employees = useMemo(() => query.data?.employees || [], [query.data]);
    const totals = query.data?.totals || { orders: 0, tips: 0, serviceCharges: 0, sales: 0 };

    const exportCsv = () => {
        const header = [t("tipsReport.columns.employee"), t("tipsReport.columns.orders"), t("tipsReport.columns.ordersWithTip"), t("tipsReport.columns.tips"), t("tipsReport.columns.serviceCharges"), t("tipsReport.columns.sales"), t("tipsReport.columns.tipPercent")];
        const lines = employees.map((e) => [e.name || t("tipsReport.unassigned"), e.orders, e.ordersWithTip, e.tips, e.serviceCharges, e.sales, e.tipPercentOfSales]);
        const csv = [header, ...lines].map((row) => row.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
        const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `propinas_${from}_${to}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
                <div>
                    <h2 className="text-xl font-bold text-white flex items-center gap-2">
                        <HandCoins className="w-5 h-5 text-sky-400" />
                        {t("tipsReport.title")}
                    </h2>
                    <p className="text-sm text-white/50 mt-1">{t("tipsReport.subtitle")}</p>
                </div>
                <div className="flex flex-wrap gap-2 items-end">
                    <label className="text-xs text-white/60">
                        {t("tipsReport.from")}
                        <input type="date" className={`${inputCls} block mt-1`} value={from} onChange={(e) => setFrom(e.target.value)} />
                    </label>
                    <label className="text-xs text-white/60">
                        {t("tipsReport.to")}
                        <input type="date" className={`${inputCls} block mt-1`} value={to} onChange={(e) => setTo(e.target.value)} />
                    </label>
                    <label className="text-xs text-white/60">
                        {t("tipsReport.groupBy")}
                        <select className={`${inputCls} block mt-1`} value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
                            <option value="waiter">{t("tipsReport.groupWaiter")}</option>
                            <option value="cashier">{t("tipsReport.groupCashier")}</option>
                        </select>
                    </label>
                    <button type="button" onClick={exportCsv} disabled={!employees.length} className="px-3 py-2 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-200 text-sm inline-flex items-center gap-2 disabled:opacity-40">
                        <Download className="w-4 h-4" /> CSV
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className={cardCls}><div className="text-white/60 text-sm">{t("tipsReport.columns.tips")}</div><div className="text-2xl font-bold text-emerald-300 mt-1">{money(totals.tips)}</div></div>
                <div className={cardCls}><div className="text-white/60 text-sm">{t("tipsReport.columns.serviceCharges")}</div><div className="text-2xl font-bold text-white mt-1">{money(totals.serviceCharges)}</div></div>
                <div className={cardCls}><div className="text-white/60 text-sm">{t("tipsReport.columns.sales")}</div><div className="text-2xl font-bold text-white mt-1">{money(totals.sales)}</div></div>
                <div className={cardCls}><div className="text-white/60 text-sm">{t("tipsReport.columns.orders")}</div><div className="text-2xl font-bold text-white mt-1">{totals.orders}</div></div>
            </div>

            <div className={`${cardCls} overflow-x-auto`}>
                {query.isLoading ? (
                    <div className="text-white/60 text-sm py-6">{t("tipsReport.loading")}</div>
                ) : query.isError ? (
                    <div className="text-red-300 text-sm py-6">{t("tipsReport.error")}</div>
                ) : !employees.length ? (
                    <div className="text-white/50 text-sm py-6 text-center">{t("tipsReport.empty")}</div>
                ) : (
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-white/50 text-left border-b border-white/10">
                                <th className="py-2 pr-3">{t("tipsReport.columns.employee")}</th>
                                <th className="py-2 pr-3 text-right">{t("tipsReport.columns.orders")}</th>
                                <th className="py-2 pr-3 text-right">{t("tipsReport.columns.ordersWithTip")}</th>
                                <th className="py-2 pr-3 text-right">{t("tipsReport.columns.tips")}</th>
                                <th className="py-2 pr-3 text-right">{t("tipsReport.columns.serviceCharges")}</th>
                                <th className="py-2 pr-3 text-right">{t("tipsReport.columns.sales")}</th>
                                <th className="py-2 text-right">{t("tipsReport.columns.tipPercent")}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {employees.map((e) => (
                                <tr key={String(e.userId || "none")} className="border-b border-white/5 text-white/90">
                                    <td className="py-2 pr-3">{e.name || t("tipsReport.unassigned")}</td>
                                    <td className="py-2 pr-3 text-right">{e.orders}</td>
                                    <td className="py-2 pr-3 text-right">{e.ordersWithTip}</td>
                                    <td className="py-2 pr-3 text-right font-semibold text-emerald-300">{money(e.tips)}</td>
                                    <td className="py-2 pr-3 text-right">{money(e.serviceCharges)}</td>
                                    <td className="py-2 pr-3 text-right">{money(e.sales)}</td>
                                    <td className="py-2 text-right">{e.tipPercentOfSales}%</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            <TipPoolPanel from={from} to={to} money={money} />
        </div>
    );
}
