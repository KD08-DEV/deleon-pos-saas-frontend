// src/pages/admin/MenuManagement.jsx
import React, { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSelector } from "react-redux";
import {
    Plus,
    Edit,
    Trash2,
    Search,
    Image as ImageIcon,
    X,
    Save,
    Tag,
    DollarSign,
    Package,
    Scale
} from "lucide-react";

import { addDish, getDishes, deleteDish, updateDish } from "../../https";
import { enqueueSnackbar } from "notistack";
import { useTranslation } from "react-i18next";
import api, { getScope } from "../../lib/api";
import { resolveImageUrl } from "../../lib/imageUrl";
import useTenant from "../../hooks/useTenant";
import {
    formatMoney,
    getTenantLocalization,
    getDefaultWeightUnit,
} from "../../lib/localization";
const extractDishList = (response) => {
    const raw =
        response?.data?.data?.items ??
        response?.data?.items ??
        response?.data?.data ??
        response?.data?.dishes ??
        response?.data ??
        [];

    return Array.isArray(raw) ? raw : [];
};

const MENU_PRODUCT_TYPES = [
    {
        value: "none",
        titleKey: "menuManagement.productTypes.none.title",
        descKey: "menuManagement.productTypes.none.description",
    },
    {
        value: "direct",
        titleKey: "menuManagement.productTypes.direct.title",
        descKey: "menuManagement.productTypes.direct.description",
    },
    {
        value: "recipe",
        titleKey: "menuManagement.productTypes.recipe.title",
        descKey: "menuManagement.productTypes.recipe.description",
    },
];

const normalizeInventoryType = (value) => {
    const v = String(value || "none").trim();
    return ["none", "direct", "ingredient", "recipe"].includes(v) ? v : "none";
};

const createLocalOptionId = () => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }

    return `option-${Date.now()}-${Math.random().toString(36).slice(2)}`;
};

const normalizeEditableIngredients = (items) => {
    if (!Array.isArray(items)) return [];

    return items.map((item) => ({
        _id: item?._id || null,
        localId: item?._id || item?.localId || createLocalOptionId(),
        ingredientDishId:
            item?.ingredientDishId?._id ||
            item?.ingredientDishId ||
            item?.dishId ||
            null,
        name: String(item?.name || item?.label || "").trim(),
        active: item?.active !== false,
    }));
};

const normalizeEditableExtras = (items) => {
    if (!Array.isArray(items)) return [];

    return items.map((item) => ({
        _id: item?._id || null,
        localId: item?._id || item?.localId || createLocalOptionId(),
        extraDishId:
            item?.extraDishId?._id ||
            item?.extraDishId ||
            item?.dishId ||
            null,
        name: String(item?.name || item?.label || "").trim(),
        price: item?.price != null ? String(item.price) : "",
        maxQuantity:
            item?.maxQuantity != null
                ? String(item.maxQuantity)
                : "5",
        active: item?.active !== false,
    }));
};

