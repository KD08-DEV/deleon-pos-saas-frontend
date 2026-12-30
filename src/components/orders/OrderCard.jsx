import { confirmDialog } from "../../lib/dialogs";
import { tableOperationMessage } from "../../lib/tableOperations";
import useRncLookup from "../../hooks/useRncLookup";
import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    memo,
} from "react";
import { useSnackbar } from "notistack";
import { useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";

import { updateOrder } from "../../https";
import api from "../../lib/api";
import {
    formatDateTime,
    getTenantLocalization,
} from "../../lib/localization";
import Invoice from "../invoice/Invoice";
import SplitBillModal from "./SplitBillModal";
import OrderCorrectionEditor from "./OrderCorrectionEditor";
import OrderCorrectionHistory from "./OrderCorrectionHistory";
import SplitInvoicesModal from "./SplitInvoicesModal";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, X, Circle, ArrowLeft, ArrowRight, Receipt, CreditCard, Clock, User, Hash, MoreVertical, Table2, Users, Package, Calendar, MessageSquareText  } from "lucide-react";

const STATUS_FLOW = ["En Progreso", "Completado"];


const getStatusConfig = (status) => {
    const configs = {
        "Listo": {
            icon: CheckCircle2,
            bg: "from-green-500/20 to-emerald-500/20",
            text: "text-green-400",
            border: "border-green-500/30",
        },
        "Completado": {
            icon: CheckCircle2,
            bg: "from-blue-500/20 to-cyan-500/20",
            text: "text-blue-400",
            border: "border-blue-500/30",
        },
        "Cancelado": {
            icon: X,
            bg: "from-red-500/20 to-rose-500/20",
            text: "text-red-400",
            border: "border-red-500/30",
        },
    };
    return configs[status] || {
        icon: Clock,
        bg: "from-sky-500/20 to-sky-500/20",
        text: "text-sky-400",
        border: "border-sky-500/30",
    };
};

const getAvatarInitial = (name) => {
    if (!name) return "W";
    return name.trim()[0].toUpperCase();
};
const fetchFreshOrder = async (orderId) => {
    if (!orderId) return null;
    const res = await api.get(`/api/order/${orderId}`);
    return (
        res?.data?.data?.order ??
        res?.data?.order ??
        res?.data?.data ??
        res?.data
    );
};

const isMongoObjectId = (value) => /^[a-f\d]{24}$/i.test(String(value || "").trim());

