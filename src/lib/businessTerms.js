// Vocabulario según el tipo de negocio del tenant (lo cambia el SuperAdmin).
//   restaurant: restaurante, cafetería, bar → Mesas, Platos, Mesero, Menú, Cocina
//   retail:     minimarket, tienda, colmado → Mostradores, Productos, Vendedor, Catálogo
// Los textos de restaurante son los originales; en "retail" se adaptan al vuelo.

export const BUSINESS_TYPES = Object.freeze({ RESTAURANT: "restaurant", RETAIL: "retail" });

export function getBusinessType(tenant) {
    return tenant?.businessType === BUSINESS_TYPES.RETAIL ? BUSINESS_TYPES.RETAIL : BUSINESS_TYPES.RESTAURANT;
}

const L = "\\p{L}";
const word = (body) => new RegExp(`(?<![${L}])(${body})(?![${L}])`, "giu");

function matchCase(source, target) {
    if (source === source.toUpperCase() && source !== source.toLowerCase()) return target.toUpperCase();
    if (source[0] === source[0].toUpperCase()) return target[0].toUpperCase() + target.slice(1);
    return target;
}
const swap = (map) => (m) => matchCase(m, map[m.toLowerCase()] ?? m);

// ---- Español: "mesa" (femenino) pasa a "mostrador" (masculino) ----
const ES_DETERMINERS = {
    la: "el", una: "un", esta: "este", esa: "ese", nueva: "nuevo", otra: "otro", cada: "cada",
    toda: "todo", misma: "mismo", primera: "primer", sola: "solo", alguna: "algún", ninguna: "ningún",
    las: "los", unas: "unos", estas: "estos", esas: "esos", nuevas: "nuevos", otras: "otros",
    todas: "todos", mismas: "mismos", algunas: "algunos",
};
// Adjetivos femeninos frecuentes que van justo después de "mesa(s)".
const ES_ADJECTIVES = {
    seleccionada: "seleccionado", seleccionadas: "seleccionados", ocupada: "ocupado", ocupadas: "ocupados",
    liberada: "liberado", liberadas: "liberados", desocupada: "desocupado", desocupadas: "desocupados",
    asignada: "asignado", asignadas: "asignados", cerrada: "cerrado", cerradas: "cerrados",
    abierta: "abierto", abiertas: "abiertos", nueva: "nuevo", nuevas: "nuevos", activa: "activo",
    activas: "activos", reservada: "reservado", reservadas: "reservados", vacía: "vacío", vacías: "vacíos",
    encontrada: "encontrado", actualizada: "actualizado", creada: "creado", eliminada: "eliminado",
    eliminadas: "eliminados", movida: "movido", unida: "unido", dividida: "dividido", bloqueada: "bloqueado",
    agregada: "agregado", agregadas: "agregados", guardada: "guardado", editada: "editado",
    asociada: "asociado", transferida: "transferido", cambiada: "cambiado", vinculada: "vinculado",
    enlazada: "enlazado", habilitada: "habilitado", deshabilitada: "deshabilitado", libre: "libre",
};
const ES_NOUNS = {
    mesa: "mostrador", mesas: "mostradores",
    plato: "producto", platos: "productos",
    mesero: "vendedor", meseros: "vendedores", mesera: "vendedora", meseras: "vendedoras",
    camarero: "vendedor", camareros: "vendedores",
    "menú": "catálogo", menu: "catálogo", "menús": "catálogos",
    cocina: "preparación",
    restaurante: "negocio", restaurantes: "negocios",
};

function retailEs(text) {
    let s = text;
    // Contracciones: "de la mesa" → "del mostrador", "a la mesa" → "al mostrador".
    s = s.replace(word("de la mesa"), (m) => matchCase(m, "del mesa"));
    s = s.replace(word("a la mesa"), (m) => matchCase(m, "al mesa"));
    // Determinante + mesa(s): "la mesa" → "el mesa" (el sustantivo se cambia después).
    s = s.replace(new RegExp(`(?<![${L}])(${Object.keys(ES_DETERMINERS).join("|")})(\\s+)(mesas?)(?![${L}])`, "giu"),
        (_, det, sp, noun) => `${matchCase(det, ES_DETERMINERS[det.toLowerCase()])}${sp}${noun}`);
    // mesa(s) + adjetivo femenino: "mesa ocupada" → "mesa ocupado".
    s = s.replace(new RegExp(`(?<![${L}])(mesas?)(\\s+)(${Object.keys(ES_ADJECTIVES).join("|")})(?![${L}])`, "giu"),
        (_, noun, sp, adj) => `${noun}${sp}${matchCase(adj, ES_ADJECTIVES[adj.toLowerCase()])}`);
    s = s.replace(word(Object.keys(ES_NOUNS).join("|")), swap(ES_NOUNS));
    return s;
}

// ---- Inglés ----
const EN_NOUNS = {
    table: "counter", tables: "counters", dish: "product", dishes: "products",
    waiter: "salesperson", waiters: "salespeople", waitress: "salesperson",
    menu: "catalog", menus: "catalogs", kitchen: "preparation",
    restaurant: "business", restaurants: "businesses",
};
function retailEn(text) {
    return text.replace(word(Object.keys(EN_NOUNS).join("|")), swap(EN_NOUNS));
}

// No tocar variables de interpolación como {{table}} ni $t(...).
function protectedReplace(text, fn) {
    return String(text).split(/(\{\{[^}]*\}\}|\$t\([^)]*\))/g)
        .map((part, i) => (i % 2 === 1 ? part : fn(part)))
        .join("");
}

export function retailText(text, language = "es") {
    if (typeof text !== "string" || !text) return text;
    const fn = String(language).toLowerCase().startsWith("en") ? retailEn : retailEs;
    return protectedReplace(text, fn);
}

// Textos fijos (fuera de las traducciones). Se actualiza desde BusinessTypeSync.
let current = { type: BUSINESS_TYPES.RESTAURANT, language: "es" };
export function setBusinessContext(type, language) {
    current = { type: type === BUSINESS_TYPES.RETAIL ? BUSINESS_TYPES.RETAIL : BUSINESS_TYPES.RESTAURANT, language: language || "es" };
}
export function isRetailBusiness() {
    return current.type === BUSINESS_TYPES.RETAIL;
}
// Frases fijas donde el cambio automático no concuerda en género.
const TERM_OVERRIDES = {
    "Esta mesa ya fue liberada. Inicia un nuevo consumo desde Mesas.":
        "Este mostrador ya fue liberado. Inicia un nuevo consumo desde Mostradores.",
};

/** Adapta un texto fijo al tipo de negocio actual. */
export function term(text) {
    if (current.type !== BUSINESS_TYPES.RETAIL) return text;
    return TERM_OVERRIDES[text] ?? retailText(text, current.language);
}

// Copia profunda de un diccionario de traducciones con los textos adaptados,
// más los ajustes a mano de `overrides` (claves con puntos).
export function retailizeResources(resources, language, overrides = {}) {
    const walk = (node) => {
        if (typeof node === "string") return retailText(node, language);
        if (Array.isArray(node)) return node.map(walk);
        if (node && typeof node === "object") {
            return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, walk(v)]));
        }
        return node;
    };
    const out = walk(resources);
    for (const [path, value] of Object.entries(overrides)) {
        const keys = path.split(".");
        let target = out;
        for (const k of keys.slice(0, -1)) target = target?.[k];
        if (target && typeof target === "object") target[keys[keys.length - 1]] = value;
    }
    return out;
}