const hasDuplicateNames = (items) => {
    const names = items
        .map((item) => String(item?.name || "").trim().toLowerCase())
        .filter(Boolean);

    return new Set(names).size !== names.length;
};
const MenuManagement = ({ currentUser }) => {
    const { t } = useTranslation();

    const reduxUserData =
        useSelector(
            (state) =>
                state.user.userData
        );

    const { tenantInfo, isRetail } =
        useTenant();

    const localization =
        getTenantLocalization(
            tenantInfo
        );

    const currency = (value) =>
        formatMoney(
            value,
            localization
        );
    const defaultWeightUnit =
        getDefaultWeightUnit(
            localization
        );

    // ======================================================
    // USUARIO EFECTIVO
    // ======================================================

    const effectiveUser = {
        ...(reduxUserData || {}),
        ...(currentUser || {}),

        permissions: {
            ...(reduxUserData?.permissions || {}),
            ...(currentUser?.permissions || {}),

            products: {
                ...(reduxUserData
                    ?.permissions
                    ?.products || {}),

                ...(currentUser
                    ?.permissions
                    ?.products || {}),
            },

            inventory: {
                ...(reduxUserData
                    ?.permissions
                    ?.inventory || {}),

                ...(currentUser
                    ?.permissions
                    ?.inventory || {}),
            },

            orders: {
                ...(reduxUserData
                    ?.permissions
                    ?.orders || {}),

                ...(currentUser
                    ?.permissions
                    ?.orders || {}),
            },
        },
    };


    // ======================================================
    // TENANT
    // ======================================================

    const tenantId =
        effectiveUser?.tenantId ||
        tenantInfo?.tenantId ||
        localStorage.getItem(
            "tenantId"
        ) ||
        "";


    // ======================================================
    // CONFIGURACIÓN FISCAL / IMPUESTOS
    // ======================================================

    const {
        data:
            fiscalConfigData,
    } = useQuery({
        queryKey: [
            "menu-tax-config",
            tenantId,
        ],

        queryFn: async () => {
            const res =
                await api.get(
                    "/api/admin/fiscal-config"
                );

            return (
                res.data?.data ||
                null
            );
        },

        enabled:
            Boolean(tenantId),

        staleTime:
            30_000,

        retry:
            false,
    });


    const taxConfig =
        fiscalConfigData
            ?.taxConfig ||
        tenantInfo
            ?.taxConfig || {
            enabled: false,
            defaultTaxId: null,
            taxes: [],
        };


    const activeTaxes =
        useMemo(
            () =>
                (
                    Array.isArray(
                        taxConfig?.taxes
                    )
                        ? taxConfig.taxes
                        : []
                ).filter(
                    (tax) =>
                        tax?.active !==
                        false
                ),
            [
                taxConfig?.taxes,
            ]
        );


    const serviceChargeConfig = useMemo(() => {
        const cfg = tenantInfo?.features?.serviceCharges || {};
        return {
            enabled: cfg?.enabled === true,
            charges: (Array.isArray(cfg?.charges) ? cfg.charges : []).filter(
                (charge) => charge?.id && charge?.active !== false
            ),
        };
    }, [tenantInfo?.features?.serviceCharges]);

    const toggleDishServiceCharge = (chargeId) => {
        setDishForm((prev) => {
            const current = new Set((prev.serviceChargeIds || []).map(String));
            if (current.has(String(chargeId))) current.delete(String(chargeId));
            else current.add(String(chargeId));
            return { ...prev, serviceChargeIds: [...current] };
        });
    };

    const productCustomizationEnabled =
        tenantInfo
            ?.features
            ?.productCustomization
            ?.enabled === true;


    const role = effectiveUser?.membershipRole || effectiveUser?.role;
    const normalizedRole = String(role || "").trim().toLowerCase();

    const userPermissions = effectiveUser?.permissions || {};

    const isOwnerOrAdmin = ["owner", "admin"].includes(normalizedRole);

    const canCreateProduct =
        isOwnerOrAdmin || userPermissions?.products?.create === true;

    const canEditProduct =
        isOwnerOrAdmin || userPermissions?.products?.update === true;

    const canDeleteProduct =
        isOwnerOrAdmin || userPermissions?.products?.delete === true;



    useEffect(() => {
        if (tenantId) {
            localStorage.setItem("tenantId", tenantId);
        }
    }, [tenantId]);

    const queryClient = useQueryClient();

    const [searchTerm, setSearchTerm] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [selectedCategory, setSelectedCategory] = useState("");
    const [confirmDelete, setConfirmDelete] = useState({
        open: false,
        dish: null,
    });
    const [showDishModal, setShowDishModal] = useState(false);
    const PAGE_SIZE = 48; // puedes subirlo a 100 si quieres ver casi todo de una vez
    const CATEGORY_FETCH_LIMIT = 1000;

    const [page, setPage] = useState(1);
    const limit = PAGE_SIZE;
    const [editingDish, setEditingDish] = useState(null);
    const [dishForm, setDishForm] = useState({
        name: "",
        category: "",
        taxId: "",
        taxIncludedOverride: "inherit",
        serviceChargeMode: "ALL",
        serviceChargeIds: [],
        inventoryCategoryId: "",
        productionArea: "kitchen",
        isInventoryItem: false,
        allowCustomPrice: false,
        price: "",
        sellMode: "unit",
        weightUnit:
        defaultWeightUnit,
        avgCost: "",
        lastCost: "",
        pricePerLb: "",
        imageFile: null,
        inventoryType: "none",
        allowNegativeStock: true,

        customizationEnabled: false,
        removableIngredients: [],
        extras: [],
    });
    const [showInvCatModal, setShowInvCatModal] = useState(false);
    const [invCatForm, setInvCatForm] = useState({
        name: "",
        description: "",
        color: "#38bdf8",
        icon: "Package",
    });


    const {
        data,
        isLoading,
        isFetching,
        isError
    } = useQuery({
        queryKey: [
            "dishes",
            tenantId,
            page,
            limit,
            debouncedSearch,
            selectedCategory
        ],
        queryFn: () =>
            getDishes({
                tenantId,
                page,
                limit,
                search: debouncedSearch,
                category: selectedCategory,
            }),
        enabled: Boolean(tenantId),
        staleTime: 30_000,
        placeholderData: (previousData) => previousData,
    });

    const { data: allDishesData } = useQuery({
        queryKey: [
            "dishes-all-for-categories",
            tenantId,
            debouncedSearch
        ],
        queryFn: () =>
            getDishes({
                tenantId,
                page: 1,
                limit: CATEGORY_FETCH_LIMIT,
                search: debouncedSearch,
            }),
        enabled: Boolean(tenantId),
        staleTime: 30_000,
    });

    const { data: customizationData, isError: customizationError, isFetching: customizationLoading, refetch: refreshCustomization } = useQuery({
        queryKey: ["customization-inventory-options", tenantId, getScope().clientId],
        enabled: Boolean(tenantId && showDishModal), staleTime: 0, refetchOnWindowFocus: "always",
        queryFn: async () => {
            const rows = []; let page = 1; let pages = 1;
            do {
                const response = await getDishes({tenantId, page, limit: 200, includeInventory: true});
                rows.push(...extractDishList(response));
                pages = response?.data?.data?.totalPages || 1; page++;
            } while (page <= pages);
            return rows;
        },
    });
    const customizationOptions = customizationData || [];
    const dishes = useMemo(() => extractDishList(data), [data]);
    const allDishes = useMemo(() => extractDishList(allDishesData), [allDishesData]);

    const total =
        data?.data?.data?.total ??
        data?.data?.total ??
        dishes.length;

    const totalPages =
        data?.data?.data?.totalPages ??
        data?.data?.totalPages ??
        1;
    const [invCats, setInvCats] = useState([]);

    const getDishCategoryLabel = (dish) => {
        return (
            String(dish?.category || "").trim() ||
            t("menuManagement.fallbacks.uncategorized")
        );
    };

    // Obtener categorías únicas
// ✅ Categorías únicas (usando la misma lógica del badge)
    const categories = useMemo(() => {
        const map = new Map();

        for (const dish of allDishes) {
            const value = String(dish?.category || "").trim();
            if (!value) continue;

            const label = String(getDishCategoryLabel(dish) || value).trim();

            if (!map.has(value)) {
                map.set(value, {
                    value,
                    label,
                });
            }
        }

        return Array.from(map.values()).sort((a, b) =>
            a.label.localeCompare(b.label)
        );
    }, [allDishes, invCats]);

    // Filtrar platos
    const filteredDishes = dishes;

    const resetForm = () => {
        setDishForm({
            name: "",
            category: "",
            taxId: "",
            taxIncludedOverride: "inherit",
            serviceChargeMode: "ALL",
            serviceChargeIds: [],
            inventoryType: "none",
            allowNegativeStock: true,
            inventoryCategoryId: "",
            productionArea: "kitchen",
            isInventoryItem: false,
            allowCustomPrice: false,
            price: "",
            sellMode: "unit",
            weightUnit:
            defaultWeightUnit,
            pricePerLb: "",
            avgCost: "",
            lastCost: "",
            imageFile: null,

            customizationEnabled: false,
            removableIngredients: [],
            extras: [],
        });

        setEditingDish(null);
    };

    const openAddModal = () => {
        if (!canCreateProduct) {
            enqueueSnackbar(
                t("menuManagement.messages.noCreatePermission"),
                { variant: "warning" }
            );
            return;
        }

        resetForm();
        setShowDishModal(true);
    };

    const openEditModal = (dish) => {
        if (!canEditProduct) {
            enqueueSnackbar(
                t("menuManagement.messages.noEditPermission"),
                { variant: "warning" }
            );
            return;
        }
        const categoryName = String(dish?.category || "").trim();

        const invIdFromDish =
            dish?.inventoryCategoryId?._id ||
            dish?.inventoryCategoryId ||
            "";

        const invByName = invCats.find(
            (cat) =>
                String(cat?.name || "").trim().toLowerCase() ===
                categoryName.toLowerCase()
        );

        const invId = invIdFromDish || invByName?._id || "";
        setEditingDish(dish);
        setDishForm({
            name: dish.name || "",
            taxId:
                dish?.taxId ||
                "",

            taxIncludedOverride:
                typeof dish
                    ?.taxIncludedOverride ===
                "boolean"
                    ? (
                        dish
                            .taxIncludedOverride
                            ? "included"
                            : "excluded"
                    )
                    : "inherit",
            serviceChargeMode: dish?.serviceChargeMode === "CUSTOM" ? "CUSTOM" : "ALL",
            serviceChargeIds: Array.isArray(dish?.serviceChargeIds) ? dish.serviceChargeIds.map(String) : [],
            category: categoryName,
            inventoryType: normalizeInventoryType(dish.inventoryType),
            allowNegativeStock: dish.allowNegativeStock !== false,
            productionArea: dish.productionArea || "kitchen",
            allowCustomPrice: Boolean(dish.allowCustomPrice),
            inventoryCategoryId: invId,
            price: dish.price?.toString() || "",
            sellMode: dish.sellMode || "unit",
            weightUnit:
                dish.weightUnit ||
                defaultWeightUnit,
            isInventoryItem: false,
            pricePerLb: dish.pricePerLb?.toString() || "",
            avgCost: dish.avgCost != null ? String(dish.avgCost) : "",
            lastCost: dish.lastCost != null ? String(dish.lastCost) : "",
            imageFile: null,

            customizationEnabled:
                dish?.customization?.enabled === true,
            removableIngredients: normalizeEditableIngredients(
                dish?.customization?.removableIngredients
            ),
            extras: normalizeEditableExtras(
                dish?.customization?.extras
            ),
        });

        setShowDishModal(true);
    };

    const closeModal = () => {
        setShowDishModal(false);
        resetForm();
    };

    const createInvCatMutation = useMutation({
        mutationFn: (data) =>
            api.post(
                "/api/admin/inventory/categories",
                data
            ),

        onSuccess: async (res) => {
            enqueueSnackbar(
                t(
                    "menuManagement.messages.categoryCreated"
                ),
                {
                    variant: "success",
                }
            );

            await reloadInvCats();

            const created =
                res?.data?.data ||
                res?.data?.category ||
                res?.data?.item ||
                res?.data;

            if (created?._id) {
                setDishForm((f) => ({
                    ...f,
                    inventoryCategoryId:
                    created._id,
                    category:
                        String(
                            created.name || ""
                        ).trim(),
                    isInventoryItem:
                        false,
                }));
            }

            setShowInvCatModal(
                false
            );

            setInvCatForm({
                name: "",
                description: "",
                color: "#38bdf8",
                icon: "Package",
            });
        },

        onError: (error) => {
            enqueueSnackbar(
                error
                    ?.response
                    ?.data
                    ?.message ||
                t(
                    "menuManagement.messages.categoryCreateFailed"
                ),
                {
                    variant: "error",
                }
            );
        },
    });

    const createMutation = useMutation({
        mutationFn: (formData) =>
            addDish(
                formData,
                tenantId
            ),

        onSuccess: () => {
            enqueueSnackbar(
                t(
                    "menuManagement.messages.dishCreated"
                ),
                {
                    variant: "success",
                }
            );

            queryClient.invalidateQueries({
                queryKey: [
                    "dishes",
                    tenantId,
                ],
            });

            queryClient.invalidateQueries({
                queryKey: [
                    "inventory/items",
                ],
            });

            queryClient.invalidateQueries({
                queryKey: [
                    "inventory/low-stock",
                ],
            });

            closeModal();
        },

        onError: (error) => {
            enqueueSnackbar(
                error
                    ?.response
                    ?.data
                    ?.message ||
                t(
                    "menuManagement.messages.dishCreateFailed"
                ),
                {
                    variant: "error",
                }
            );
        },
    });

    const updateMutation = useMutation({
        mutationFn: ({
                         id,
                         formData,
                     }) =>
            updateDish(
                id,
                formData
            ),

        onSuccess: () => {
            enqueueSnackbar(
                t(
                    "menuManagement.messages.dishUpdated"
                ),
                {
                    variant: "success",
                }
            );

            queryClient.invalidateQueries({
                queryKey: [
                    "dishes",
                    tenantId,
                ],
            });

            queryClient.invalidateQueries({
                queryKey: [
                    "inventory/items",
                ],
            });

            queryClient.invalidateQueries({
                queryKey: [
                    "inventory/low-stock",
                ],
            });

            closeModal();
        },

        onError: (error) => {
            enqueueSnackbar(
                error
                    ?.response
                    ?.data
                    ?.message ||
                t(
                    "menuManagement.messages.dishUpdateFailed"
                ),
                {
                    variant: "error",
                }
            );
        },
    });

    const deleteMutation = useMutation({
        mutationFn: (id) =>
            deleteDish(id),

        onSuccess: () => {
            enqueueSnackbar(
                t(
                    "menuManagement.messages.dishDeleted"
                ),
                {
                    variant: "success",
                }
            );

            queryClient.invalidateQueries({
                queryKey: [
                    "dishes",
                    tenantId,
                ],
            });
        },

        onError: (error) => {
            enqueueSnackbar(
                error
                    ?.response
                    ?.data
                    ?.message ||
                t(
                    "menuManagement.messages.dishDeleteFailed"
                ),
                {
                    variant: "error",
                }
            );
        },
    });

    const reloadInvCats = async () => {
        try {
            const res = await api.get("/api/admin/inventory/categories");
            const list = res?.data?.data || res?.data?.data?.data || [];
            setInvCats(Array.isArray(list) ? list : []);
        } catch {
            setInvCats([]);
        }
    };


    useEffect(() => {
        reloadInvCats();
    }, []);
    useEffect(() => {
        setPage(1);
    }, [debouncedSearch, selectedCategory]);

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchTerm.trim());
        }, 400);

        return () => clearTimeout(timer);
    }, [searchTerm]);

    const addRemovableIngredient = () => {
        setDishForm((current) => ({
            ...current,
            removableIngredients: [
                ...(current.removableIngredients || []),
                {
                    localId: createLocalOptionId(),
                    ingredientDishId: null,
                    name: "",
                    active: true,
                },
            ],
        }));
    };

    const updateRemovableIngredient = (localId, patch) => {
        setDishForm((current) => ({
            ...current,
            removableIngredients: (current.removableIngredients || []).map((item) =>
                item.localId === localId
                    ? { ...item, ...patch }
                    : item
            ),
        }));
    };

    const removeRemovableIngredient = (localId) => {
        setDishForm((current) => ({
            ...current,
            removableIngredients: (current.removableIngredients || []).filter(
                (item) => item.localId !== localId
            ),
        }));
    };

    const addExtra = () => {
        setDishForm((current) => ({
            ...current,
            extras: [
                ...(current.extras || []),
                {
                    localId: createLocalOptionId(),
                    extraDishId: null,
                    name: "",
                    price: "",
                    maxQuantity: "5",
                    active: true,
                },
            ],
        }));
    };

    const updateExtra = (localId, patch) => {
        setDishForm((current) => ({
            ...current,
            extras: (current.extras || []).map((item) =>
                item.localId === localId
                    ? { ...item, ...patch }
                    : item
            ),
        }));
    };

    const selectExistingExtraDish = (localId, dishId) => {
        const selectedDish = customizationOptions.find(
            (dish) => String(dish?._id) === String(dishId)
        );

        if (!selectedDish) {
            updateExtra(localId, { extraDishId: null });
            return;
        }

        updateExtra(localId, {
            extraDishId: selectedDish._id,
            name: String(selectedDish.name || "").trim(),
            price: String(Number(selectedDish.price || 0)),
        });
    };

    const removeExtra = (localId) => {
        setDishForm((current) => ({
            ...current,
            extras: (current.extras || []).filter(
                (item) => item.localId !== localId
            ),
        }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();

        if (!tenantId) {
            enqueueSnackbar(
                t(
                    "menuManagement.messages.tenantMissing"
                ),
                {
                    variant: "warning",
                }
            );

            return;
        }
        if (
            editingDish &&
            !canEditProduct
        ) {
            enqueueSnackbar(
                t(
                    "menuManagement.messages.noEditPermission"
                ),
                {
                    variant: "warning",
                }
            );

            return;
        }

        if (
            !editingDish &&
            !canCreateProduct
        ) {
            enqueueSnackbar(
                t(
                    "menuManagement.messages.noCreatePermission"
                ),
                {
                    variant: "warning",
                }
            );

            return;
        }
        const normalizedInventoryType = normalizeInventoryType(dishForm.inventoryType);
        const isDirectStockProduct = normalizedInventoryType === "direct";
        const category = String(dishForm.category || "").trim();

        if (!category) {
            enqueueSnackbar(
                t(
                    "menuManagement.messages.categoryRequired"
                ),
                {
                    variant: "warning",
                }
            );

            return;
        }

        if (
            !dishForm.inventoryCategoryId
        ) {
            enqueueSnackbar(
                t(
                    "menuManagement.messages.selectCategory"
                ),
                {
                    variant: "warning",
                }
            );

            return;
        }

        const cleanedIngredients = (dishForm.removableIngredients || [])
            .map((item) => ({
                ...(item._id ? {_id:item._id} : {}),
                ingredientDishId: item?.ingredientDishId || null,
                name: String(item?.name || "").trim(),
                active: item?.active !== false,
            }))
            .filter((item) => item.name);

        const cleanedExtras = (dishForm.extras || [])
            .map((item) => ({
                ...(item._id ? {_id:item._id} : {}),
                extraDishId: item?.extraDishId || null,
                name: String(item?.name || "").trim(),
                price: Number(item?.price || 0),
                maxQuantity: Math.max(
                    1,
                    Math.floor(Number(item?.maxQuantity || 1))
                ),
                active: item?.active !== false,
            }))
            .filter((item) => item.name);

        if (
            productCustomizationEnabled &&
            dishForm.customizationEnabled &&
            cleanedIngredients.length === 0 &&
            cleanedExtras.length === 0
        ) {
            enqueueSnackbar(
                t(
                    "menuManagement.messages.customizationRequired"
                ),
                {
                    variant: "warning",
                }
            );
            return;
        }

        if (
            productCustomizationEnabled &&
            dishForm.customizationEnabled &&
            (
                hasDuplicateNames(cleanedIngredients) ||
                hasDuplicateNames(cleanedExtras)
            )
        ) {
            enqueueSnackbar(
                t(
                    "menuManagement.messages.duplicateCustomizationNames"
                ),
                {
                    variant: "warning",
                }
            );
            return;
        }

        const hasInvalidExtra = cleanedExtras.some(
            (extra) =>
                !Number.isFinite(extra.price) ||
                extra.price < 0 ||
                !Number.isFinite(extra.maxQuantity) ||
                extra.maxQuantity < 1
        );

        if (
            productCustomizationEnabled &&
            dishForm.customizationEnabled &&
            hasInvalidExtra
        ) {
            enqueueSnackbar(
                t(
                    "menuManagement.messages.invalidExtra"
                ),
                {
                    variant: "warning",
                }
            );
            return;
        }

        const formData = new FormData();

        formData.append("name", String(dishForm.name || "").trim());
        formData.append("category", category);

        if (dishForm.inventoryCategoryId) {
            formData.append("inventoryCategoryId", String(dishForm.inventoryCategoryId));
        } else {
            formData.append("inventoryCategoryId", "");
        }


        formData.append("productionArea", String(dishForm.productionArea || "kitchen").trim());
        // ======================================================
// IMPUESTOS DEL PRODUCTO
// ======================================================

// Vacío = impuesto predeterminado.
        formData.append(
            "taxId",
            String(
                dishForm.taxId ||
                ""
            )
        );

// inherit se manda vacío para que
// MongoDB guarde null.
        let taxIncludedValue =
            "";

        if (
            dishForm
                .taxIncludedOverride ===
            "included"
        ) {
            taxIncludedValue =
                "true";
        }

        if (
            dishForm
                .taxIncludedOverride ===
            "excluded"
        ) {
            taxIncludedValue =
                "false";
        }

        formData.append(
            "taxIncludedOverride",
            taxIncludedValue
        );

        // ======================================================
        // CARGOS / PROPINA LEGAL DEL PRODUCTO
        // ======================================================
        if (serviceChargeConfig.enabled && serviceChargeConfig.charges.length > 0) {
            const mode = dishForm.serviceChargeMode === "CUSTOM" ? "CUSTOM" : "ALL";
            formData.append("serviceChargeMode", mode);
            formData.append(
                "serviceChargeIds",
                JSON.stringify(mode === "CUSTOM" ? (dishForm.serviceChargeIds || []) : [])
            );
        }
        const sellMode = dishForm.sellMode || "unit";
        const weightUnit =
            dishForm.weightUnit ||
            defaultWeightUnit;

        formData.append("sellMode", sellMode);
        formData.append("weightUnit", weightUnit);
        formData.append("allowCustomPrice", dishForm.allowCustomPrice ? "true" : "false");

        // ✅ Recomendado: explícito
        formData.append("inventoryType", normalizedInventoryType);

        if (isDirectStockProduct) {
            formData.append("stockMin", "0");
            formData.append(
                "allowNegativeStock",
                dishForm.allowNegativeStock !== false ? "true" : "false"
            );
        } else {
            formData.append("stockMin", "");
            formData.append("allowNegativeStock", "false");
        }

        formData.append("isInventoryItem", "false");
        // ✅ NO mandar vacío


        const priceRaw =
            sellMode === "weight" ? dishForm.pricePerLb : dishForm.price;

        const basePrice = Math.round(Number(priceRaw || 0) * 100) / 100;


        formData.append("price", String(basePrice));

        if (sellMode === "weight") {
            formData.append("pricePerLb", String(basePrice));
        } else {
            formData.append("pricePerLb", "");
        }

        if (isDirectStockProduct) {
            formData.append("avgCost", dishForm.avgCost ?? "");
            formData.append("lastCost", dishForm.lastCost ?? "");
        } else {
            formData.append("avgCost", "");
            formData.append("lastCost", "");
        }
        // Solo enviamos estos campos cuando el tenant tiene la función habilitada.
        // Así, un cliente sin personalización no borra configuraciones por accidente.
        if (productCustomizationEnabled) {
            const customizationEnabled =
                dishForm.sellMode !== "weight" &&
                dishForm.customizationEnabled === true;

            formData.append(
                "customizationEnabled",
                customizationEnabled ? "true" : "false"
            );

            formData.append(
                "removableIngredients",
                JSON.stringify(cleanedIngredients)
            );

            formData.append(
                "extras",
                JSON.stringify(cleanedExtras)
            );
        }

        if (dishForm.imageFile) {
            formData.append("image", dishForm.imageFile);
        }

        if (editingDish?._id) {
            updateMutation.mutate({ id: editingDish._id, formData });
        } else {
            createMutation.mutate(formData);
        }
    };


    if (isLoading) {
        return (
            <div className="text-center py-8 text-gray-400">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#38bdf8] mx-auto" />

                <p className="mt-2">
                    {t(
                        "menuManagement.loading"
                    )}
                </p>
            </div>
        );
    }

    if (isError) {
        return (
            <div className="text-center py-8 text-red-400">
                {t(
                    "menuManagement.loadError"
                )}
            </div>
        );
    }

    return (
        <div>
            <div className="flex items-center justify-between mb-6">
                <div>
                    <h2 className="text-2xl font-bold text-white flex items-center gap-2">
                        <Package className="w-6 h-6 text-[#38bdf8]" />

                        {t(
                            "menuManagement.title"
                        )}
                    </h2>

                    <p className="text-sm text-gray-400 mt-1">
                        {t(
                            "menuManagement.description"
                        )}
                    </p>
                </div>
                {canCreateProduct && (
                    <button
                        onClick={openAddModal}
                        className="flex items-center gap-2 px-4 py-2 bg-[#38bdf8] text-black rounded-lg font-semibold hover:bg-[#7dd3fc] transition-all"
                    >
                        <Plus className="w-4 h-4" />
                        {t(
                            "menuManagement.actions.addDish"
                        )}
                    </button>
                )}
            </div>

            {/* Filtros */}
            <div className="mb-6 rounded-lg border border-gray-800/50 bg-gradient-to-br from-[#111111] to-[#0a0a0a] p-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
                        <input
                            type="text"
                            placeholder={
                                t(
                                    "menuManagement.filters.searchPlaceholder"
                                )
                            }
                            value={searchTerm}
                            onChange={(e) => {
                                setSearchTerm(e.target.value);
                            }}
                            className="w-full pl-10 p-2 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50"
                        />
                    </div>

                    <select
                        value={selectedCategory}
                        onChange={(e) => setSelectedCategory(e.target.value)}
                        className="p-2 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50"
                    >
                        <option value="">
                            {t(
                                "menuManagement.filters.allCategories"
                            )}
                        </option>
                        {categories.map((cat) => (
                            <option key={cat.value} value={cat.value}>
                                {cat.label}
                            </option>
                        ))}
                    </select>
                </div>

                {isFetching && debouncedSearch && (
                    <div className="mt-3 flex items-center gap-2 text-sm text-gray-400">
                        <div className="h-4 w-4 rounded-full border-2 border-[#38bdf8] border-t-transparent animate-spin" />
                        {t(
                            "menuManagement.filters.searching"
                        )}
                    </div>
                )}
            </div>

            {/* Grid de platos */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredDishes.map((dish) => (
                    <div
                        key={dish._id}
                        className="bg-gradient-to-br from-[#111111] to-[#0a0a0a] border border-gray-800/50 rounded-lg overflow-hidden hover:border-[#38bdf8]/50 transition-all group"
                    >
                        {/* Imagen */}
                        <div className="relative h-48 bg-[#1a1a1a] overflow-hidden">
                            {dish.imageUrl ? (
                                <img
                                    src={resolveImageUrl(dish.imageUrl)}
                                    alt={dish.name}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    onError={(e) => {
                                        e.currentTarget.src = "/placeholder.jpg";
                                    }}
                                />
                            ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                    <ImageIcon className="w-12 h-12 text-gray-600" />
                                </div>
                            )}
                            {(canEditProduct || canDeleteProduct) && (
                                <div className="absolute top-2 right-2 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                    {canEditProduct && (
                                        <button
                                            onClick={() => openEditModal(dish)}
                                            className="p-2 bg-[#1a1a1a]/90 rounded-lg hover:bg-[#38bdf8] transition-colors"
                                            title={
                                                t(
                                                    "menuManagement.actions.edit"
                                                )
                                            }
                                        >
                                            <Edit className="w-4 h-4 text-white" />
                                        </button>
                                    )}

                                    {canDeleteProduct && (
                                        <button
                                            onClick={() => setConfirmDelete({ open: true, dish })}
                                            className="p-2 bg-[#1a1a1a]/90 rounded-lg hover:bg-red-500 transition-colors"
                                            title={
                                                t(
                                                    "menuManagement.actions.delete"
                                                )
                                            }
                                        >
                                            <Trash2 className="w-4 h-4 text-white" />
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Información */}
                        <div className="p-4">
                            <div className="flex items-center justify-between mb-2">
                                <h3 className="text-lg font-semibold text-white">{dish.name}</h3>
                                <span className="px-2 py-1 bg-[#38bdf8]/20 text-[#38bdf8] text-xs rounded-full border border-[#38bdf8]/40">
                                     {getDishCategoryLabel(dish)}
                                </span>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2 text-gray-400 text-sm">
                                    {dish.sellMode === "weight" ? (
                                        <>
                                            <Scale className="w-4 h-4" />
                                            <span>{currency(dish.pricePerLb || dish.price)} / {dish.weightUnit}</span>
                                        </>
                                    ) : (
                                        <>
                                            <DollarSign className="w-4 h-4" />
                                            <span>{currency(dish.price)}</span>
                                        </>
                                    )}
                                </div>

                                {dish?.customization?.enabled === true && (
                                    <span className="rounded-full border border-blue-500/30 bg-blue-500/10 px-2 py-1 text-[10px] font-semibold text-blue-300">
                                       {t(
                                           "menuManagement.customizable"
                                       )}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            {filteredDishes.length === 0 && (
                <div className="text-center py-12 text-gray-400">
                    <Package className="w-16 h-16 mx-auto mb-4 opacity-50" />
                    <p>
                        {t(
                            "menuManagement.empty"
                        )}
                    </p>
                </div>
            )}

            {/* Modal de crear/editar plato */}
            {showDishModal && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm px-3 sm:px-4 pt-6 pb-[calc(env(safe-area-inset-bottom)+5.5rem)]"                    onClick={closeModal}
                >
                    <div
                        className="w-full sm:max-w-2xl bg-gradient-to-br from-[#101010] to-[#0a0a0a] border border-gray-800/50 rounded-2xl shadow-2xl overflow-hidden max-h-[calc(100dvh-7.5rem)] sm:max-h-[90vh] flex flex-col"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="p-4 sm:p-6 border-b border-gray-800/50 shrink-0">
                            <div className="flex items-center justify-between">
                                <h3 className="text-xl font-bold text-white">
                                    {editingDish
                                        ? t(
                                            "menuManagement.modal.editTitle"
                                        )
                                        : t(
                                            "menuManagement.modal.addTitle"
                                        )
                                    }
                                </h3>
                                <button
                                    onClick={closeModal}
                                    className="p-2 hover:bg-[#1a1a1a] rounded-lg transition-colors"
                                    type="button"
                                    aria-label={t("common.close")}
                                >
                                    <X className="w-5 h-5 text-gray-400" />
                                </button>
                            </div>
                        </div>

                        <form
                            onSubmit={handleSubmit}
                            className="flex-1 modern-scroll overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
                        >
                            {/* Nombre */}
                            <div>
                                <label className="text-sm text-gray-400 mb-1 block">{t(
                                    "menuManagement.fields.dishName"
                                )} *</label>
                                <input
                                    type="text"
                                    value={dishForm.name}
                                    onChange={(e) => setDishForm((f) => ({ ...f, name: e.target.value }))}
                                    className="w-full p-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50"
                                    required
                                />
                            </div>

                            {/* Comercio: no hay cocina ni bar; todo sale en un solo ticket de pedido. */}
                            {!isRetail && (
                            <div>
                                <label className="text-sm text-gray-400 mb-1 block">{t(
                                    "menuManagement.fields.productionArea"
                                )} *</label>
                                <select
                                    value={dishForm.productionArea}
                                    onChange={(e) => setDishForm((f) => ({ ...f, productionArea: e.target.value }))}
                                    className="w-full p-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50"
                                >
                                    <option value="kitchen">
                                        {t(
                                            "menuManagement.productionAreas.kitchen"
                                        )}
                                    </option>

                                    <option value="bar">
                                        {t(
                                            "menuManagement.productionAreas.bar"
                                        )}
                                    </option>

                                    <option value="other">
                                        {t(
                                            "menuManagement.productionAreas.other"
                                        )}
                                    </option>
                                </select>
                                <p className="text-xs text-gray-500 mt-2">
                                    {t(
                                        "menuManagement.productionAreaHelp"
                                    )}
                                </p>
                            </div>
                            )}
                            {/* Categoría */}
                            <div className="rounded-2xl border border-gray-800/60 bg-[#111111] p-4">
                                <div className="flex items-start justify-between gap-3 mb-3">
                                    <div>
                                        <label className="text-sm font-semibold text-white flex items-center gap-2">
                                            <Tag className="w-4 h-4 text-[#38bdf8]" />
                                            {t(
                                                "menuManagement.category.title"
                                            )} *
                                        </label>
                                        <p className="text-xs text-gray-500 mt-1">
                                            {t(
                                                "menuManagement.category.description"
                                            )}
                                        </p>
                                    </div>

                                    {dishForm.category && (
                                        <span className="px-2.5 py-1 rounded-full text-xs border border-[#38bdf8]/30 bg-[#38bdf8]/10 text-[#38bdf8]">
                {dishForm.category}
            </span>
                                    )}
                                </div>

                                <div className="flex flex-col sm:flex-row gap-2">
                                    <select
                                        value={dishForm.inventoryCategoryId || ""}
                                        onChange={(e) => {
                                            const selectedId = e.target.value;

                                            if (!selectedId) {
                                                setDishForm((f) => ({
                                                    ...f,
                                                    inventoryCategoryId: "",
                                                    category: "",
                                                }));
                                                return;
                                            }

                                            const selectedCategory = invCats.find(
                                                (cat) => String(cat._id) === String(selectedId)
                                            );

                                            setDishForm((f) => ({
                                                ...f,
                                                inventoryCategoryId: selectedId,
                                                category: String(selectedCategory?.name || "").trim(),
                                            }));
                                        }}
                                        className="flex-1 p-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50"
                                        required
                                    >
                                        <option value="">
                                            {t(
                                                "menuManagement.category.select"
                                            )}
                                        </option>

                                        {invCats.map((cat) => (
                                            <option key={cat._id} value={cat._id}>
                                                {cat.name}
                                            </option>
                                        ))}
                                    </select>

                                    <button
                                        type="button"
                                        onClick={() => setShowInvCatModal(true)}
                                        className="px-4 py-2.5 bg-[#38bdf8] text-black rounded-lg font-semibold hover:bg-[#7dd3fc] transition-all whitespace-nowrap"
                                    >
                                        {t(
                                            "menuManagement.actions.create"
                                        )}
                                    </button>
                                </div>

                                <p className="text-xs text-gray-500 mt-2">
                                    {t(
                                        "menuManagement.category.help"
                                    )}                                </p>
                            </div>

                            {/* Tipo de producto */}
                            <div className="rounded-2xl border border-gray-800/60 bg-[#111111] p-4">
                                <div className="flex items-start justify-between gap-3 mb-4">
                                    <div>
                                        <label className="text-sm font-semibold text-white flex items-center gap-2">
                                            <Package className="w-4 h-4 text-[#38bdf8]" />
                                            {t(
                                                "menuManagement.productType.title"
                                            )}
                                        </label>
                                        <p className="text-xs text-gray-500 mt-1">
                                            {t(
                                                "menuManagement.productType.description"
                                            )}
                                        </p>
                                    </div>

                                    <span className="px-2.5 py-1 rounded-full text-xs border border-[#38bdf8]/30 bg-[#38bdf8]/10 text-[#38bdf8]">
           {t(
               MENU_PRODUCT_TYPES.find(
                   (type) =>
                       type.value ===
                       dishForm.inventoryType
               )?.titleKey ||
               "menuManagement.productTypes.none.title"
           )}
        </span>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                    {MENU_PRODUCT_TYPES.map((type) => {
                                        const active = dishForm.inventoryType === type.value;

                                        return (
                                            <button
                                                key={type.value}
                                                type="button"
                                                onClick={() => {
                                                    setDishForm((f) => ({
                                                        ...f,
                                                        inventoryType: type.value,
                                                        allowNegativeStock: type.value === "direct",
                                                        isInventoryItem: false,
                                                        avgCost: type.value === "direct" ? f.avgCost : "",
                                                        lastCost: type.value === "direct" ? f.lastCost : "",
                                                    }));
                                                }}
                                                className={`text-left rounded-2xl border p-4 transition-all ${
                                                    active
                                                        ? "border-[#38bdf8]/60 bg-[#38bdf8]/10 text-white"
                                                        : "border-white/10 bg-black/20 text-gray-300 hover:border-white/20"
                                                }`}
                                            ><div className="text-sm font-bold">
                                                {t(
                                                    type.titleKey
                                                )}
                                            </div>

                                                <div className="text-xs text-gray-400 mt-1 leading-relaxed">
                                                    {t(
                                                        type.descKey
                                                    )}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>

                                {dishForm.inventoryType === "direct" && (
                                    <div className="mt-4 rounded-2xl border border-[#38bdf8]/20 bg-[#38bdf8]/5 p-4">
                                        <div className="text-sm font-semibold text-[#38bdf8]">
                                            {t(
                                                "menuManagement.directStock.title"
                                            )}
                                        </div>

                                        <p className="text-xs text-gray-300 mt-1 leading-relaxed">
                                            {t(
                                                "menuManagement.directStock.descriptionPrefix"
                                            )}{" "}

                                            <span className="text-white font-semibold">
                                                {dishForm.category ||
                                                    t(
                                                        "menuManagement.fallbacks.uncategorized"
                                                    )
                                                }
                                            </span>

                                            {t(
                                                "menuManagement.directStock.descriptionSuffix"
                                            )}
                                        </p>
                                    </div>
                                )}

                                {dishForm.inventoryType === "recipe" && (
                                    <div className="mt-4 rounded-2xl border border-blue-500/20 bg-blue-500/10 p-4">
                                        <div className="text-sm font-semibold text-blue-200">
                                            {t(
                                                "menuManagement.recipe.title"
                                            )}
                                        </div>

                                        <p className="text-xs text-gray-300 mt-1 leading-relaxed">
                                            {t(
                                                "menuManagement.recipe.description"
                                            )}
                                        </p>
                                    </div>
                                )}
                            </div>
                            {/* Precio Manual (estilo UberEats / botones tipo método de pago) */}
                            {!dishForm.isInventoryItem && (
                                <div>
                                    <label className="text-sm text-gray-400 mb-1 block">{t(
                                        "menuManagement.pricing.type"
                                    )}</label>

                                    <div className="flex items-center justify-between gap-3">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setDishForm((f) => ({
                                                    ...f,
                                                    allowCustomPrice: false,
                                                }));
                                            }}
                                            className={`px-4 py-3 w-full rounded-lg font-semibold ${
                                                !dishForm.allowCustomPrice
                                                    ? "bg-[#2b2b2b] text-white"
                                                    : "bg-[#1f1f1f] text-[#ababab]"
                                            }`}
                                        >
                                            {t(
                                                "menuManagement.pricing.fixed"
                                            )}
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => {
                                                setDishForm((f) => ({
                                                    ...f,
                                                    allowCustomPrice: true,

                                                    // fuerza modo unit y limpia precios fijos
                                                    sellMode: "unit",
                                                    price: "",
                                                    pricePerLb: "",
                                                    weightUnit:
                                                    defaultWeightUnit,
                                                }));
                                            }}
                                            className={`px-4 py-3 w-full rounded-lg font-semibold ${
                                                dishForm.allowCustomPrice
                                                    ? "bg-[#2b2b2b] text-white"
                                                    : "bg-[#1f1f1f] text-[#ababab]"
                                            }`}
                                        >
                                            {t(
                                                "menuManagement.pricing.manual"
                                            )}
                                        </button>
                                    </div>

                                    {dishForm.allowCustomPrice && (
                                        <p className="text-xs text-gray-500 mt-2">
                                            {t(
                                                "menuManagement.pricing.manualHelp"
                                            )}
                                        </p>
                                    )}
                                </div>
                            )}

                            {/* Modo de venta */}
                            {!dishForm.allowCustomPrice && (
                                <div>
                                    <label className="text-sm text-gray-400 mb-1 block">{t(
                                        "menuManagement.sellMode.title"
                                    )} *</label>
                                    <select
                                        value={dishForm.sellMode}
                                        onChange={(e) => setDishForm((f) => ({ ...f, sellMode: e.target.value }))}
                                        className="w-full p-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50"
                                    >
                                        <option value="unit">
                                            {t(
                                                "menuManagement.sellMode.unit"
                                            )}
                                        </option>

                                        <option value="weight">
                                            {t(
                                                "menuManagement.sellMode.weight"
                                            )}
                                        </option>
                                    </select>
                                </div>
                            )}
                            {taxConfig?.enabled === true && (
                                <div className="rounded-xl border border-[#38bdf8]/20 bg-[#38bdf8]/5 p-4 space-y-4">

                                    <div>
                                        <h4 className="text-sm font-semibold text-white">
                                            {t(
                                                "menuManagement.tax.title"
                                            )}
                                        </h4>

                                        <p className="text-xs text-gray-400 mt-1">
                                            {t(
                                                "menuManagement.tax.description"
                                            )}
                                        </p>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                                        {/* IMPUESTO */}
                                        <label>
                                            <div className="text-xs text-gray-400 mb-1">
                                                {t(
                                                    "menuManagement.tax.taxLabel"
                                                )}
                                            </div>

                                            <select
                                                value={
                                                    dishForm.taxId ||
                                                    ""
                                                }
                                                onChange={(e) =>
                                                    setDishForm(
                                                        (current) => ({
                                                            ...current,

                                                            taxId:
                                                            e.target
                                                                .value,
                                                        })
                                                    )
                                                }
                                                className="w-full p-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50"
                                            >
                                                <option value="">
                                                    {t(
                                                        "menuManagement.tax.businessDefault"
                                                    )}
                                                </option>

                                                {activeTaxes.map(
                                                    (tax) => (
                                                        <option
                                                            key={
                                                                tax.id
                                                            }
                                                            value={
                                                                tax.id
                                                            }
                                                        >
                                                            {tax.name} -{" "}
                                                            {Number(
                                                                tax.ratePercent ||
                                                                0
                                                            )}
                                                            %
                                                        </option>
                                                    )
                                                )}
                                            </select>
                                        </label>

                                        {/* INCLUIDO / NO INCLUIDO */}
                                        <label>
                                            <div className="text-xs text-gray-400 mb-1">
                                                {t(
                                                    "menuManagement.tax.priceTaxLabel"
                                                )}
                                            </div>

                                            <select
                                                value={
                                                    dishForm
                                                        .taxIncludedOverride ||
                                                    "inherit"
                                                }
                                                onChange={(e) =>
                                                    setDishForm(
                                                        (current) => ({
                                                            ...current,

                                                            taxIncludedOverride:
                                                            e.target
                                                                .value,
                                                        })
                                                    )
                                                }
                                                className="w-full p-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50"
                                            >
                                                <option value="inherit">
                                                    {t(
                                                        "menuManagement.tax.useTaxSetting"
                                                    )}
                                                </option>

                                                <option value="included">
                                                    {t(
                                                        "menuManagement.tax.included"
                                                    )}
                                                </option>

                                                <option value="excluded">
                                                    {t(
                                                        "menuManagement.tax.excluded"
                                                    )}
                                                </option>
                                            </select>
                                        </label>

                                    </div>

                                    {(() => {
                                        const resolvedTaxId =
                                            dishForm.taxId ||
                                            taxConfig
                                                ?.defaultTaxId ||
                                            "";

                                        const selectedTax =
                                            activeTaxes.find(
                                                (tax) =>
                                                    String(
                                                        tax.id
                                                    ) ===
                                                    String(
                                                        resolvedTaxId
                                                    )
                                            );

                                        if (!selectedTax) {
                                            return null;
                                        }

                                        const override =
                                            dishForm
                                                .taxIncludedOverride;

                                        const included =
                                            override ===
                                            "included"
                                                ? true
                                                : override ===
                                                "excluded"
                                                    ? false
                                                    : selectedTax
                                                        .includedInPrice ===
                                                    true;

                                        return (
                                            <div className="rounded-lg border border-gray-800/50 bg-[#111] p-3">
                                                <div className="flex flex-wrap items-center gap-2 text-xs">

                        <span className="font-semibold text-[#38bdf8]">
                            {
                                selectedTax.name
                            }
                        </span>

                                                    <span className="text-gray-300">
                            {Number(
                                selectedTax
                                    .ratePercent ||
                                0
                            )}
                                                        %
                        </span>

                                                    <span
                                                        className={
                                                            included
                                                                ? "text-green-300"
                                                                : "text-blue-300"
                                                        }
                                                    >
                            {included
                                ? t(
                                    "menuManagement.tax.includedBadge"
                                )
                                : t(
                                    "menuManagement.tax.excludedBadge"
                                )
                            }
                        </span>
                                                </div>

                                                <p className="text-[11px] text-gray-500 mt-2">
                                                    {included
                                                        ? t(
                                                            "menuManagement.tax.includedHelp",
                                                            {
                                                                taxName:
                                                                selectedTax.name,
                                                            }
                                                        )
                                                        : t(
                                                            "menuManagement.tax.excludedHelp",
                                                            {
                                                                taxName:
                                                                selectedTax.name,
                                                            }
                                                        )
                                                    }
                                                </p>
                                            </div>
                                        );
                                    })()}
                                </div>
                            )}
                            {serviceChargeConfig.enabled && serviceChargeConfig.charges.length > 0 && !dishForm.isInventoryItem && (
                                <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 space-y-3">
                                    <div>
                                        <h4 className="text-sm font-semibold text-white">
                                            {t("menuManagement.serviceCharges.title")}
                                        </h4>
                                        <p className="text-xs text-gray-400 mt-1">
                                            {t("menuManagement.serviceCharges.description")}
                                        </p>
                                    </div>

                                    <div className="flex flex-wrap gap-2">
                                        {["ALL", "CUSTOM"].map((mode) => (
                                            <button
                                                key={mode}
                                                type="button"
                                                onClick={() => setDishForm((prev) => ({
                                                    ...prev,
                                                    serviceChargeMode: mode,
                                                    serviceChargeIds: mode === "CUSTOM" && !(prev.serviceChargeIds || []).length
                                                        ? serviceChargeConfig.charges.map((c) => String(c.id))
                                                        : prev.serviceChargeIds,
                                                }))}
                                                className={`px-3 py-2 rounded-lg text-xs font-semibold border ${
                                                    (dishForm.serviceChargeMode || "ALL") === mode
                                                        ? "bg-amber-400/20 border-amber-400/50 text-amber-200"
                                                        : "bg-[#111] border-gray-800 text-gray-400"
                                                }`}
                                            >
                                                {mode === "ALL"
                                                    ? t("menuManagement.serviceCharges.modeAll")
                                                    : t("menuManagement.serviceCharges.modeCustom")}
                                            </button>
                                        ))}
                                    </div>

                                    {dishForm.serviceChargeMode === "CUSTOM" && (
                                        <div className="space-y-2">
                                            {serviceChargeConfig.charges.map((charge) => {
                                                const checked = (dishForm.serviceChargeIds || []).map(String).includes(String(charge.id));
                                                return (
                                                    <label key={charge.id} className="flex items-center justify-between gap-3 rounded-lg border border-gray-800/60 bg-[#111] px-3 py-2 cursor-pointer">
                                                        <span className="flex items-center gap-2 text-sm text-white">
                                                            <input
                                                                type="checkbox"
                                                                className="accent-amber-400"
                                                                checked={checked}
                                                                onChange={() => toggleDishServiceCharge(charge.id)}
                                                            />
                                                            {charge.name}
                                                        </span>
                                                        <span className="text-xs text-gray-400">{Number(charge.ratePercent || 0)}%</span>
                                                    </label>
                                                );
                                            })}
                                            {!(dishForm.serviceChargeIds || []).length && (
                                                <p className="text-[11px] text-amber-300/80">
                                                    {t("menuManagement.serviceCharges.noneSelected")}
                                                </p>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                            {/* Precio según modo */}
                            {!dishForm.allowCustomPrice && (
                                dishForm.sellMode === "weight" ? (
                                    <>
                                        <div>
                                            <label className="text-sm text-gray-400 mb-1 block">{t(
                                                "menuManagement.fields.weightUnit"
                                            )} *</label>
                                            <select
                                                value={dishForm.weightUnit}
                                                onChange={(e) => setDishForm((f) => ({ ...f, weightUnit: e.target.value }))}
                                                className="w-full p-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50"
                                            >
                                                <option value="lb">
                                                    {t(
                                                        "menuManagement.weightUnits.lb"
                                                    )}
                                                </option>

                                                <option value="kg">
                                                    {t(
                                                        "menuManagement.weightUnits.kg"
                                                    )}
                                                </option>
                                            </select>
                                        </div>

                                        <div>
                                            <label className="text-sm text-gray-400 mb-1 block">
                                                {t(
                                                    "menuManagement.pricing.pricePerUnit",
                                                    {
                                                        unit:
                                                        dishForm.weightUnit,
                                                    }
                                                )} *
                                            </label>
                                            <input
                                                type="number"
                                                step="0.01"
                                                min="0"
                                                value={dishForm.pricePerLb}
                                                onWheel={(e) => e.currentTarget.blur()}
                                                onChange={(e) => setDishForm((f) => ({ ...f, pricePerLb: e.target.value }))}
                                                className="w-full p-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50"
                                                required
                                            />
                                        </div>
                                    </>
                                ) : (
                                    <div>
                                        <label className="text-sm text-gray-400 mb-1 block flex items-center gap-2">
                                            <DollarSign className="w-4 h-4" />
                                            {t(
                                                "menuManagement.pricing.unitPrice"
                                            )} *
                                        </label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            value={dishForm.price}
                                            onWheel={(e) => e.currentTarget.blur()}
                                            onChange={(e) => setDishForm((f) => ({ ...f, price: e.target.value }))}
                                            className="w-full p-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50"
                                            required
                                        />
                                    </div>
                                )
                            )}

                            {/* Costos (opcionales) */}
                            {!dishForm.allowCustomPrice && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <label className="text-sm text-gray-400 mb-1 block">{t(
                                            "menuManagement.costs.average"
                                        )}</label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            value={dishForm.avgCost}
                                            onChange={(e) => setDishForm((f) => ({ ...f, avgCost: e.target.value }))}
                                            className="w-full p-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50"
                                            placeholder={
                                                t(
                                                    "menuManagement.placeholders.averageCost"
                                                )
                                            }
                                        />
                                    </div>

                                    <div>
                                        <label className="text-sm text-gray-400 mb-1 block">{t(
                                            "menuManagement.costs.last"
                                        )}</label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            value={dishForm.lastCost}
                                            onChange={(e) => setDishForm((f) => ({ ...f, lastCost: e.target.value }))}
                                            className="w-full p-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50"
                                            placeholder={
                                                t(
                                                    "menuManagement.placeholders.lastCost"
                                                )
                                            }
                                        />
                                    </div>
                                </div>
                            )}

                            {productCustomizationEnabled && !dishForm.isInventoryItem && (
                                <div className="rounded-2xl border border-[#38bdf8]/20 bg-[#111111] p-4">
                                    <div className="flex items-start justify-between gap-4">
                                        <div>
                                            <h4 className="text-sm font-semibold text-white">
                                                {t(
                                                    "menuManagement.customization.title"
                                                )}
                                            </h4>
                                            <p className="mt-1 text-xs leading-relaxed text-gray-500">
                                                {t(
                                                    "menuManagement.customization.description"
                                                )}
                                            </p>
                                        </div>

                                        <button
                                            type="button"
                                            role="switch"
                                            aria-checked={dishForm.customizationEnabled}
                                            disabled={dishForm.sellMode === "weight"}
                                            onClick={() =>
                                                setDishForm((current) => ({
                                                    ...current,
                                                    customizationEnabled:
                                                        current.sellMode === "weight"
                                                            ? false
                                                            : !current.customizationEnabled,
                                                }))
                                            }
                                            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${
                                                dishForm.customizationEnabled
                                                    ? "bg-[#38bdf8]"
                                                    : "bg-[#333333]"
                                            } ${
                                                dishForm.sellMode === "weight"
                                                    ? "cursor-not-allowed opacity-50"
                                                    : ""
                                            }`}
                                        >
                                            <span
                                                className={`inline-block h-5 w-5 rounded-full bg-white transition-transform ${
                                                    dishForm.customizationEnabled
                                                        ? "translate-x-6"
                                                        : "translate-x-1"
                                                }`}
                                            />
                                        </button>
                                    </div>

                                    {dishForm.sellMode === "weight" && (
                                        <p className="mt-3 rounded-lg border border-sky-500/20 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
                                            {t(
                                                "menuManagement.customization.unitOnly"
                                            )}                                        </p>
                                    )}

                                    {dishForm.customizationEnabled && dishForm.sellMode !== "weight" && (
                                        <div className="mt-5 space-y-6">
                                            <div>
                                                <div className="flex items-center justify-between gap-3">
                                                    <div>
                                                        <h5 className="text-sm font-semibold text-white">
                                                            {t(
                                                                "menuManagement.customization.removableIngredients.title"
                                                            )}
                                                        </h5>

                                                        <p className="mt-1 text-xs text-gray-500">
                                                            {t(
                                                                "menuManagement.customization.removableIngredients.description"
                                                            )}
                                                        </p>
                                                    </div>

                                                    <button
                                                        type="button"
                                                        onClick={addRemovableIngredient}
                                                        className="inline-flex items-center gap-2 rounded-lg border border-[#38bdf8]/30 bg-[#38bdf8]/10 px-3 py-2 text-xs font-semibold text-[#38bdf8] hover:bg-[#38bdf8]/20"
                                                    >
                                                        <Plus className="h-4 w-4" />
                                                        {t(
                                                            "menuManagement.actions.add"
                                                        )}
                                                    </button>
                                                </div>

                                                <div className="mt-3 space-y-2">
                                                    <button type="button" onClick={() => refreshCustomization()} disabled={customizationLoading}>Actualizar ingredientes y extras</button>
                                                    {customizationError && <p role="alert">No se pudo cargar el inventario de esta sucursal. Reintenta la consulta.</p>}
                                                    {(dishForm.removableIngredients || []).length === 0 ? (
                                                        <div className="rounded-lg border border-dashed border-white/10 px-3 py-4 text-center text-xs text-gray-500">
                                                            {t(
                                                                "menuManagement.customization.removableIngredients.empty"
                                                            )}
                                                        </div>
                                                    ) : (
                                                        dishForm.removableIngredients.map((ingredient) => (
                                                            <div
                                                                key={ingredient.localId}
                                                                className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 p-2"
                                                            >
                                                                <select aria-label="Ingrediente de inventario" value={ingredient.ingredientDishId || ""} onChange={event => {
                                                                    const selected = customizationOptions.find(d => String(d._id) === event.target.value);
                                                                    updateRemovableIngredient(ingredient.localId, {ingredientDishId: selected?._id || null, ...(selected ? {name:selected.name} : {})});
                                                                }} className="bg-[#1a1a1a] text-white rounded p-2 max-w-48">
                                                                    <option value="">Solo indicación de cocina</option>
                                                                    {ingredient.ingredientDishId && !customizationOptions.some(d=>String(d._id)===String(ingredient.ingredientDishId)) && <option value={ingredient.ingredientDishId}>Referencia no disponible</option>}
                                                                    {customizationOptions.filter(d=>["direct","ingredient"].includes(d.inventoryType) || d.isInventoryItem).map(d=><option key={d._id} value={d._id}>{d.name}</option>)}
                                                                </select>
                                                                <input
                                                                    type="text"
                                                                    value={ingredient.name}
                                                                    onChange={(event) =>
                                                                        updateRemovableIngredient(
                                                                            ingredient.localId,
                                                                            { name: event.target.value }
                                                                        )
                                                                    }
                                                                    placeholder={
                                                                        t(
                                                                            "menuManagement.placeholders.ingredient"
                                                                        )
                                                                    }
                                                                    className="min-w-0 flex-1 rounded-lg border border-gray-800/50 bg-[#1a1a1a] px-3 py-2 text-sm text-white outline-none focus:border-[#38bdf8]/50"
                                                                />

                                                                <label className="flex items-center gap-2 whitespace-nowrap text-xs text-gray-400">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={ingredient.active !== false}
                                                                        onChange={(event) =>
                                                                            updateRemovableIngredient(
                                                                                ingredient.localId,
                                                                                { active: event.target.checked }
                                                                            )
                                                                        }
                                                                        className="accent-[#38bdf8]"
                                                                    />
                                                                    {t(
                                                                        "menuManagement.status.active"
                                                                    )}
                                                                </label>

                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        removeRemovableIngredient(
                                                                            ingredient.localId
                                                                        )
                                                                    }
                                                                    className="rounded-lg p-2 text-gray-500 hover:bg-red-500/10 hover:text-red-400"
                                                                    title={
                                                                        t(
                                                                            "menuManagement.customization.removableIngredients.deleteTitle"
                                                                        )
                                                                    }
                                                                >
                                                                    <Trash2 className="h-4 w-4" />
                                                                </button>
                                                            </div>
                                                        ))
                                                    )}
                                                </div>
                                            </div>

                                            <div className="border-t border-white/10 pt-5">
                                                <div className="flex items-center justify-between gap-3">
                                                    <div>
                                                        <h5 className="text-sm font-semibold text-white">
                                                            {t(
                                                                "menuManagement.customization.extras.title"
                                                            )}
                                                        </h5>
                                                        <p className="mt-1 text-xs text-gray-500">
                                                            {t(
                                                                "menuManagement.customization.extras.description"
                                                            )}
                                                        </p>
                                                    </div>

                                                    <button
                                                        type="button"
                                                        onClick={addExtra}
                                                        className="inline-flex items-center gap-2 rounded-lg border border-[#38bdf8]/30 bg-[#38bdf8]/10 px-3 py-2 text-xs font-semibold text-[#38bdf8] hover:bg-[#38bdf8]/20"
                                                    >
                                                        <Plus className="h-4 w-4" />

                                                        {t(
                                                            "menuManagement.actions.add"
                                                        )}
                                                    </button>
                                                </div>

                                                <div className="mt-3 space-y-2">
                                                    {(dishForm.extras || []).length === 0 ? (
                                                        <div className="rounded-lg border border-dashed border-white/10 px-3 py-4 text-center text-xs text-gray-500">
                                                            {t(
                                                                "menuManagement.customization.extras.empty"
                                                            )}
                                                        </div>
                                                    ) : (
                                                        dishForm.extras.map((extra) => (
                                                            <div
                                                                key={extra.localId}
                                                                className="rounded-xl border border-white/10 bg-black/20 p-3"
                                                            >
                                                                <div className="mb-3 flex items-center justify-between gap-3">
                                                                    <div>
                                                                        <p className="text-sm font-semibold text-white">
                                                                            {t(
                                                                                "menuManagement.customization.extras.configurationTitle"
                                                                            )}
                                                                        </p>
                                                                        <p className="mt-1 text-xs text-gray-500">
                                                                            {t(
                                                                                "menuManagement.customization.extras.configurationDescription"
                                                                            )}                                                                        </p>
                                                                    </div>

                                                                    <button
                                                                        type="button"
                                                                        onClick={() => removeExtra(extra.localId)}
                                                                        className="rounded-lg p-2 text-gray-500 hover:bg-red-500/10 hover:text-red-400"
                                                                        title={
                                                                            t(
                                                                                "menuManagement.customization.extras.deleteTitle"
                                                                            )
                                                                        }
                                                                    >
                                                                        <Trash2 className="h-4 w-4" />
                                                                    </button>
                                                                </div>

                                                                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                                                    <div className="md:col-span-2">
                                                                        <label className="mb-1 block text-xs font-medium text-gray-400">
                                                                            {t(
                                                                                "menuManagement.customization.extras.linkExisting"
                                                                            )}
                                                                        </label>
                                                                        <select
                                                                            value={extra.extraDishId || ""}
                                                                            onChange={(event) =>
                                                                                selectExistingExtraDish(
                                                                                    extra.localId,
                                                                                    event.target.value
                                                                                )
                                                                            }
                                                                            className="w-full rounded-lg border border-gray-800/50 bg-[#1a1a1a] px-3 py-2 text-sm text-white outline-none focus:border-[#38bdf8]/50"
                                                                        >
                                                                            <option value="">
                                                                                {t(
                                                                                    "menuManagement.customization.extras.manualExtra"
                                                                                )}
                                                                            </option>
                                                                            {customizationOptions
                                                                                .filter(
                                                                                    (dish) =>
                                                                                        String(dish?._id) !==
                                                                                        String(editingDish?._id || "")
                                                                                )
                                                                                .map((dish) => (
                                                                                    <option key={dish._id} value={dish._id}>
                                                                                        {dish.name} · {currency(
                                                                                        dish.price || 0
                                                                                    )}
                                                                                    </option>
                                                                                ))}
                                                                        </select>
                                                                    </div>

                                                                    <div>
                                                                        <label className="mb-1 block text-xs font-medium text-gray-400">
                                                                            {t(
                                                                                "menuManagement.customization.extras.name"
                                                                            )}
                                                                        </label>
                                                                        <input
                                                                            type="text"
                                                                            value={extra.name}
                                                                            onChange={(event) =>
                                                                                updateExtra(extra.localId, {
                                                                                    name: event.target.value,
                                                                                    extraDishId: null,
                                                                                })
                                                                            }
                                                                            placeholder={
                                                                                t(
                                                                                    "menuManagement.placeholders.extraName"
                                                                                )
                                                                            }
                                                                            className="w-full rounded-lg border border-gray-800/50 bg-[#1a1a1a] px-3 py-2 text-sm text-white outline-none focus:border-[#38bdf8]/50"
                                                                        />
                                                                    </div>

                                                                    <div>
                                                                        <label className="mb-1 block text-xs font-medium text-gray-400">
                                                                            {t(
                                                                                "menuManagement.customization.extras.additionalPrice",
                                                                                {
                                                                                    currency:
                                                                                    localization.currency,
                                                                                }
                                                                            )}
                                                                        </label>
                                                                        <input
                                                                            type="number"
                                                                            min="0"
                                                                            step="0.01"
                                                                            value={extra.price}
                                                                            onWheel={(event) => event.currentTarget.blur()}
                                                                            onChange={(event) =>
                                                                                updateExtra(extra.localId, {
                                                                                    price: event.target.value,
                                                                                })
                                                                            }
                                                                            placeholder={
                                                                                t(
                                                                                    "menuManagement.placeholders.extraPrice"
                                                                                )
                                                                            }
                                                                            className="w-full rounded-lg border border-gray-800/50 bg-[#1a1a1a] px-3 py-2 text-sm text-white outline-none focus:border-[#38bdf8]/50"
                                                                        />
                                                                    </div>

                                                                    <div>
                                                                        <label className="mb-1 block text-xs font-medium text-gray-400">
                                                                            {t(
                                                                                "menuManagement.customization.extras.maxQuantity"
                                                                            )}                                                                        </label>
                                                                        <input
                                                                            type="number"
                                                                            min="1"
                                                                            step="1"
                                                                            value={extra.maxQuantity}
                                                                            onWheel={(event) => event.currentTarget.blur()}
                                                                            onChange={(event) =>
                                                                                updateExtra(extra.localId, {
                                                                                    maxQuantity: event.target.value,
                                                                                })
                                                                            }
                                                                            className="w-full rounded-lg border border-gray-800/50 bg-[#1a1a1a] px-3 py-2 text-sm text-white outline-none focus:border-[#38bdf8]/50"
                                                                        />
                                                                    </div>

                                                                    <label className="flex items-center gap-2 self-end rounded-lg border border-white/10 px-3 py-2.5 text-xs text-gray-400">
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={extra.active !== false}
                                                                            onChange={(event) =>
                                                                                updateExtra(extra.localId, {
                                                                                    active: event.target.checked,
                                                                                })
                                                                            }
                                                                            className="accent-[#38bdf8]"
                                                                        />
                                                                        {t(
                                                                            "menuManagement.customization.extras.active"
                                                                        )}
                                                                    </label>
                                                                </div>
                                                            </div>
                                                        ))
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Imagen */}
                            <div>
                                <label className="text-sm text-gray-400 mb-1 block">{t(
                                    "menuManagement.fields.image"
                                )}</label>
                                <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => setDishForm((f) => ({ ...f, imageFile: e.target.files?.[0] || null }))}
                                    className="w-full p-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50 file:mr-4 file:py-1 file:px-4 file:rounded file:border-0 file:text-sm file:font-semibold file:bg-[#38bdf8] file:text-black hover:file:bg-[#7dd3fc]"
                                />
                                {editingDish?.imageUrl && !dishForm.imageFile && (
                                    <p className="text-xs text-gray-500 mt-1">{t(
                                        "menuManagement.image.currentKept"
                                    )}</p>
                                )}
                            </div>

                            {/* Botones */}
                            <div className="flex gap-3 pt-4">
                                <button
                                    type="button"
                                    onClick={closeModal}
                                    className="flex-1 px-4 py-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white hover:bg-[#262626] transition-all"
                                >
                                    {t(
                                        "common.cancel"
                                    )}
                                </button>
                                <button
                                    type="submit"
                                    disabled={createMutation.isPending || updateMutation.isPending}
                                    className="flex-1 px-4 py-2.5 bg-[#38bdf8] text-black rounded-lg font-semibold hover:bg-[#7dd3fc] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                                >
                                    <Save className="w-4 h-4" />
                                    {createMutation.isPending ||
                                    updateMutation.isPending
                                        ? t(
                                            "menuManagement.actions.saving"
                                        )
                                        : editingDish
                                            ? t(
                                                "menuManagement.actions.update"
                                            )
                                            : t(
                                                "menuManagement.actions.add"
                                            )
                                    }
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            {confirmDelete.open && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
                    onClick={() => setConfirmDelete({ open: false, dish: null })}
                >
                    <div
                        className="w-full max-w-md bg-gradient-to-br from-[#101010] to-[#0a0a0a] border border-gray-800/50 rounded-2xl shadow-2xl overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="p-6 border-b border-gray-800/50">
                            <div className="flex items-center justify-between">
                                <h3 className="text-lg font-bold text-white">{t(
                                    "menuManagement.deleteConfirm.title"
                                )}</h3>
                                <button
                                    onClick={() => setConfirmDelete({ open: false, dish: null })}
                                    className="p-2 hover:bg-[#1a1a1a] rounded-lg transition-colors"
                                    aria-label={
                                        t(
                                            "common.close"
                                        )
                                    }
                                >
                                    <X className="w-5 h-5 text-gray-400" />
                                </button>
                            </div>
                        </div>

                        <div className="p-6">
                            <p className="text-sm text-gray-300">
                                {t(
                                    "menuManagement.deleteConfirm.descriptionPrefix"
                                )}{" "}

                                <span className="font-semibold text-white">
                                    {confirmDelete.dish?.name ||
                                        "—"
                                    }
                                </span>

                                {t(
                                    "menuManagement.deleteConfirm.descriptionSuffix"
                                )}
                            </p>

                            <div className="mt-6 flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setConfirmDelete({ open: false, dish: null })}
                                    className="flex-1 px-4 py-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white hover:bg-[#262626] transition-all"
                                >
                                    {t(
                                        "common.cancel"
                                    )}
                                </button>

                                <button
                                    type="button"
                                    onClick={() => {
                                        const id = confirmDelete.dish?._id;
                                        if (
                                            !canDeleteProduct
                                        ) {
                                            enqueueSnackbar(
                                                t(
                                                    "menuManagement.messages.noDeletePermission"
                                                ),
                                                {
                                                    variant:
                                                        "warning",
                                                }
                                            );

                                            return;
                                        }

                                        if (id) deleteMutation.mutate(id);
                                        setConfirmDelete({ open: false, dish: null });
                                    }}
                                    className="flex-1 px-4 py-2.5 bg-red-500 text-white rounded-lg font-semibold hover:bg-red-600 transition-all"
                                >
                                    {t(
                                        "menuManagement.actions.delete"
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {showInvCatModal && (
                <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-sm px-4">
                    <div className="w-full max-w-md rounded-2xl bg-[#0b0b0c] border border-white/10 shadow-2xl p-6">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-semibold text-white">{t(
                                "menuManagement.inventoryCategoryModal.title"
                            )}</h3>
                            <button
                                type="button"
                                onClick={() =>
                                    setShowInvCatModal(false)
                                }
                                className="p-2 rounded-lg hover:bg-white/5 text-white/70"
                                aria-label={
                                    t(
                                        "common.close"
                                    )
                                }
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                if (
                                    !invCatForm.name.trim()
                                ) {
                                    enqueueSnackbar(
                                        t(
                                            "menuManagement.messages.categoryNameRequired"
                                        ),
                                        {
                                            variant:
                                                "warning",
                                        }
                                    );

                                    return;
                                }

                                createInvCatMutation.mutate({
                                    name: invCatForm.name.trim(),
                                    description: invCatForm.description.trim(),
                                    color: invCatForm.color,
                                    icon: invCatForm.icon,
                                });
                            }}
                            className="space-y-3"
                        >
                            <div>
                                <label className="text-sm text-gray-400 mb-1 block">{t(
                                    "menuManagement.inventoryCategoryModal.name"
                                )}</label>
                                <input
                                    value={invCatForm.name}
                                    onChange={(e) => setInvCatForm((f) => ({ ...f, name: e.target.value }))}
                                    className="w-full p-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50"
                                />
                            </div>

                            <div>
                                <label className="text-sm text-gray-400 mb-1 block">{t(
                                    "menuManagement.inventoryCategoryModal.description"
                                )}</label>
                                <input
                                    value={invCatForm.description}
                                    onChange={(e) => setInvCatForm((f) => ({ ...f, description: e.target.value }))}
                                    className="w-full p-2.5 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white text-sm focus:outline-none focus:border-[#38bdf8]/50"
                                />
                            </div>

                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowInvCatModal(false)}
                                    className="flex-1 px-4 py-2 bg-white/5 text-white rounded-lg hover:bg-white/10"
                                >
                                    {t(
                                        "common.cancel"
                                    )}
                                </button>
                                <button
                                    type="submit"
                                    disabled={createInvCatMutation.isPending}
                                    className="flex-1 px-4 py-2 bg-[#38bdf8] text-black rounded-lg font-semibold hover:bg-[#7dd3fc] disabled:opacity-60"
                                >
                                    {createInvCatMutation.isPending
                                        ? t(
                                            "menuManagement.actions.creating"
                                        )
                                        : t(
                                            "menuManagement.actions.create"
                                        )
                                    }
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
            <div className="flex items-center justify-between mt-6">
                <p className="text-sm text-gray-400">
                    {t(
                        "menuManagement.pagination.summary",
                        {
                            page,
                            totalPages,
                            count:
                            total,
                        }
                    )}
                </p>

                <div className="flex gap-2">
                    <button
                        onClick={() => setPage((p) => Math.max(p - 1, 1))}
                        disabled={page === 1}
                        className="px-4 py-2 bg-[#1a1a1a] border border-gray-800/50 rounded-lg text-white disabled:opacity-50"
                    >
                        {t(
                            "menuManagement.pagination.previous"
                        )}
                    </button>

                    <button
                        onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
                        disabled={page >= totalPages}
                        className="px-4 py-2 bg-[#38bdf8] text-black rounded-lg font-semibold disabled:opacity-50"
                    >
                        {t(
                            "menuManagement.pagination.next"
                        )}
                    </button>
                </div>
            </div>

        </div>
    );
};

export default MenuManagement;