const normalizeDisplayOrderNumber = (value) => {
    const raw = String(value ?? "").trim();
    if (!raw) return null;

    // No mostrar ObjectId completo
    if (isMongoObjectId(raw)) return null;

    return raw.replace(/^#/, "");
};

const getShortOrderId = (order, t) => {
    if (!order) {
        return `#${t("orderCard.noNumber")}`;
    }

    const candidates = [
        order?.operationNumber,
        order?.operationSeq,

        order?.displayOrderNumber,
        order?.displayNumber,
        order?.queueNumber,
        order?.ticketNumber,
        order?.orderNumber,
        order?.orderNo,
        order?.orderCode,
        order?.sequenceNumber,
        order?.serialNumber,

        order?.facturaNo,
        order?.invoiceNumber,
        order?.invoiceNo,
        order?.fiscal?.internalNumber,
        order?.fiscal?.internalSeq,
        order?.fiscal?.sequenceNumber,
        order?.fiscal?.invoiceNumber,
        order?.fiscal?.invoiceNo,

        order?._id
            ? String(order._id)
                .slice(-6)
                .toUpperCase()
            : null,
    ];

    for (const candidate of candidates) {
        const normalized =
            normalizeDisplayOrderNumber(
                candidate
            );

        if (normalized) {
            return `#${normalized}`;
        }
    }

    return `#${t("orderCard.noNumber")}`;
};
const getOrderTypeLabel = (orderType, t) => {
    if (!orderType) {
        return t(
            "orderCard.dineIn"
        );
    }

    const normalized =
        String(
            orderType ||
            ""
        )
            .trim()
            .toLowerCase();


    if (
        [
            "restaurante",
            "restaurant",
            "dine in",
            "dine-in",
            "dine_in",
        ].includes(
            normalized
        )
    ) {
        return t(
            "orderCard.dineIn"
        );
    }


    /*
     * Si es un tipo personalizado creado
     * por el negocio, no lo traducimos.
     */
    return orderType;
};

const getItemProductType = (item) => {
    const candidates = [
        item?.productType,
        item?.itemType,
        item?.station,
        item?.kitchenStation,
        item?.prepStation,
        item?.preparationType,
        item?.productionType,
        item?.category,
        item?.dishCategory,
        item?.dish?.category,
        item?.dishInfo?.category,
    ];

    const found = candidates.find((value) => String(value || "").trim());
    return found ? String(found).trim() : null;
};

const getOrderProductTypes = (order) => {
    const unique = new Set();

    for (const item of order?.items || []) {
        const type = getItemProductType(item);
        if (type) unique.add(type);
    }

    return Array.from(unique);
};
const getCustomizationName = (option, fallback = "") => {
    if (typeof option === "string") {
        return option.trim();
    }

    return String(
        option?.name ||
        option?.label ||
        option?.title ||
        option?.description ||
        fallback
    ).trim();
};

const getAddonQuantity = (addon) => {
    const quantity = Number(
        addon?.quantity ??
        addon?.qty ??
        1
    );

    return Number.isFinite(quantity) && quantity > 0
        ? quantity
        : 1;
};

const normalizeRemovedIngredientName = (
    value,
    t
) => {
    const name =
        String(
            value ||
            ""
        ).trim();


    if (!name) {
        return "";
    }


    const cleanName =
        name
            .replace(
                /^(sin|without)\s+/i,
                ""
            )
            .trim();


    return t(
        "orderCard.withoutIngredient",
        {
            name:
                cleanName ||
                name,
        }
    );
};

const buildOrderItemSummary = (
    item,
    index,
    t
) => {
    const name =
        item?.dishName ||
        item?.dish?.name ||
        item?.name ||
        t("orderCard.itemFallback");

    const quantity =
        Number(
            item?.quantity ??
            item?.qty ??
            1
        ) || 1;

    const quantityLabel =
        item?.qtyType === "weight"
            ? `${quantity} ${item?.weightUnit || "lb"}`
            : `x${quantity}`;

    const addonsSource =
        item?.addons ||
        item?.addOns ||
        item?.extras ||
        item?.selectedExtras ||
        [];

    const modifiersSource =
        item?.modifiers ||
        item?.selectedOptions ||
        item?.options ||
        [];

    const addons = Array.isArray(addonsSource)
        ? addonsSource
            .map((addon) => {
                const addonName = getCustomizationName(
                    addon,
                    t("orderCard.extraFallback")
                );

                if (!addonName) return null;

                return {
                    name: addonName,
                    quantity: getAddonQuantity(addon),
                };
            })
            .filter(Boolean)
        : [];

    const modifiers = Array.isArray(modifiersSource)
        ? modifiersSource
            .map((modifier) => {
                const modifierName =
                    getCustomizationName(
                        modifier,
                        t("orderCard.ingredientFallback")
                    );

                if (!modifierName) return null;

                return {
                    name: normalizeRemovedIngredientName(
                        modifierName,
                        t
                    ),
                };
            })
            .filter(Boolean)
        : [];

    return {
        key:
            item?._id ||
            item?.lineId ||
            item?.cartKey ||
            `${item?.dishId || item?.dish || name}-${index}`,

        name,
        quantityLabel,
        addons,
        modifiers,

        note: String(
            item?.note ||
            item?.comment ||
            item?.specialInstructions ||
            ""
        ).trim(),
    };
};
const getWaitTimeConfig = (
    order,
    currentTime = Date.now(),
    t
) => {
    const status =
        String(
            order?.orderStatus ||
            ""
        );


    if (
        [
            "Completado",
            "Cancelado",
        ].includes(
            status
        )
    ) {
        return null;
    }


    const createdAt =
        order?.createdAt
            ? new Date(
                order.createdAt
            )
            : null;


    if (
        !createdAt ||
        Number.isNaN(
            createdAt.getTime()
        )
    ) {
        return null;
    }


    const minutes =
        Math.max(
            0,
            Math.floor(
                (
                    currentTime -
                    createdAt.getTime()
                ) /
                60000
            )
        );


    if (
        minutes <
        5
    ) {
        return {
            label:
                t(
                    "orderCard.waitTime.justArrived"
                ),

            elapsed:
                `${minutes} min`,

            badge:
                "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30",

            cardBorder:
                "border-emerald-500/25",
        };
    }


    if (
        minutes <
        12
    ) {
        return {
            label:
                t(
                    "orderCard.waitTime.waiting"
                ),

            elapsed:
                `${minutes} min`,

            badge:
                "bg-sky-500/15 text-sky-300 border border-sky-500/30",

            cardBorder:
                "border-sky-500/25",
        };
    }


    return {
        label:
            t(
                "orderCard.waitTime.delayed"
            ),

        elapsed:
            `${minutes} min`,

        badge:
            "bg-red-500/15 text-red-300 border border-red-500/30",

        cardBorder:
            "border-red-500/30",
    };
};
const getHistoryActorLabel = (
    entry,
    t
) => {
    const raw =
        entry
            ?.changedBy
            ?.name ||
        entry
            ?.updatedBy
            ?.name ||
        entry
            ?.user
            ?.name ||
        entry
            ?.userName ||
        entry
            ?.updatedByName ||
        entry
            ?.name ||
        "";


    /*
     * Esto es solo representación visual.
     * No modifica statusHistory.
     */
    if (
        [
            "usuario",
            "user",
        ].includes(
            String(raw)
                .trim()
                .toLowerCase()
        )
    ) {
        return t(
            "orderCard.userFallback"
        );
    }


    return (
        raw ||
        t(
            "orderCard.userFallback"
        )
    );
};

const getHistoryDateLabel = (
    entry,
    localization
) => {
    const raw =
        entry?.changedAt ||
        entry?.updatedAt ||
        entry?.createdAt ||
        entry?.at;

    return raw
        ? formatDateTime(
            raw,
            localization
        )
        : "N/A";
};

const buildNextStatusHistory = (history, nextStatus, actor) => {
    const safeHistory = Array.isArray(history) ? history : [];

    return [
        ...safeHistory,
        {
            status: nextStatus,
            changedAt: new Date().toISOString(),
            changedBy: {
                id: actor?.id || null,
                name: actor?.name || "Usuario",
                role: actor?.role || "",
            },
        },
    ];
};

const isLikelyRnc = (val) => {
    const cleaned = String(val || "").replace(/\D/g, "");
    return /^\d{9}$/.test(cleaned) || /^\d{11}$/.test(cleaned);
};
const unwrapOrder = (res) => res?.data?.data ?? res?.data?.order ?? res?.data;

const REGISTER_STORAGE_PREFIX = "deleonsoft_active_register_id";
const LEGACY_REGISTER_STORAGE_KEY = "deleonsoft_active_register_id";

const getRegisterStorageUser = () => {
    try {
        const keys = ["user", "userData", "authUser", "currentUser"];

        for (const key of keys) {
            const raw = localStorage.getItem(key);
            if (!raw) continue;

            const parsed = JSON.parse(raw);

            if (parsed?.user && typeof parsed.user === "object") return parsed.user;
            if (parsed?.userData && typeof parsed.userData === "object") return parsed.userData;
            if (parsed && typeof parsed === "object") return parsed;
        }
    } catch {
        // ignore
    }

    return {};
};

const getRegisterStorageKey = () => {
    const u = getRegisterStorageUser();

    const tenantId =
        u?.tenantId ||
        u?.tenant?.tenantId ||
        u?.tenant?._id ||
        u?.tenant?.id ||
        localStorage.getItem("tenantId") ||
        "noTenant";

    const clientId =
        u?.clientId ||
        u?.client?.clientId ||
        u?.client?._id ||
        localStorage.getItem("clientId") ||
        "default";

    const userId =
        u?._id ||
        u?.id ||
        u?.user?._id ||
        u?.user?.id ||
        "noUser";

    const host = typeof window !== "undefined" ? window.location.host : "app";

    return [
        REGISTER_STORAGE_PREFIX,
        host,
        String(tenantId || "noTenant"),
        String(clientId || "default"),
        String(userId || "noUser"),
    ].join(":");
};

const getActiveRegisterId = () => {
    try {
        const scopedValue = localStorage.getItem(getRegisterStorageKey());
        const legacyValue = localStorage.getItem(LEGACY_REGISTER_STORAGE_KEY);

        return String(scopedValue || legacyValue || "MAIN")
            .trim()
            .toUpperCase();
    } catch {
        return "MAIN";
    }
};

const OrderCard = ({
                       order,
                       onStatusChanged,
                       onPrint,
                       currentTime,
                       viewMode = "comfortable",
                       tenantInfo,
                   }) => {
    const { t, i18n } =
        useTranslation();
    const isCompactView = viewMode === "compact";
    const isListView = viewMode === "list";
    const isDisplayView = viewMode === "display";

    const cardSizeClass = isDisplayView
        ? "px-4 py-4 sm:px-5 sm:py-5 min-h-[360px]"
        : isCompactView
            ? "px-3 py-3 sm:px-4 sm:py-4 min-h-[220px]"
            : isListView
                ? "px-4 py-4 sm:px-5 sm:py-5 min-h-[180px]"
                : "px-4 py-4 sm:px-5 sm:py-5 min-h-[280px]";

    const itemListHeightClass = isDisplayView
        ? ""
        : isCompactView
            ? "max-h-16"
            : isListView
                ? "max-h-none"
                : "max-h-none";
    const { enqueueSnackbar } = useSnackbar();
    const localization =
        useMemo(
            () =>
                getTenantLocalization(
                    tenantInfo
                ),
            [tenantInfo]
        );

    const userState = useSelector((state) => state.user);
    const currentUser = userState?.userData || userState?.user || userState;
    const normalizedRole = String(currentUser?.role || "").trim().toLowerCase();
    const isAdminUser = normalizedRole === "admin";
    const canCancelOrder =
        isAdminUser ||
        normalizedRole === "owner" ||
        Boolean(currentUser?.permissions?.orders?.cancel);

    const currentUserName =
        currentUser?.name ||
        currentUser?.fullName ||
        currentUser?.username ||
        currentUser?.email ||
        "Usuario";
    const currentUserId =
        currentUser?._id ||
        currentUser?.id ||
        currentUser?.userId ||
        null;
    // Consultar permiso efectivo del servidor; no confiar solo en la copia de Redux.
    const { data: correctionPermission } = useQuery({
        queryKey: ["order-correction-access", String(currentUserId || ""), String(tenantInfo?.tenantId || ""), String(localStorage.getItem("clientId") || "default")],
        enabled: Boolean(currentUserId),
        queryFn: async () => (await api.get("/api/order/correction/access")).data,
        staleTime: 3_000,
        refetchOnWindowFocus: true,
        retry: false,
    });
    const canCorrectOrder = correctionPermission?.data?.canEdit === true;
    // mantenemos copia local para poder refrescar la tarjeta cuando emitimos NCF
    const [localOrder, setLocalOrder] = useState(order);

    useEffect(() => {
        setLocalOrder((previousOrder) => {
            const hasSameVersion =
                previousOrder?._id === order?._id &&
                previousOrder?.updatedAt === order?.updatedAt &&
                previousOrder?.orderStatus === order?.orderStatus &&
                previousOrder?.paymentStatus === order?.paymentStatus;

            if (hasSameVersion) {
                return previousOrder;
            }

            return order;
        });
    }, [
        order?._id,
        order?.updatedAt,
        order?.orderStatus,
        order?.paymentStatus,
    ]);
    const [showSplitInvoices, setShowSplitInvoices] = useState(false);
    const [invoiceTitle, setInvoiceTitle] = useState(null);
    const [showSplitModal, setShowSplitModal] = useState(false);
    const [lastSplitBills, setLastSplitBills] = useState([]);
    const [invoiceOrderOverride, setInvoiceOrderOverride] = useState(null);
    const [isUpdating, setIsUpdating] = useState(false);
    const statusUpdateLock = useRef(false);
    const [invoiceOrderSnapshot, setInvoiceOrderSnapshot] = useState(null);
    const [showOrderDetails, setShowOrderDetails] = useState(false);
    const [showCancelNoteModal, setShowCancelNoteModal] = useState(false);
    const [cancelOrderNote, setCancelOrderNote] = useState("");
    const [showCorrectionModal, setShowCorrectionModal] = useState(false);
    const [showCorrectionHistory, setShowCorrectionHistory] = useState(false);



    const openSplit = () => {
        setShowOrderDetails(false);
        if (currentStatus === "Cancelado") return;
        setShowSplitModal(true);
    };
    const [savingSplit, setSavingSplit] = useState(false);

    const handleSaveSplit = async (splitPayload) => {
        try {
            setSavingSplit(true);

            const bills = localOrder?.bills || {};
            const payload = {
                bills: {
                    ...bills,
                    split: {
                        ...(bills.split || {}),
                        enabled: true,
                        accounts: splitPayload?.accounts || [],
                        splitBills: splitPayload?.splitBills || [],
                    },
                },
                registerId: getActiveRegisterId(),
            };

            const res = await updateOrder(splitPayload.orderId, payload);

            // Soporta varias formas de respuesta (según tu backend)
            const updatedOrder =
                res?.data?.data ?? res?.data?.order ?? res?.data ?? null;

            if (!updatedOrder) throw new Error("updateOrder no devolvió la orden actualizada");

            setLocalOrder(updatedOrder);
            setShowSplitModal(false);

            // OJO: normalmente esto es splitBills (no bills)
            const billsToUse =
                updatedOrder?.bills?.split?.splitBills ||
                splitPayload?.splitBills ||
                [];

            setLastSplitBills(billsToUse);
            setShowSplitInvoices(true);

            enqueueSnackbar(
                t(
                    "orderCard.messages.splitSaved"
                ),
                {
                    variant:
                        "success",
                }
            );
        } catch (err) {
            console.error("handleSaveSplit error:", err);
            enqueueSnackbar(
                t(
                    "orderCard.messages.splitSaveFailed"
                ),
                {
                    variant:
                        "error",
                }
            );
        } finally {
            setSavingSplit(false);
        }
    };

    const openInvoiceForBill = (bill) => {
          // itemsOverride en el formato que Invoice entiende
              const itemsOverride = (bill?.items || []).map((it) => ({
                name: it.name,
                qty: it.qty,
                unitPrice: it.unitPrice,
                total: it.lineTotal,
              }));

              const subtotal = (bill?.totals?.subtotal ?? bill?.subtotal) ??
                itemsOverride.reduce((sum, it) => sum + (Number(it.total) || 0), 0);

              // Creamos una “orden virtual” solo para imprimir esa cuenta
                  // (para que NO imprima el total completo de la orden)
                      const orderForInvoice = {
                ...localOrder,
                subTotal: subtotal,
                totalAmount: subtotal,
                taxAmount: 0,
                tipAmount: 0,
                discountAmount: 0,
                bills: {
                  ...(localOrder?.bills || {}),
                      subtotal,
                      total: subtotal,
                      totalWithTax: subtotal,
                      taxEnabled: false,
                      tax: 0,
                      tip: 0,
                    },
          };

              setInvoiceOrderOverride(orderForInvoice);
          setInvoiceItemsOverride(itemsOverride);
        setInvoiceTitle(
            bill?.accountName ||
            bill?.name ||
            t(
                "orderCard.invoice"
            )
        );
        setSelectedBillForInvoice(bill);



          setShowInvoice(true);
        };


    const chargeMode = tenantInfo?.features?.checkout?.chargeMode || "AT_COMPLETE";
    const isPaid = String(localOrder?.paymentStatus || "Pendiente") === "Pagado";
    // Solo mostramos botón fiscal si el tenant está habilitado y tiene B01/B02 activos
    const fiscalCapable = Boolean(
        tenantInfo?.fiscal?.enabled &&
        (tenantInfo?.fiscal?.ncfConfig?.B01?.active ||
            tenantInfo?.fiscal?.ncfConfig?.B02?.active)
    );

    const allowedNcfTypes = useMemo(() => {
        return [
            tenantInfo?.fiscal?.ncfConfig?.B01?.active ? "B01" : null,
            tenantInfo?.fiscal?.ncfConfig?.B02?.active ? "B02" : null,
        ].filter(Boolean);
    }, [tenantInfo]);

    const currentStatus = localOrder?.orderStatus || "En Progreso";
    const getCustomerDisplayName = (
        value
    ) => {
        const raw =
            String(
                value ||
                ""
            ).trim();


        const normalized =
            raw.toLowerCase();


        if (
            [
                "consumidor final",
                "final consumer",
            ].includes(
                normalized
            )
        ) {
            return t(
                "customerInfo.finalConsumer"
            );
        }


        return (
            raw ||
            t(
                "orderCard.customerFallback"
            )
        );
    };
    const createdAtLabel =
        useMemo(
            () =>
                localOrder?.createdAt
                    ? formatDateTime(
                        localOrder.createdAt,
                        localization
                    )
                    : "N/A",
            [
                localOrder?.createdAt,
                localization,
            ]
        );

    const itemsSummary = useMemo(() => {
        if (
            !Array.isArray(localOrder?.items) ||
            localOrder.items.length === 0
        ) {
            return [];
        }

        return localOrder.items.map(
            (item, index) =>
                buildOrderItemSummary(
                    item,
                    index,
                    t
                )
        );
    }, [
        localOrder?.items,
        t,
    ]);

    const totalItems = useMemo(() => {
        if (!localOrder?.items || localOrder.items.length === 0) return 0;
        return localOrder.items.reduce((sum, item) => sum + (item?.quantity ?? 1), 0);
    }, [localOrder?.items]);

    // Modo pantalla / no-touch:
    // No depende de scroll manual. Si una orden tiene muchos platos, los divide en páginas
    // automáticas para que una pantalla fija pueda mostrar todo sin tocar ni deslizar.
    const displayPageSize = useMemo(() => {
        if (!isDisplayView) return Math.max(itemsSummary.length, 1);
        if (itemsSummary.length <= 8) return 8;
        if (itemsSummary.length <= 12) return 6;
        return 8;
    }, [isDisplayView, itemsSummary.length]);

    const totalItemPages = useMemo(() => {
        return Math.max(1, Math.ceil(itemsSummary.length / displayPageSize));
    }, [itemsSummary.length, displayPageSize]);

    const [itemPage, setItemPage] = useState(0);

    useEffect(() => {
        setItemPage(0);
    }, [localOrder?._id, itemsSummary.length, viewMode]);

    useEffect(() => {
        if (!isDisplayView || totalItemPages <= 1) return undefined;

        const interval = setInterval(() => {
            setItemPage((prev) => (prev + 1) % totalItemPages);
        }, 4500);

        return () => clearInterval(interval);
    }, [isDisplayView, totalItemPages]);

    const visibleItemLines = useMemo(() => {
        if (!isDisplayView) return itemsSummary;

        const start = itemPage * displayPageSize;
        return itemsSummary.slice(start, start + displayPageSize);
    }, [isDisplayView, itemsSummary, itemPage, displayPageSize]);

    const itemGridClass = isDisplayView && visibleItemLines.length > 4
        ? "grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-2"
        : "space-y-1.5";

    const itemTextClass = isDisplayView
        ? "text-[15px] sm:text-base font-semibold leading-snug"
        : "text-sm";

    const productTypes = useMemo(() => getOrderProductTypes(localOrder), [localOrder]);
    const waitTimeConfig =
        useMemo(
            () =>
                getWaitTimeConfig(
                    localOrder,
                    currentTime,
                    t
                ),
            [
                localOrder?.createdAt,
                localOrder?.orderStatus,
                currentTime,
                t,
            ]
        );    const statusHistory = useMemo(() => {
        const safeHistory = Array.isArray(localOrder?.statusHistory) ? [...localOrder.statusHistory] : [];
        return safeHistory.sort((a, b) => {
            const aTime = new Date(a?.changedAt || a?.updatedAt || a?.createdAt || a?.at || 0).getTime();
            const bTime = new Date(b?.changedAt || b?.updatedAt || b?.createdAt || b?.at || 0).getTime();
            return bTime - aTime;
        });
    }, [localOrder?.statusHistory]);

    // --- Fiscal state (modal) ---
    const existingFiscal = Boolean(
        localOrder?.fiscal?.requested ||
        localOrder?.ncfNumber ||
        localOrder?.fiscal?.ncfNumber
    );
    const isFiscalOrder = Boolean(
        localOrder?.fiscal?.requested ||
        localOrder?.ncfNumber ||
        localOrder?.fiscal?.ncfNumber
    );

    const canShowNormalInvoiceBtn =
        !isFiscalOrder && String(localOrder?.orderStatus || "") === "Completado";

    const canOpenCorrection = canCorrectOrder &&
        !localOrder?.fiscal?.ecfDocumentType && !localOrder?.ecf?.exists && !localOrder?.ecf?.eNCF && !localOrder?.eNCF && !localOrder?.accountReceivableId &&
        localOrder?.paymentMethod !== "Credito" &&
        !["Cancelado", "Cancelled", "Canceled"].includes(localOrder?.orderStatus);

    const openCorrection = () => {
        setShowOrderDetails(false);
        setShowCorrectionModal(true);
    };
    // ✅ Factura normal (NO fiscal): se muestra solo si NO hay NCF solicitado/emitido
    // Orden guardada = fuente de verdad del comprobante normal.
    // No se sube un PDF a Storage al visualizar o imprimir.
    const openNormalInvoice = async () => {
        try {
            setShowOrderDetails(false);
            const fresh = await fetchFreshOrder(localOrder?._id);
            if (!fresh?._id) throw Error("ORDER_NOT_FOUND");
            setLocalOrder(fresh);
            setInvoiceOrderSnapshot(fresh);
            setInvoiceOrderOverride(null);
            setInvoiceItemsOverride(null);
            setShowInvoice(true);
        } catch (error) {
            console.error("[OrderCard] normal invoice", error);
            enqueueSnackbar(t("orderCard.messages.invoiceOpenFailed"), { variant: "error" });
        }
    };
    const openOrGenerateInvoice = openNormalInvoice;

    const [showFiscalModal, setShowFiscalModal] = useState(false);
    const [showInvoice, setShowInvoice] = useState(false);
    const [invoiceItemsOverride, setInvoiceItemsOverride] = useState(null);
    const [selectedBillForInvoice, setSelectedBillForInvoice] = useState(null); // opcional

    const [fiscalRnc, setFiscalRnc] = useState("");
    const [fiscalName, setFiscalName] = useState("");
    const [fiscalType, setFiscalType] = useState("B02");
    const [dgiiLoading, setDgiiLoading] = useState(false);
    const [savingFiscal, setSavingFiscal] = useState(false);

    // Prefill cuando abres modal
    useEffect(() => {
        if (!showFiscalModal) return;

        const preRnc =
            localOrder?.customerDetails?.rncCedula ||
            localOrder?.customerDetails?.rnc ||
            "";
        const preName = localOrder?.customerDetails?.name || "";
        const preType = localOrder?.fiscal?.ncfType || (allowedNcfTypes.includes("B02") ? "B02" : allowedNcfTypes[0] || "B02");

        setFiscalRnc(preRnc);
        setFiscalName(preName);
        setFiscalType(preType);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showFiscalModal]);

    // asegurar tipo permitido
    useEffect(() => {
        if (!allowedNcfTypes.length) return;
        if (!allowedNcfTypes.includes(fiscalType)) setFiscalType(allowedNcfTypes[0]);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [allowedNcfTypes.join("|")]);

    const fiscalLookup=useRncLookup({value:fiscalRnc,name:fiscalName,onName:setFiscalName,enabled:showFiscalModal});
    useEffect(()=>setDgiiLoading(fiscalLookup.loading),[fiscalLookup.loading]);

    const handleStatusUpdate = async (nextStatus, extraPayload = {}) => {
        if (statusUpdateLock.current || (localOrder?.tableReleasedAt && nextStatus !== "Cancelado") || !localOrder?._id || !nextStatus || nextStatus === currentStatus) return;
        statusUpdateLock.current = true;

        try {
            setIsUpdating(true);

            const nextStatusHistory = buildNextStatusHistory(localOrder?.statusHistory, nextStatus, {
                id: currentUserId,
                name: currentUserName,
                role: currentUser?.role || "",
            });

            // Solo estado: no reenviar items/bills/paymentMethod de una orden pagada.
            // Esos campos requieren el endpoint de corrección financiera auditada.
            const statusPayload = {
                orderStatus: nextStatus,
                statusHistory: nextStatusHistory,
                lastStatusChangeAt: new Date().toISOString(),
                registerId: getActiveRegisterId(),
            };
            if (extraPayload?.orderNote !== undefined) {
                // Una nota sobre una venta ya pagada NO se modifica sin auditoría.
                if (String(localOrder?.paymentStatus || "").toLowerCase() === "pagado") {
                    enqueueSnackbar("La nota de una venta pagada requiere corrección auditada.", {
                        variant: "warning",
                    });
                    return;
                }
                statusPayload.orderNote = String(extraPayload.orderNote);
            }

            if(nextStatus === "Cancelado" && localOrder.inventoryDeducted){
                if(!(await confirmDialog({title:"¿Devolver existencias al inventario?",message:"Esta orden ya descontó inventario. Al cancelarla, los ingredientes vuelven a las existencias.\n\nConfirma solo si pueden volver físicamente al inventario. Si ya se enviaron a cocina o se prepararon, lo debe autorizar un administrador.",confirmText:"Sí, devolver y cancelar",cancelText:"Volver",danger:true}))) return;
                statusPayload.inventoryReturnConfirmed = true;
            }
            const res = await updateOrder(localOrder._id, statusPayload);

            const updated = unwrapOrder(res);
            const safeUpdatedOrder = {
                ...(updated || localOrder),
                statusHistory:
                    Array.isArray(updated?.statusHistory) && updated.statusHistory.length > 0
                        ? updated.statusHistory
                        : nextStatusHistory,
            };

            // ✅ IMPORTANTÍSIMO: guarda la orden COMPLETA (con fiscal, invoiceUrl, etc.)
            setLocalOrder(safeUpdatedOrder);
            onStatusChanged?.(safeUpdatedOrder);
            setShowOrderDetails(false);

        } catch (err) {
            console.error("Error updating status:", err);
            const serverCode = err?.response?.data?.code || err?.response?.data?.message;
            // Reglas fiscales al cancelar: mensajes claros en vez del código.
            const fiscalCodes = ["ECF_ISSUED_USE_CREDIT_NOTE", "ECF_DOCUMENT_EXISTS", "ONLY_ADMIN_CAN_CANCEL_NCF_ORDER", "NO_PERMISSION_TO_CANCEL_ORDER"];
            enqueueSnackbar(
                fiscalCodes.includes(serverCode)
                    ? tableOperationMessage(err)
                    : serverCode ? `No se pudo cambiar el estado: ${serverCode}` : "No se pudo cambiar el estado de la orden.",
                { variant: "error", autoHideDuration: 9000 }
            );
        } finally {
            statusUpdateLock.current = false;
            setIsUpdating(false);
        }
    };
    const canAdminRecoverCancelled =
        currentStatus === "Cancelado" && isAdminUser;

    const handleRecoverCancelled = async (nextStatus = "En Progreso") => {
        setShowOrderDetails(false);
        await handleStatusUpdate(nextStatus);
    };


    const handleNext = () => {
        const idx = STATUS_FLOW.indexOf(currentStatus);
        if (idx === -1 || idx === STATUS_FLOW.length - 1) return;
        handleStatusUpdate(STATUS_FLOW[idx + 1]);
    };

    const handleBack = () => {
        const idx = STATUS_FLOW.indexOf(currentStatus);
        if (idx <= 0) return;
        handleStatusUpdate(STATUS_FLOW[idx - 1]);
    };

    const handleCancel = () => {
        if (currentStatus === "Cancelado") return;

        if (!canCancelOrder) {
            enqueueSnackbar(
                t(
                    "orderCard.messages.cancelNotAllowed"
                ),
                {
                    variant:
                        "warning",
                }
            );
            return;
        }

        setCancelOrderNote(String(localOrder?.orderNote || ""));
        setShowOrderDetails(false);
        setShowCancelNoteModal(true);
    };
    const confirmCancelOrder = async () => {
        if (currentStatus === "Cancelado") return;

        setShowCancelNoteModal(false);

        await handleStatusUpdate("Cancelado", {
            ...(localOrder?.paymentStatus !== "Pagado" ? {orderNote:String(cancelOrderNote || "").trim()} : {}),
        });
    };

    const handleCompleteNow = () => {
        if (["Completado", "Cancelado"].includes(currentStatus)) return;
        handleStatusUpdate("Completado");
    };

    const handlePayNow = async () => {
        if (statusUpdateLock.current || localOrder?.tableReleasedAt || !localOrder?._id) return;
        if (String(localOrder?.paymentStatus || "Pendiente") === "Pagado") return;
        statusUpdateLock.current = true;

        try {
            setIsUpdating(true);

            const res = await updateOrder(localOrder._id, {
                items: localOrder.items || [],
                bills: localOrder.bills || {},
                paymentMethod: localOrder.paymentMethod,
                registerId: getActiveRegisterId(),
                paymentStatus: "Pagado",
                markAsPaid: true,
            });

            const updated = unwrapOrder(res);
            if (updated) {
                setLocalOrder(updated);
                onStatusChanged?.(updated);
                enqueueSnackbar(
                    t(
                        "orderCard.messages.paymentSuccess"
                    ),
                    {
                        variant:
                            "success",
                    }
                );
            }
        } catch (err) {
            console.error("Error cobrando orden:", err);
            enqueueSnackbar(
                t(
                    "orderCard.messages.paymentFailed"
                ),
                {
                    variant:
                        "error",
                }
            );
        } finally {
            statusUpdateLock.current = false;
            setIsUpdating(false);
        }
    };

    const handleNextFromModal = () => {
        setShowOrderDetails(false);
        handleNext();
    };

    const handleBackFromModal = () => {
        setShowOrderDetails(false);
        handleBack();
    };

    const canGoBack =
        STATUS_FLOW.includes(currentStatus) && STATUS_FLOW.indexOf(currentStatus) > 0;

    const canGoForward =
        STATUS_FLOW.includes(currentStatus) &&
        STATUS_FLOW.indexOf(currentStatus) < STATUS_FLOW.length - 1;

    const primaryButtonLabel =
        currentStatus ===
        "En Progreso"
            ? t(
                "orderCard.actions.markReady"
            )
            : currentStatus ===
            "Listo"
                ? t(
                    "orderCard.actions.markComplete"
                )
                : t(
                    "orderCard.actions.next"
                );

    const openFiscal = async () => {
        setShowOrderDetails(false);
        if (currentStatus === "Cancelado") {
            enqueueSnackbar("No puedes emitir NCF en una orden cancelada.", { variant: "warning" });
            return;
        }

        if (existingFiscal) {
            try {
                const fresh = await fetchFreshOrder(localOrder?._id);
                if (fresh?._id) {
                    setLocalOrder(fresh);
                    setInvoiceOrderSnapshot(fresh); // <- CLAVE
                }
            } catch (e) {
                console.log("[OrderCard] No pude refrescar order:", e?.message);
            }
            setInvoiceOrderOverride(null);
            setInvoiceItemsOverride(null);
            setSelectedBillForInvoice(null);
            setInvoiceTitle(null);
            setShowInvoice(true);
            return;
        }

        setShowFiscalModal(true);
    };


    const saveFiscal = async () => {
        if (!localOrder?._id) return;

        const rncTrim = String(fiscalRnc || "").trim();
        const nameTrim = String(fiscalName || "").trim();

        if (!rncTrim) {
            enqueueSnackbar("Ingresa RNC o Cédula.", { variant: "warning" });
            return;
        }
        if (!nameTrim) {
            enqueueSnackbar("Ingresa Nombre / Razón Social (o espera autocompletado).", { variant: "warning" });
            return;
        }

        try {
            setSavingFiscal(true);

            const bills = localOrder?.bills || {};
            const ncfTypeToSend = allowedNcfTypes.includes(fiscalType)
                ? fiscalType
                : (allowedNcfTypes[0] || "B02");

            const payload = {
                items: localOrder?.items || [],
                bills: {
                    ...bills,
                    total: bills.total ?? bills.subtotal ?? 0,
                    subtotal: bills.subtotal ?? bills.total ?? 0,
                    discount: bills.discount ?? 0,
                    taxEnabled:
                        typeof bills.taxEnabled === "boolean"
                            ? bills.taxEnabled
                            : (bills.tax ?? 0) > 0,
                    tax: bills.tax ?? 0,
                    tipAmount: bills.tipAmount ?? bills.tip ?? 0,
                    totalWithTax: bills.totalWithTax ?? bills.total ?? 0,
                },

                customerDetails: {
                    ...(localOrder?.customerDetails || {}),
                    name: nameTrim,
                    rnc: rncTrim,
                    rncCedula: rncTrim,
                },

                fiscal: {
                    requested: true,
                    ncfType: ncfTypeToSend,
                },

                registerId: getActiveRegisterId(),
                paymentStatus: chargeMode === "AT_INVOICE" ? "Pagado" : "Pendiente",
                markAsPaid: chargeMode === "AT_INVOICE",
            };

            if (chargeMode === "AT_INVOICE") {
                payload.paymentStatus = "Pagado";
            }
            const res = await updateOrder(localOrder._id, payload);

            const updated = unwrapOrder(res);
            if (!updated) {
                enqueueSnackbar("No se recibió la orden actualizada.", { variant: "warning" });
                setShowFiscalModal(false);
                return;
            }

            setLocalOrder(updated);

            enqueueSnackbar("Comprobante fiscal preparado.", { variant: "success" });
            setShowFiscalModal(false);
            setShowInvoice(true);
        } catch (e) {
            console.error(e);
            enqueueSnackbar("Error emitiendo comprobante fiscal.", { variant: "error" });
        } finally {
            setSavingFiscal(false);
        }
    };

    const getStatusDisplayLabel = (
        status
    ) => {
        const normalized =
            String(
                status ||
                ""
            )
                .trim()
                .toLowerCase();


        const statusKeys = {
            "en progreso":
                "inProgress",

            "in progress":
                "inProgress",

            listo:
                "ready",

            ready:
                "ready",

            completado:
                "completed",

            completed:
                "completed",

            cancelado:
                "cancelled",

            cancelled:
                "cancelled",

            canceled:
                "cancelled",

            pendiente:
                "pending",

            pending:
                "pending",
        };


        const key =
            statusKeys[
                normalized
                ];


        return key
            ? t(
                `orderCard.status.${key}`
            )
            : status ||
            t(
                "orderCard.status.inProgress"
            );
    };

    const statusConfig = getStatusConfig(currentStatus);
    const StatusIcon = statusConfig.icon;

    return (
        <>
            <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                whileHover={{ scale: 1.02, y: -2 }}
                className={`flex flex-col justify-between rounded-xl bg-gradient-to-br from-[#1a1a1a] via-[#1f1f1f] to-[#1a1a1a] dark:from-[#1a1a1a] dark:via-[#1f1f1f] dark:to-[#1a1a1a] from-white via-gray-50 to-white shadow-lg border border-[#2a2a2a]/50 dark:border-[#2a2a2a]/50 border-gray-200/50 ${cardSizeClass} h-full hover:border-[#3a3a3a] dark:hover:border-[#3a3a3a] hover:border-gray-300 transition-all duration-300 group ${waitTimeConfig?.cardBorder || ""}`}
            >
                {/* HEADER */}
                <div className="flex items-start gap-3 justify-between mb-4">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                        {/* AVATAR mejorado */}
                        <motion.div
                            whileHover={{ scale: 1.1, rotate: 5 }}
                            className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-sky-500 text-black font-bold text-lg shadow-lg shrink-0"
                        >
                            {getAvatarInitial(
                                getCustomerDisplayName(
                                    localOrder
                                        ?.customerDetails
                                        ?.name
                                )
                            )}
                        </motion.div>

                        <div className="flex flex-col min-w-0 flex-1">
                            {/* NAME */}
                            <div className="flex items-center gap-2 mb-1">
                                <User className="text-blue-400 w-3.5 h-3.5 shrink-0" />
                                <span className="text-sm font-semibold text-[#f5f5f5] truncate">
                                    {getCustomerDisplayName(
                                        localOrder
                                            ?.customerDetails
                                            ?.name
                                    )}
                                </span>
                            </div>

                            {/* ORDER INFO - mejorado */}
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#ababab]">
                                <div className="flex items-center gap-1">
                                    <Hash className="w-3 h-3" />
                                    <span className="font-mono">
                                    {getShortOrderId(
                                            localOrder,
                                            t
                                        )}
                                    </span>
                                </div>

                                {localOrder?.table && (
                                    <>
                                        <span className="text-[#666]">•</span>
                                        <span>
                                            {t(
                                                "orderCard.table"
                                            )}{" "}#{localOrder.table.tableNo}
                                        </span>
                                    </>
                                )}

                                {localOrder?.customerDetails?.guests !== undefined && (
                                    <>
                                        <span className="text-[#666]">•</span>

                                        <span>
                                        {t(
                                            "orderCard.guestCount",
                                            {
                                                count:
                                                    Number(
                                                        localOrder
                                                            ?.customerDetails
                                                            ?.guests ||
                                                        0
                                                    ),
                                            }
                                        )}
                                    </span>
                                    </>
                                )}
                            </div>

                            {/* Badges informativos */}
                            <div className="flex flex-wrap gap-1.5 mt-2">
                                {waitTimeConfig && (
                                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-medium ${waitTimeConfig.badge}`}>
                                        <Clock className="w-3 h-3" />
                                        {waitTimeConfig.label} · {waitTimeConfig.elapsed}
                                    </span>
                                )}
                                {!isCompactView && productTypes.slice(0, 3).map((type) => (
                                    <span
                                        key={type}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-fuchsia-500/15 text-fuchsia-300 border border-fuchsia-500/25 text-[10px] font-medium"
                                    >
                                        <Package className="w-3 h-3" />
                                        {type}
                                    </span>
                                ))}
                                {(localOrder?.ncfNumber || localOrder?.fiscal?.requested) && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-500/20 text-sky-400 border border-sky-500/30 text-[10px] font-medium">
                                        <Receipt className="w-3 h-3" />
                                        {localOrder?.ncfNumber ? `NCF: ${localOrder.ncfNumber}` : "NCF solicitado"}
                                    </span>
                                )}
                                {localOrder?.bills?.split?.enabled && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-500/20 text-blue-400 border border-blue-500/30 text-[10px] font-medium">
                                        <CreditCard className="w-3 h-3" />
                                        {t(
                                            "orderCard.accountCount",
                                            {
                                                count:
                                                    localOrder
                                                        ?.bills
                                                        ?.split
                                                        ?.accounts
                                                        ?.length ||
                                                    0,
                                            }
                                        )}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* STATUS BADGE mejorado */}
                    <motion.div
                        whileHover={{ scale: 1.05 }}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold bg-gradient-to-r ${statusConfig.bg} ${statusConfig.border} ${statusConfig.text} shrink-0 shadow-lg`}
                    >
                        <StatusIcon className="w-3.5 h-3.5" />
                        <span>
                            {getStatusDisplayLabel(
                                currentStatus
                            )}
                        </span>
                    </motion.div>
                </div>

                {/* BODY */}
                <div className="flex flex-col gap-3 flex-1">
                    {/* Items Section */}
                    <div className={`bg-gradient-to-r from-[#1f1f1f] to-[#252525] rounded-lg p-3 border border-[#2a2a2a]/50 ${isDisplayView ? "flex-1" : ""}`}>
                        <div className="flex items-center justify-between gap-3 mb-2">
                            <span className="uppercase tracking-wide text-xs text-[#ababab] font-semibold">
                             {t("orderCard.items")}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                                {isDisplayView && totalItemPages > 1 && (
                                    <span className="text-[10px] sm:text-xs font-semibold bg-cyan-500/15 text-cyan-300 px-2 py-0.5 rounded border border-cyan-500/25">
                                   {t(
                                       "orderCard.page",
                                       {
                                           current:
                                               itemPage +
                                               1,

                                           total:
                                           totalItemPages,
                                       }
                                   )}
                                    </span>
                                )}
                                <span className="text-xs text-[#f5f5f5] font-semibold bg-blue-500/20 text-blue-400 px-2 py-0.5 rounded border border-blue-500/30">
                                    {t(
                                        "orderCard.itemCount",
                                        {
                                            count:
                                            totalItems,
                                        }
                                    )}
                                </span>
                            </div>
                        </div>

                        <div className={`${itemGridClass} ${itemListHeightClass} ${isDisplayView ? "overflow-hidden" : "overflow-visible"}`}>
                            {visibleItemLines.map((itemSummary, idx) => (
                                <div
                                    key={`${itemPage}-${itemSummary.key || idx}`}
                                    className={`${itemTextClass} text-[#f5f5f5] flex items-start gap-2 rounded-md bg-black/10 px-2 py-2 border border-white/5`}
                                >
        <span className="text-blue-400 shrink-0 pt-[2px]">
            •
        </span>

                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-start justify-between gap-3">
                <span className="break-words font-semibold">
                    {itemSummary.name}
                </span>

                                            <span className="shrink-0 text-[#ababab] font-semibold">
                    {itemSummary.quantityLabel}
                </span>
                                        </div>

                                        {itemSummary.addons.length > 0 && (
                                            <div className="mt-1 space-y-0.5">
                                                {itemSummary.addons.map((addon, addonIndex) => (
                                                    <p
                                                        key={`${itemSummary.key}-addon-${addonIndex}`}
                                                        className="text-xs text-emerald-300 font-medium"
                                                    >
                                                        + {addon.name}
                                                        {addon.quantity > 1
                                                            ? ` x${addon.quantity}`
                                                            : ""}
                                                    </p>
                                                ))}
                                            </div>
                                        )}

                                        {itemSummary.modifiers.length > 0 && (
                                            <div className="mt-1 space-y-0.5">
                                                {itemSummary.modifiers.map(
                                                    (modifier, modifierIndex) => (
                                                        <p
                                                            key={`${itemSummary.key}-modifier-${modifierIndex}`}
                                                            className="text-xs text-red-300 font-medium"
                                                        >
                                                            − {modifier.name}
                                                        </p>
                                                    )
                                                )}
                                            </div>
                                        )}

                                        {itemSummary.note && (
                                            <p className="mt-1 text-xs text-sky-300">
                                                {t(
                                                    "orderCard.note"
                                                )}: {itemSummary.note}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>

                        {isDisplayView && totalItemPages > 1 && (
                            <div className="mt-2 flex items-center justify-between gap-3 text-[10px] sm:text-xs text-[#ababab]">
                                <span>
                                    {t(
                                        "orderCard.showingLines",
                                        {
                                            start:
                                                itemPage *
                                                displayPageSize +
                                                1,

                                            end:
                                                Math.min(
                                                    (
                                                        itemPage +
                                                        1
                                                    ) *
                                                    displayPageSize,
                                                    itemsSummary.length
                                                ),

                                            total:
                                            itemsSummary.length,
                                        }
                                    )}
                                </span>
                                <div className="flex items-center gap-1">
                                    {Array.from({ length: totalItemPages }).map((_, idx) => (
                                        <span
                                            key={idx}
                                            className={`h-1.5 w-5 rounded-full ${idx === itemPage ? "bg-cyan-400" : "bg-[#444]"}`}
                                        />
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Nota de la orden */}
                    {String(localOrder?.orderNote || "").trim() && (
                        <div className="bg-gradient-to-r from-sky-500/10 to-sky-500/5 rounded-lg p-3 border border-sky-500/20">
                            <div className="flex items-center gap-2 mb-1">
                                <MessageSquareText className="w-4 h-4 text-sky-300 shrink-0" />
                                <span className="uppercase tracking-wide text-xs text-sky-300 font-semibold">
                              <span>
                                    {t(
                                        "orderCard.note"
                                    )}
                                </span>
                              </span>
                            </div>
                            <p className="text-sm text-[#f5f5f5] whitespace-pre-line leading-snug">
                                {localOrder?.orderNote}
                            </p>
                        </div>
                    )}
                    {/* Created date */}
                    <div className="flex items-center gap-2 text-xs text-[#ababab]">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{createdAtLabel}</span>
                        {waitTimeConfig && (
                            <>
                                <span className="text-[#666]">•</span>
                                <span className={waitTimeConfig.badge.replace("bg-emerald-500/15 ", "").replace("bg-sky-500/15 ", "").replace("bg-red-500/15 ", "").replace("border border-emerald-500/30", "").replace("border border-sky-500/30", "").replace("border border-red-500/30", "")}>
                                    {waitTimeConfig.label}
                                </span>
                            </>
                        )}
                    </div>
                </div>

                {/* ACTIONS mejoradas */}
                <div className="mt-4 flex flex-wrap gap-2 pt-4 border-t border-[#2a2a2a]/50">
                    {/* Back */}
                    <motion.button
                        type="button"
                        onClick={handleBack}
                        disabled={!canGoBack || isUpdating}
                        whileHover={canGoBack ? { scale: 1.05 } : {}}
                        whileTap={canGoBack ? { scale: 0.95 } : {}}
                        className={`flex items-center justify-center gap-1.5 flex-1 min-w-[80px] rounded-lg border px-3 py-2 text-xs font-semibold transition-all duration-200 ${
                            canGoBack
                                ? "border-[#3a3a3a] text-[#f5f5f5] bg-gradient-to-r from-[#1f1f1f] to-[#252525] hover:border-blue-500/50 hover:text-blue-400"
                                : "border-[#2a2a2a] text-[#666] bg-[#1a1a1a] cursor-not-allowed opacity-50"
                        }`}
                    >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>{t("orderCard.actions.back")}</span>
                    </motion.button>


                    {!["Completado", "Cancelado"].includes(currentStatus) && (
                        <motion.button
                            type="button"
                            onClick={handleCompleteNow}
                            disabled={isUpdating || Boolean(localOrder?.tableReleasedAt)}
                            aria-busy={isUpdating}
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.95 }}
                            className="flex items-center justify-center gap-1.5 flex-1 min-w-[120px] rounded-lg px-3 py-2 text-xs font-semibold bg-gradient-to-r from-green-500 to-emerald-500 text-white hover:shadow-lg hover:shadow-green-500/30 transition-all duration-200"
                        >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                                {isUpdating ? "Procesando..." : t("orderCard.actions.complete")}
                            </span>
                        </motion.button>
                    )}

                    {/* Botón de Ver Detalles/Opciones */}
                    <motion.button
                        type="button"
                        onClick={() => setShowOrderDetails(true)}
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        className="flex items-center justify-center gap-1.5 flex-1 min-w-[100px] rounded-lg px-3 py-2 text-xs font-semibold bg-gradient-to-r from-blue-500 to-cyan-500 text-white hover:shadow-lg hover:shadow-blue-500/30 transition-all duration-200"
                    >
                        <MoreVertical className="w-3.5 h-3.5" />
                        <span>
                            {t(
                                "orderCard.actions.options"
                            )}
                        </span>
                    </motion.button>
                </div>
            </motion.div>

            {/* MODAL DE DETALLES DE ORDEN */}
            <AnimatePresence>
                {showOrderDetails && (
                    <>
                        {/* Backdrop con blur */}
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setShowOrderDetails(false)}
                            className="fixed inset-0 z-50 backdrop-blur-md bg-black/60"
                        />

                        {/* Modal centrado */}
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.9, y: 20 }}
                            transition={{ type: "spring", stiffness: 300, damping: 25 }}
                            className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none"
                        >
                            <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-gradient-to-br from-[#1a1a1a] via-[#1f1f1f] to-[#1a1a1a] dark:from-[#1a1a1a] dark:via-[#1f1f1f] dark:to-[#1a1a1a] from-white via-gray-50 to-white rounded-2xl border border-[#2a2a2a]/50 dark:border-[#2a2a2a]/50 border-gray-200/50 shadow-2xl pointer-events-auto scrollbar-thin scrollbar-thumb-[#3a3a3a] scrollbar-track-transparent">
                                {/* Header del Modal */}
                                <div className="sticky top-0 bg-gradient-to-r from-[#1f1f1f] to-[#252525] dark:from-[#1f1f1f] dark:to-[#252525] from-gray-100 to-gray-200 border-b border-[#2a2a2a]/50 dark:border-[#2a2a2a]/50 border-gray-300/50 px-6 py-4 rounded-t-2xl flex items-center justify-between z-10">
                                    <div className="flex items-center gap-3">
                                        <motion.div
                                            whileHover={{ scale: 1.1, rotate: 5 }}
                                            className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-sky-500 text-black font-bold text-lg shadow-lg shrink-0"
                                        >
                                            {getAvatarInitial(
                                                getCustomerDisplayName(
                                                    localOrder
                                                        ?.customerDetails
                                                        ?.name
                                                )
                                            )}                                        </motion.div>
                                        <div>
                                            <h2 className="text-lg font-bold text-[#f5f5f5] dark:text-[#f5f5f5] text-gray-900">
                                                {t("orderCard.details.title")}                                            </h2>
                                            <p className="text-sm text-[#ababab] dark:text-[#ababab] text-gray-600">
                                                {getShortOrderId(
                                                    localOrder,
                                                    t
                                                )}
                                            </p>
                                        </div>
                                    </div>
                                    <motion.button
                                        whileHover={{ scale: 1.1, rotate: 90 }}
                                        whileTap={{ scale: 0.9 }}
                                        onClick={() => setShowOrderDetails(false)}
                                        className="p-2 rounded-lg bg-[#2a2a2a]/50 dark:bg-[#2a2a2a]/50 bg-gray-200/50 text-[#ababab] dark:text-[#ababab] text-gray-600 hover:bg-red-500/20 hover:text-red-400 transition-colors shrink-0"
                                    >
                                        <X className="w-5 h-5" />
                                    </motion.button>
                                </div>

                                {/* Contenido del Modal */}
                                <div className="p-6 space-y-6">
                                    {/* Información del Cliente */}
                                    <div className="bg-gradient-to-r from-[#1f1f1f] to-[#252525] dark:from-[#1f1f1f] dark:to-[#252525] from-gray-100 to-gray-200 rounded-xl p-4 border border-[#2a2a2a]/50 dark:border-[#2a2a2a]/50 border-gray-300/50">
                                        <h3 className="text-sm font-semibold text-[#ababab] dark:text-[#ababab] text-gray-600 mb-3 uppercase tracking-wide">{t("orderCard.customer")}</h3>
                                        <div className="space-y-2">
                                            <div className="flex items-center gap-2">
                                                <User className="w-4 h-4 text-blue-400 dark:text-blue-400 text-blue-600" />
                                                <span className="text-sm font-medium text-[#f5f5f5] dark:text-[#f5f5f5] text-gray-900">
                                                    {getCustomerDisplayName(
                                                        localOrder
                                                            ?.customerDetails
                                                            ?.name
                                                    )}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-2 flex-wrap">
                                                {localOrder?.table && (
                                                    <>
                                                        <Table2 className="w-4 h-4 text-blue-400 dark:text-blue-400 text-blue-600" />
                                                        <span className="text-xs text-[#ababab] dark:text-[#ababab] text-gray-600">
                                                             {t(
                                                                 "orderCard.table"
                                                             )}{" "}
                                                            #{localOrder.table.tableNo}
                                                        </span>
                                                    </>
                                                )}
                                                {localOrder?.customerDetails?.guests !== undefined && (
                                                    <>
                                                        <Users className="w-4 h-4 text-blue-400 dark:text-blue-400 text-blue-600 ml-2" />

                                                        <span className="text-xs text-[#ababab] dark:text-[#ababab] text-gray-600">
                                                            {t(
                                                                "orderCard.guestCount",
                                                                {
                                                                    count:
                                                                        Number(
                                                                            localOrder
                                                                                ?.customerDetails
                                                                                ?.guests ||
                                                                            0
                                                                        ),
                                                                }
                                                            )}
                                                        </span>
                                                    </>
                                                )}
                                                <div className="flex items-center gap-1 ml-2">
                                                    <Hash className="w-4 h-4 text-blue-400 dark:text-blue-400 text-blue-600" />
                                                    <span className="text-xs font-mono text-[#ababab] dark:text-[#ababab] text-gray-600">
                                                        {getShortOrderId(
                                                            localOrder,
                                                            t
                                                        )}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Estado */}
                                    <div className="flex items-center justify-between">
                                        <span className="text-sm font-semibold text-[#ababab] dark:text-[#ababab] text-gray-600 uppercase tracking-wide">{t("orderCard.statusLabel")}</span>
                                        <motion.div
                                            whileHover={{ scale: 1.05 }}
                                            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold bg-gradient-to-r ${statusConfig.bg} ${statusConfig.border} ${statusConfig.text} shadow-lg`}
                                        >
                                            <StatusIcon className="w-3.5 h-3.5" />
                                            <span>
                                                {getStatusDisplayLabel(
                                                    currentStatus
                                                )}
                                            </span>
                                        </motion.div>
                                    </div>

                                    {productTypes.length > 0 && (
                                        <div className="bg-gradient-to-r from-[#1f1f1f] to-[#252525] dark:from-[#1f1f1f] dark:to-[#252525] from-gray-100 to-gray-200 rounded-xl p-4 border border-[#2a2a2a]/50 dark:border-[#2a2a2a]/50 border-gray-300/50">
                                            <h3 className="text-sm font-semibold text-[#ababab] dark:text-[#ababab] text-gray-600 mb-3 uppercase tracking-wide">
                                                {t("orderCard.productTypes")}
                                            </h3>
                                            <div className="flex flex-wrap gap-2">
                                                {productTypes.map((type) => (
                                                    <span
                                                        key={type}
                                                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-fuchsia-500/15 text-fuchsia-300 border border-fuchsia-500/25 text-xs font-medium"
                                                    >
                                                        <Package className="w-3.5 h-3.5" />
                                                        {type}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {statusHistory.length > 0 && (
                                        <div className="bg-gradient-to-r from-[#1f1f1f] to-[#252525] dark:from-[#1f1f1f] dark:to-[#252525] from-gray-100 to-gray-200 rounded-xl p-4 border border-[#2a2a2a]/50 dark:border-[#2a2a2a]/50 border-gray-300/50">
                                            <h3 className="text-sm font-semibold text-[#ababab] dark:text-[#ababab] text-gray-600 mb-3 uppercase tracking-wide">
                                                {t("orderCard.statusHistory")}                                            </h3>
                                            <div className="space-y-2 max-h-48 overflow-y-auto">
                                                {statusHistory.map((entry, idx) => (
                                                    <div
                                                        key={`${entry?.status || "estado"}-${entry?.changedAt || idx}`}
                                                        className="flex items-start justify-between gap-3 rounded-lg border border-[#2a2a2a]/50 dark:border-[#2a2a2a]/50 border-gray-300/50 bg-black/10 dark:bg-black/10 bg-white/40 px-3 py-2"
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                <span className="text-sm font-semibold text-[#f5f5f5] dark:text-[#f5f5f5] text-gray-900">
                                                                    {getStatusDisplayLabel(
                                                                        entry?.status
                                                                    )}
                                                                </span>
                                                                <span className="text-xs text-[#ababab] dark:text-[#ababab] text-gray-600">
                                                                    {t(
                                                                        "orderCard.changedBy",
                                                                        {
                                                                            name:
                                                                                getHistoryActorLabel(
                                                                                    entry,
                                                                                    t
                                                                                ),
                                                                        }
                                                                    )}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <span className="text-[11px] text-[#ababab] dark:text-[#ababab] text-gray-600 shrink-0">
                                                            {getHistoryDateLabel(
                                                                entry,
                                                                localization
                                                            )}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Items */}
                                    <div className="bg-gradient-to-r from-[#1f1f1f] to-[#252525] dark:from-[#1f1f1f] dark:to-[#252525] from-gray-100 to-gray-200 rounded-xl p-4 border border-[#2a2a2a]/50 dark:border-[#2a2a2a]/50 border-gray-300/50">
                                        <div className="flex items-center justify-between mb-3">
                                            <div className="flex items-center gap-2">
                                                <Package className="w-4 h-4 text-blue-400 dark:text-blue-400 text-blue-600" />
                                                <h3 className="text-sm font-semibold text-[#ababab] dark:text-[#ababab] text-gray-600 uppercase tracking-wide">
                                                    {t(
                                                        "orderCard.items"
                                                    )}
                                                </h3>
                                            </div>
                                            <span className="text-xs font-semibold bg-blue-500/20 text-blue-400 dark:text-blue-400 text-blue-600 px-2 py-1 rounded border border-blue-500/30">
                                                {t(
                                                    "orderCard.itemCount",
                                                    {
                                                        count:
                                                        totalItems,
                                                    }
                                                )}
                                            </span>
                                        </div>
                                        <div className="space-y-2 max-h-48 overflow-y-auto">
                                            {itemsSummary.length === 0 ? (
                                                <p className="text-sm text-[#ababab]">
                                                    {t(
                                                        "orderCard.noProducts"
                                                    )}
                                                </p>
                                            ) : (
                                                itemsSummary.map((itemSummary, idx) => (
                                                    <div
                                                        key={itemSummary.key || idx}
                                                        className="rounded-lg border border-white/5 bg-black/10 px-3 py-2"
                                                    >
                                                        <div className="flex items-start gap-2">
                <span className="text-blue-400 dark:text-blue-400 text-blue-600 shrink-0">
                    •
                </span>

                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex items-start justify-between gap-3">
                        <span className="text-sm font-semibold text-[#f5f5f5] dark:text-[#f5f5f5] text-gray-900">
                            {itemSummary.name}
                        </span>

                                                                    <span className="text-xs font-semibold text-[#ababab] shrink-0">
                            {itemSummary.quantityLabel}
                        </span>
                                                                </div>

                                                                {itemSummary.addons.length > 0 && (
                                                                    <div className="mt-2 space-y-1">
                                                                        {itemSummary.addons.map(
                                                                            (addon, addonIndex) => (
                                                                                <p
                                                                                    key={`${itemSummary.key}-modal-addon-${addonIndex}`}
                                                                                    className="text-xs font-medium text-emerald-300"
                                                                                >
                                                                                    + {addon.name}
                                                                                    {addon.quantity > 1
                                                                                        ? ` x${addon.quantity}`
                                                                                        : ""}
                                                                                </p>
                                                                            )
                                                                        )}
                                                                    </div>
                                                                )}

                                                                {itemSummary.modifiers.length > 0 && (
                                                                    <div className="mt-2 space-y-1">
                                                                        {itemSummary.modifiers.map(
                                                                            (modifier, modifierIndex) => (
                                                                                <p
                                                                                    key={`${itemSummary.key}-modal-modifier-${modifierIndex}`}
                                                                                    className="text-xs font-medium text-red-300"
                                                                                >
                                                                                    − {modifier.name}
                                                                                </p>
                                                                            )
                                                                        )}
                                                                    </div>
                                                                )}

                                                                {itemSummary.note && (
                                                                    <p className="mt-2 text-xs text-sky-300">
                                                                        {t(
                                                                            "orderCard.note"
                                                                        )}: {itemSummary.note}
                                                                    </p>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                    </div>

                                    {/* Información Adicional */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div className="bg-gradient-to-r from-[#1f1f1f] to-[#252525] dark:from-[#1f1f1f] dark:to-[#252525] from-gray-100 to-gray-200 rounded-xl p-4 border border-[#2a2a2a]/50 dark:border-[#2a2a2a]/50 border-gray-300/50">
                                            <div className="flex items-center gap-2 mb-2">
                                                <Calendar className="w-4 h-4 text-blue-400 dark:text-blue-400 text-blue-600" />
                                                <span className="text-xs font-semibold text-[#ababab] dark:text-[#ababab] text-gray-600 uppercase tracking-wide">{t("orderCard.createdAt")}</span>
                                            </div>
                                            <p className="text-sm text-[#f5f5f5] dark:text-[#f5f5f5] text-gray-900">{createdAtLabel}</p>
                                        </div>
                                        <div className="bg-gradient-to-r from-[#1f1f1f] to-[#252525] dark:from-[#1f1f1f] dark:to-[#252525] from-gray-100 to-gray-200 rounded-xl p-4 border border-[#2a2a2a]/50 dark:border-[#2a2a2a]/50 border-gray-300/50">
                                            <div className="flex items-center gap-2 mb-2">
                                                <Receipt className="w-4 h-4 text-blue-400 dark:text-blue-400 text-blue-600" />
                                                <span className="text-xs font-semibold text-[#ababab] dark:text-[#ababab] text-gray-600 uppercase tracking-wide">{t("orderCard.type")}</span>
                                            </div>
                                            <p className="text-sm text-[#f5f5f5] dark:text-[#f5f5f5] text-gray-900">
                                                {getOrderTypeLabel(
                                                    localOrder
                                                        ?.orderType
                                                        ?.label ||
                                                    localOrder
                                                        ?.orderType
                                                        ?.name ||
                                                    localOrder
                                                        ?.orderType ||
                                                    "",
                                                    t
                                                )}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Badges informativos */}
                                    {(localOrder?.ncfNumber || localOrder?.fiscal?.requested || localOrder?.bills?.split?.enabled) && (
                                        <div className="flex flex-wrap gap-2">
                                            {(localOrder?.ncfNumber || localOrder?.fiscal?.requested) && (
                                                <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-500/20 text-sky-400 border border-sky-500/30 text-xs font-medium">
                                                    <Receipt className="w-3.5 h-3.5" />
                                                    {localOrder?.ncfNumber ? `NCF: ${localOrder.ncfNumber}` : "NCF solicitado"}
                                                </span>
                                            )}
                                            {localOrder?.bills?.split?.enabled && (
                                                <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-500/20 text-blue-400 border border-blue-500/30 text-xs font-medium">
                                                    <CreditCard className="w-3.5 h-3.5" />
                                                    {t(
                                                        "orderCard.splitAccountBadge",
                                                        {
                                                            count:
                                                                localOrder
                                                                    ?.bills
                                                                    ?.split
                                                                    ?.accounts
                                                                    ?.length ||
                                                                0,
                                                        }
                                                    )}
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    {/* Acciones */}
                                    <div className="pt-4 border-t border-[#2a2a2a]/50 dark:border-[#2a2a2a]/50 border-gray-300/50 space-y-3">
                                        <h3 className="text-sm font-semibold text-[#ababab] dark:text-[#ababab] text-gray-600 uppercase tracking-wide mb-3">{t("orderCard.actionsLabel")}</h3>

                                        <div className="grid grid-cols-2 gap-3">
                                            {/* Atrás */}
                                            <motion.button
                                                type="button"
                                                onClick={handleBackFromModal}
                                                disabled={!canGoBack}
                                                whileHover={canGoBack ? { scale: 1.02 } : {}}
                                                whileTap={canGoBack ? { scale: 0.98 } : {}}
                                                className={`flex items-center justify-center gap-2 rounded-lg border px-4 py-3 text-sm font-semibold transition-all duration-200 ${
                                                    canGoBack
                                                        ? "border-[#3a3a3a] dark:border-[#3a3a3a] border-gray-300 text-[#f5f5f5] dark:text-[#f5f5f5] text-gray-900 bg-gradient-to-r from-[#1f1f1f] to-[#252525] dark:from-[#1f1f1f] dark:to-[#252525] from-gray-100 to-gray-200 hover:border-blue-500/50 hover:text-blue-400"
                                                        : "border-[#2a2a2a] dark:border-[#2a2a2a] border-gray-200 text-[#666] dark:text-[#666] text-gray-400 bg-[#1a1a1a] dark:bg-[#1a1a1a] bg-gray-100 cursor-not-allowed opacity-50"
                                                }`}
                                            >
                                                <ArrowLeft className="w-4 h-4" />
                                                <span>{t("orderCard.actions.back")}</span>
                                            </motion.button>

                                            {/* Siguiente */}
                                            <motion.button
                                                type="button"
                                                onClick={handleNextFromModal}
                                                disabled={!canGoForward}
                                                whileHover={canGoForward ? { scale: 1.02 } : {}}
                                                whileTap={canGoForward ? { scale: 0.98 } : {}}
                                                className={`flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition-all duration-200 ${
                                                    canGoForward
                                                        ? "bg-gradient-to-r from-green-500 to-emerald-500 text-white hover:shadow-lg hover:shadow-green-500/30"
                                                        : "bg-emerald-900/40 text-emerald-300 cursor-not-allowed opacity-50"
                                                }`}
                                            >
                                                <ArrowRight className="w-4 h-4" />
                                                <span>{primaryButtonLabel}</span>
                                            </motion.button>
                                        </div>
                                        {!["Completado", "Cancelado"].includes(currentStatus) && (
                                            <motion.button
                                                type="button"
                                                onClick={handleCompleteNow}
                                                disabled={isUpdating || Boolean(localOrder?.tableReleasedAt)}
                                                aria-busy={isUpdating}
                                                whileHover={{ scale: 1.02 }}
                                                whileTap={{ scale: 0.98 }}
                                                className="w-full flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition-all duration-200 bg-gradient-to-r from-cyan-500 to-blue-500 text-white hover:shadow-lg hover:shadow-cyan-500/30"
                                            >
                                                <CheckCircle2 className="w-4 h-4" />
                                                <span>{isUpdating ? "Procesando..." : t("orderCard.actions.markCompleted")}</span>
                                            </motion.button>
                                        )}

                                        {canAdminRecoverCancelled && (
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                <motion.button
                                                    type="button"
                                                    onClick={() => handleRecoverCancelled("En Progreso")}
                                                    whileHover={{ scale: 1.02 }}
                                                    whileTap={{ scale: 0.98 }}
                                                    className="flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition-all duration-200 bg-gradient-to-r from-sky-400 to-sky-500 text-black hover:shadow-lg hover:shadow-sky-500/30"
                                                >
                                                    <ArrowRight className="w-4 h-4" />
                                                    <span>{t(
                                                        "orderCard.actions.reactivate"
                                                    )}</span>
                                                </motion.button>

                                                <motion.button
                                                    type="button"
                                                    onClick={() => handleRecoverCancelled("Completado")}
                                                    whileHover={{ scale: 1.02 }}
                                                    whileTap={{ scale: 0.98 }}
                                                    className="flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition-all duration-200 bg-gradient-to-r from-blue-500 to-cyan-500 text-white hover:shadow-lg hover:shadow-blue-500/30"
                                                >
                                                    <CheckCircle2 className="w-4 h-4" />
                                                    <span>{t(
                                                        "orderCard.actions.markCompleted"
                                                    )}</span>
                                                </motion.button>
                                            </div>
                                        )}

                                        <div
                                            className={`grid grid-cols-1 ${
                                                canShowNormalInvoiceBtn &&
                                                fiscalCapable
                                                    ? "sm:grid-cols-3"
                                                    : canShowNormalInvoiceBtn ||
                                                    fiscalCapable
                                                        ? "sm:grid-cols-2"
                                                        : "sm:grid-cols-1"
                                            } gap-3`}
                                        >
                                            {/* Factura normal: solo orden completada y NO fiscal */}

                                            {canShowNormalInvoiceBtn && (
                                                <motion.button
                                                    type="button"
                                                    onClick={openOrGenerateInvoice}
                                                    whileHover={{ scale: 1.02 }}
                                                    whileTap={{ scale: 0.98 }}
                                                    className="flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition-all duration-200 bg-gradient-to-r from-slate-500/20 to-slate-700/20 text-slate-200 border border-slate-500/30 hover:bg-slate-500/30"
                                                >
                                                    <Receipt className="w-4 h-4" />
                                                    <span>
                                                        {t("orderCard.actions.viewInvoice")}
                                                    </span>
                                                </motion.button>
                                            )}



                                            {/* Comprobante Fiscal */}
                                            {fiscalCapable && (
                                                <motion.button
                                                    type="button"
                                                    onClick={openFiscal}
                                                    disabled={currentStatus === "Cancelado"}
                                                    whileHover={currentStatus !== "Cancelado" ? { scale: 1.02 } : {}}
                                                    whileTap={currentStatus !== "Cancelado" ? { scale: 0.98 } : {}}
                                                    className={`flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition-all duration-200 ${
                                                        currentStatus === "Cancelado"
                                                            ? "bg-sky-900/40 text-sky-300 cursor-not-allowed opacity-50"
                                                            : "bg-gradient-to-r from-sky-400 to-sky-500 text-black hover:shadow-lg hover:shadow-sky-500/30"
                                                    }`}
                                                >
                                                    <Receipt className="w-4 h-4" />
                                                    <span>{existingFiscal ? "Ver NCF" : "Comprobante Fiscal"}</span>
                                                </motion.button>
                                            )}

                                            {/* Dividir pago */}
                                            <motion.button
                                                type="button"
                                                onClick={openSplit}
                                                disabled={currentStatus === "Cancelado"}
                                                whileHover={currentStatus !== "Cancelado" ? { scale: 1.02 } : {}}
                                                whileTap={currentStatus !== "Cancelado" ? { scale: 0.98 } : {}}
                                                className={`flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition-all duration-200 ${
                                                    currentStatus === "Cancelado"
                                                        ? "bg-slate-900/40 text-slate-300 cursor-not-allowed opacity-50"
                                                        : "bg-gradient-to-r from-blue-500/20 to-cyan-500/20 text-blue-400 border border-blue-500/30 hover:bg-blue-500/30"
                                                }`}
                                            >
                                                <CreditCard className="w-4 h-4" />
                                                <span>{t(
                                                    "orderCard.actions.splitPayment"
                                                )}</span>
                                            </motion.button>
                                        </div>

                                        {/* Corrección auditada de órdenes normales */}
                                        {canOpenCorrection && (
                                            <button type="button" onClick={openCorrection}
                                                className="w-full rounded-lg border border-sky-400/40 bg-sky-400/10 px-4 py-3 text-sm font-semibold text-sky-200 hover:bg-sky-400/20">
                                                {t("orderCard.correction.action")}
                                            </button>
                                        )}

                                        {canCorrectOrder && (
                                            <button type="button" onClick={() => {setShowOrderDetails(false);setShowCorrectionHistory(true);}}
                                              className="w-full rounded-xl border border-slate-400/30 bg-slate-400/10 px-4 py-3 text-sm font-semibold text-slate-200 hover:bg-slate-400/20">
                                              {String(t("orderCard.correction.history")) === "orderCard.correction.history"
                                                ? (String(i18n.resolvedLanguage || i18n.language).startsWith("en") ? "Correction history" : "Historial de correcciones") : t("orderCard.correction.history")}
                                            </button>
                                        )}

                                        {/* Cancelar */}
                                        <motion.button
                                            type="button"
                                            onClick={handleCancel}
                                            disabled={currentStatus === "Cancelado" || !canCancelOrder}
                                            whileHover={currentStatus !== "Cancelado" && canCancelOrder ? { scale: 1.02 } : {}}
                                            whileTap={currentStatus !== "Cancelado" && canCancelOrder ? { scale: 0.98 } : {}}
                                            className={`w-full flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition-all duration-200 ${
                                                currentStatus === "Cancelado" || !canCancelOrder
                                                    ? "bg-red-900/40 text-red-400 cursor-not-allowed opacity-50"
                                                    : "bg-gradient-to-r from-red-500 to-red-600 text-white hover:shadow-lg hover:shadow-red-500/30"
                                            }`}
                                        >
                                            <X className="w-4 h-4" />
                                            <span>{t(
                                                "orderCard.actions.cancelOrder"
                                            )}
                                            </span>
                                        </motion.button>
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    </>
                )}
            </AnimatePresence>

            {showCorrectionModal && (
                <OrderCorrectionEditor
                    key={localOrder?._id}
                    order={localOrder}
                    onClose={() => setShowCorrectionModal(false)}
                    onSaved={(corrected, options = {}) => {
                        setLocalOrder(corrected);
                        onStatusChanged?.(corrected);
                        setShowCorrectionModal(false);
                        if (options.openInvoice) {
                            setInvoiceOrderSnapshot(corrected);
                            setInvoiceOrderOverride(null);
                            setInvoiceItemsOverride(null);
                            setShowInvoice(true);
                        }
                        if (options.openHistory) setShowCorrectionHistory(true);
                        enqueueSnackbar(t("orderCard.correction.saved"), {variant: "success"});
                    }}
                />
            )}

            {showCorrectionHistory && localOrder?._id && (
                <OrderCorrectionHistory orderId={localOrder._id} onClose={() => setShowCorrectionHistory(false)}/>
            )}

            {/* MODAL NOTA AL CANCELAR */}
            {showCancelNoteModal && (
                <div
                    className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 px-3 sm:px-4"
                    onClick={() => setShowCancelNoteModal(false)}
                >
                    <motion.div
                        initial={{ scale: 0.95, opacity: 0, y: 10 }}
                        animate={{ scale: 1, opacity: 1, y: 0 }}
                        exit={{ scale: 0.95, opacity: 0, y: 10 }}
                        className="w-full max-w-md rounded-2xl border border-red-500/20 bg-gradient-to-br from-[#151515] to-[#0b0b0b] p-5 shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <h3 className="text-white text-lg font-semibold">
                                    {t(
                                        "orderCard.cancelModal.title"
                                    )}
                                </h3>
                                <p className="text-xs text-gray-400 mt-1">
                                    {t(
                                        "orderCard.cancelModal.description"
                                    )}
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowCancelNoteModal(false)}
                                className="text-gray-400 hover:text-white"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="mt-4">
                            <label className="block text-xs text-gray-400 mb-1">
                                {t(
                                    "orderCard.cancelModal.noteLabel"
                                )}
                            </label>

                            <textarea
                                value={cancelOrderNote}
                                onChange={(e) => setCancelOrderNote(e.target.value)}
                                rows={5}
                                className="w-full rounded-xl border border-gray-800/70 bg-[#111111] px-4 py-3 text-sm text-white outline-none resize-none focus:border-red-500/40"
                                placeholder={
                                    t(
                                        "orderCard.cancelModal.notePlaceholder"
                                    )
                                }
                                autoFocus
                            />
                        </div>

                        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <button
                                type="button"
                                onClick={() => setShowCancelNoteModal(false)}
                                className="rounded-xl border border-white/10 bg-[#1f1f1f] px-4 py-3 text-sm font-semibold text-gray-300 hover:bg-[#2b2b2b] hover:text-white"
                            >
                                {t(
                                    "orderCard.actions.back"
                                )}
                            </button>

                            <button
                                type="button"
                                onClick={confirmCancelOrder}
                                disabled={isUpdating}
                                className={`rounded-xl px-4 py-3 text-sm font-semibold text-white transition-all ${
                                    isUpdating
                                        ? "bg-red-900/50 cursor-not-allowed"
                                        : "bg-gradient-to-r from-red-500 to-red-600 hover:shadow-lg hover:shadow-red-500/30"
                                }`}
                            >
                                {isUpdating
                                    ? t(
                                        "orderCard.cancelModal.cancelling"
                                    )
                                    : t(
                                        "orderCard.actions.cancelOrder"
                                    )
                                }
                            </button>
                        </div>
                    </motion.div>
                </div>
            )}
            {/* MODAL FISCAL */}
            {showFiscalModal && (
                <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/50 px-2 sm:px-4">
                    <div className="w-full max-w-md rounded-xl bg-[#1f1f1f] border border-white/10 shadow-xl p-4">
                        <div className="flex items-start justify-between">
                            <div>
                                <h3 className="text-white font-semibold text-lg">Comprobante Fiscal (NCF)</h3>
                                <p className="text-xs text-gray-400 mt-1">
                                    Completa los datos del cliente para generar la factura fiscal.
                                </p>
                            </div>
                            <button
                                onClick={() => setShowFiscalModal(false)}
                                className="text-gray-300 hover:text-white text-sm"
                            >
                                X
                            </button>
                        </div>
                        <div className="mt-4 grid gap-3">
                            <div className="relative">
                                <label className="block text-xs text-gray-400 mb-1">RNC o Cédula</label>
                                <input
                                    value={fiscalRnc}
                                    onChange={(e) => setFiscalRnc(e.target.value)}
                                    className="w-full bg-[#111] border border-white/10 rounded-lg px-3 py-2 text-white outline-none"
                                    placeholder="Ej: 101234567 o 001-0000000-0"
                                />
                                <p role="status" className="text-xs text-gray-400">{{FOUND:'Encontrado; se conserva el nombre manual.',NOT_FOUND:'No encontrado. Completa el nombre manualmente.',ERROR:'Error consultando RNC.'}[fiscalLookup.status]}</p>
                                {dgiiLoading && (
                                    <span className="absolute right-3 top-8 text-[11px] text-gray-400">
                    Buscando DGII...
                  </span>
                                )}
                            </div>

                            <div>
                                <label className="block text-xs text-gray-400 mb-1">Nombre / Razón social</label>
                                <input
                                    value={fiscalName}
                                    onChange={(e) => setFiscalName(e.target.value)}
                                    className="w-full bg-[#111] border border-white/10 rounded-lg px-3 py-2 text-white outline-none"
                                    placeholder="Se autocompleta si es RNC"
                                />
                            </div>

                            <div>
                                <label className="block text-xs text-gray-400 mb-1">Tipo NCF</label>
                                <select
                                    value={fiscalType}
                                    onChange={(e) => setFiscalType(e.target.value)}
                                    className="w-full bg-[#111] border border-white/10 rounded-lg px-3 py-2 text-white outline-none"
                                >
                                    {allowedNcfTypes.map((t) => (
                                        <option key={t} value={t}>
                                            {t === "B01" ? "B01 - Crédito Fiscal" : "B02 - Consumidor Final"}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="mt-5 flex gap-2">
                            <button
                                onClick={() => setShowFiscalModal(false)}
                                className="flex-1 rounded-lg border border-white/10 px-3 py-2 text-sm text-gray-200 hover:bg-white/5"
                            >
                                Cancelar
                            </button>
                            <button
                                onClick={saveFiscal}
                                disabled={savingFiscal}
                                className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold text-black ${
                                    savingFiscal ? "bg-sky-900/40 text-sky-300 cursor-not-allowed" : "bg-sky-400 hover:bg-sky-300"
                                }`}
                            >
                                {savingFiscal ? "Guardando..." : "Guardar y generar"}
                            </button>
                        </div>

                        <p className="mt-3 text-[11px] text-gray-500">
                            Nota: Si el RNC no existe en DGII, puedes escribir el nombre manualmente.
                        </p>
                    </div>
                </div>
            )}


            {/* INVOICE */}

             {showInvoice && (
                 <Invoice
                     order={invoiceOrderOverride || invoiceOrderSnapshot || localOrder}
                     itemsOverride={invoiceItemsOverride}
                     onClose={() => {
                         setShowInvoice(false);
                         setInvoiceOrderSnapshot(null);
                         setInvoiceOrderOverride(null);
                         setInvoiceItemsOverride(null);
                         setInvoiceTitle(
                             t(
                                 "orderCard.invoice"
                             )
                         );
                         setSelectedBillForInvoice(null);
                     }}
                 />
             )}
            {/* Split Bill Modal (Dividir pago) */}
            {showSplitModal && localOrder && (
                <SplitBillModal
                    onClose={() => setShowSplitModal(false)}
                    order={localOrder}
                    onSave={handleSaveSplit}
                />
            )}
            {showSplitInvoices && (
                  <SplitInvoicesModal
                    open={showSplitInvoices}
                    onClose={() => setShowSplitInvoices(false)}
                    splitBills={lastSplitBills}
                    onPrint={openInvoiceForBill}
                  />
                )}
        </>
    );
};

const areOrderCardPropsEqual = (previousProps, nextProps) => {
    const previousOrder = previousProps?.order || {};
    const nextOrder = nextProps?.order || {};

    return (
        previousOrder?._id === nextOrder?._id &&
        previousOrder?.updatedAt === nextOrder?.updatedAt &&
        previousOrder?.orderStatus === nextOrder?.orderStatus &&
        previousOrder?.paymentStatus === nextOrder?.paymentStatus &&
        previousProps?.viewMode === nextProps?.viewMode &&
        previousProps?.currentTime === nextProps?.currentTime &&
        previousProps?.tenantInfo === nextProps?.tenantInfo &&
        previousProps?.onStatusChanged === nextProps?.onStatusChanged
    );
};

export default memo(OrderCard, areOrderCardPropsEqual);
