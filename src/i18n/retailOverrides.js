// Ajustes a mano del vocabulario de Comercio (minimarket, tienda, colmado) donde el
// cambio automático de palabras no queda natural. El resto lo adapta businessTerms.js.
export const RETAIL_OVERRIDES = {
    es: {
        "admin.menu.items.menuManagement.description": "Administrar productos y categorías básicas",
        "employeesPage.permissions.products.create.description": "Permite crear productos nuevos dentro de Gestión de Catálogo.",
        "orderCard.dineIn": "En tienda",
        "bill.production.kitchen": "PEDIDO",
        "menu.kitchenNoteOptional": "Nota (opcional)",
        "printersConfig.categories.kitchen": "Despacho",
        "menuManagement.productionAreas.kitchen": "Despacho",
        "employeesPage.roles.kitchen": "Almacén",
        "inventoryPage.roles.kitchen": "Almacén",
        "adminRegisterPage.roles.kitchen": "Almacén",
        "ticket.fallbackKitchenPrinter": "No hay impresora registrada para \"{{category}}\". Se está usando la impresora principal.",
    },
    en: {
        "admin.menu.items.menuManagement.description": "Manage products and basic categories",
        "employeesPage.permissions.products.create.description": "Allows the user to create new products in Catalog Management.",
        "orderCard.dineIn": "In store",
        "bill.production.kitchen": "ORDER",
        "menu.kitchenNoteOptional": "Note (optional)",
        "printersConfig.categories.kitchen": "Dispatch",
        "menuManagement.productionAreas.kitchen": "Dispatch",
        "employeesPage.roles.kitchen": "Warehouse",
        "inventoryPage.roles.kitchen": "Warehouse",
        "adminRegisterPage.roles.kitchen": "Warehouse",
        "ticket.fallbackKitchenPrinter": "No printer is configured for \"{{category}}\". The main printer is being used.",
    },
};
