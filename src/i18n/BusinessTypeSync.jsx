import { useEffect } from "react";
import { useSelector } from "react-redux";
import i18n from "./index.js";
import es from "./locales/es.js";
import en from "./locales/en.js";
import { RETAIL_OVERRIDES } from "./retailOverrides.js";
import { BUSINESS_TYPES, getBusinessType, retailizeResources, setBusinessContext } from "../lib/businessTerms.js";

// Cambia el vocabulario de toda la app según el tipo de negocio del tenant
// (Restaurante/Cafetería o Comercio). Los textos originales son los de restaurante.
const ORIGINAL = { es, en };
const retailCache = {};

function baseBundle(lng, type) {
    if (type !== BUSINESS_TYPES.RETAIL) return ORIGINAL[lng];
    retailCache[lng] ||= retailizeResources(ORIGINAL[lng], lng, RETAIL_OVERRIDES[lng]);
    return retailCache[lng];
}

// Fuera de RD no existe "Consumidor Final" (término fiscal de la DGII).
const NON_DO_OVERRIDES = {
    es: { finalConsumer: "Cliente general", finalConsumerInitials: "CG" },
    en: { finalConsumer: "Walk-in customer", finalConsumerInitials: "WC" },
};
const NON_DO_PATHS = ["invoice.finalConsumer", "ticket.finalConsumer", "customerInfo.finalConsumer",
    "customerInfo.finalConsumerInitials", "reportsPage.finalConsumer"];
const countryCache = {};

function bundleFor(lng, type, dominican) {
    const base = baseBundle(lng, type);
    if (dominican) return base;
    const key = `${lng}:${type}`;
    if (!countryCache[key]) {
        const copy = JSON.parse(JSON.stringify(base));
        for (const path of NON_DO_PATHS) {
            const keys = path.split(".");
            const last = keys.pop();
            const target = keys.reduce((node, k) => (node && typeof node === "object" ? node[k] : undefined), copy);
            const value = NON_DO_OVERRIDES[lng]?.[last];
            if (target && typeof target === "object" && value) target[last] = value;
        }
        countryCache[key] = copy;
    }
    return countryCache[key];
}

export default function BusinessTypeSync() {
    const tenant = useSelector((state) => {
        const s = state?.store || state?.tenant || {};
        return s?.tenant || s?.data || s;
    });
    const type = getBusinessType(tenant);
    const dominican = String(tenant?.localization?.countryCode || "DO").toUpperCase() === "DO";

    useEffect(() => {
        const lang = i18n.resolvedLanguage || i18n.language || "es";
        for (const lng of Object.keys(ORIGINAL)) {
            i18n.addResourceBundle(lng, "translation", bundleFor(lng, type, dominican), false, true);
        }
        setBusinessContext(type, lang);
        // Vuelve a dibujar las pantallas con el vocabulario nuevo.
        i18n.changeLanguage(lang);
    }, [type, dominican]);

    useEffect(() => {
        const onLanguage = (lng) => setBusinessContext(type, lng);
        i18n.on("languageChanged", onLanguage);
        return () => i18n.off("languageChanged", onLanguage);
    }, [type]);

    return null;
}
