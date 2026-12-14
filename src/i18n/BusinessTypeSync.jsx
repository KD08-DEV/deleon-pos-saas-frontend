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

function bundleFor(lng, type) {
    if (type !== BUSINESS_TYPES.RETAIL) return ORIGINAL[lng];
    retailCache[lng] ||= retailizeResources(ORIGINAL[lng], lng, RETAIL_OVERRIDES[lng]);
    return retailCache[lng];
}

export default function BusinessTypeSync() {
    const tenant = useSelector((state) => {
        const s = state?.store || state?.tenant || {};
        return s?.tenant || s?.data || s;
    });
    const type = getBusinessType(tenant);

    useEffect(() => {
        const lang = i18n.resolvedLanguage || i18n.language || "es";
        for (const lng of Object.keys(ORIGINAL)) {
            i18n.addResourceBundle(lng, "translation", bundleFor(lng, type), false, true);
        }
        setBusinessContext(type, lang);
        // Vuelve a dibujar las pantallas con el vocabulario nuevo.
        i18n.changeLanguage(lang);
    }, [type]);

    useEffect(() => {
        const onLanguage = (lng) => setBusinessContext(type, lng);
        i18n.on("languageChanged", onLanguage);
        return () => i18n.off("languageChanged", onLanguage);
    }, [type]);

    return null;
}
