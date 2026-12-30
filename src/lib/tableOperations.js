import { QK } from "../queryKeys";
import { getScope } from "./api";

export async function refreshTableViews(queryClient) {
    const { tenantId, clientId = "default" } = getScope();
    await Promise.all([
        QK.TABLES, QK.ORDERS, ["order"],
        ["table-accounts-12842", String(tenantId || ""), String(clientId)],
    ].map(queryKey => queryClient.invalidateQueries({ queryKey })));
}

export function tableOperationMessage(error) {
    const code = error?.response?.data?.code || error?.response?.data?.message;
    const messages = {
        ORDER_TABLE_RELEASED: "La orden pertenece a una mesa ya liberada. Actualiza la lista e inicia un nuevo consumo.",
        ORDER_NOT_INVOICED: "La orden debe estar facturada o pagada antes de desocupar la mesa.",
        TABLE_HAS_UNPAID_ACCOUNTS: "La mesa tiene otras cuentas pendientes de pago.",
        TABLE_LINKED_TO_ANOTHER_ORDER: "La mesa ya pertenece a otra orden. Actualiza la lista.",
        ORDER_CLOSE_REQUIRED: "Cierra la orden actual antes de liberar la mesa.",
        ORDER_NOT_ELIGIBLE_TO_RELEASE: "Esta orden está en borrador o cancelada. Revisa sus productos desde la mesa antes de continuar.",
        TABLE_RELEASE_PERMISSION_DENIED: "No tienes permiso para desocupar esta mesa en la sucursal actual.",
        TABLE_MOVE_PERMISSION_DENIED: "No tienes permiso para cambiar esta mesa en la sucursal actual.",
        TARGET_TABLE_OCCUPIED: "La mesa de destino ya está ocupada. Selecciona otra.",
        TABLE_ORDER_CHANGED: "La orden o la mesa cambió. Actualiza la lista antes de intentarlo de nuevo.",
        ORDER_NOT_MOVABLE: "Solo se pueden trasladar órdenes pendientes, sin factura ni inventario descontado.",
        TABLE_HAS_MULTIPLE_ACCOUNTS: "Esta mesa tiene varias cuentas. No se puede trasladar una cuenta de forma aislada.",
        TABLE_OR_ORDER_NOT_FOUND: "No se encontró la mesa o la orden en la sucursal actual.",
        ECF_ISSUED_USE_CREDIT_NOTE: "Esta cuenta ya tiene un e-CF enviado a la DGII. No se puede cancelar: corrígela con una nota de crédito (E34) desde Caja.",
        ECF_DOCUMENT_EXISTS: "Esta cuenta ya tiene un e-CF enviado a la DGII. No se puede cancelar: corrígela con una nota de crédito (E34) desde Caja.",
        ONLY_ADMIN_CAN_CANCEL_NCF_ORDER: "Esta cuenta ya tiene NCF (B01/B02). Solo un administrador puede cancelarla.",
        ORDER_ALREADY_INVOICED: "Esta cuenta ya está facturada. No se puede borrar al desocupar la mesa.",
        ORDER_HAS_CREDIT_HISTORY: "Esta cuenta tiene historial de crédito. Revísala en Cuentas por cobrar.",
        ORDER_INVENTORY_DEDUCTED_USE_CANCEL: "Esta cuenta ya descontó inventario. Cancélala desde Órdenes para confirmar la devolución de existencias.",
        TABLE_HAS_OTHER_ACCOUNTS: "La mesa tiene varias cuentas. Cancela o cobra cada una desde Cuentas de la mesa.",
        NO_PERMISSION_TO_CANCEL_ORDER: "No tienes permiso para cancelar órdenes. Pide a un administrador que lo haga.",
        ORDER_HAS_NO_TABLE: "Esta orden no tiene mesa asignada.",
    };
    return messages[code] || "No se pudo completar la operación. Revisa la conexión e inténtalo de nuevo.";
}

// Texto del aviso al desocupar una mesa con productos sin facturar.
export function describeUnbilledOrder(order, english = false) {
    const items = Array.isArray(order?.items) ? order.items : [];
    const count = items.reduce((n, it) => n + (Number(it?.quantity) || 1), 0);
    const lines = items.slice(0, 6).map((it) => `• ${Number(it?.quantity) || 1} × ${it?.name || (english ? "Item" : "Producto")}`);
    const more = items.length > 6 ? (english ? `• …and ${items.length - 6} more` : `• …y ${items.length - 6} más`) : "";
    const list = [...lines, more].filter(Boolean).join("\n");
    if (english) {
        return `${count ? `This table has ${count} item(s) that were not invoiced:\n${list}\n\n` : "This table has items that were not invoiced.\n\n"}If you free it, everything is deleted: the order is cancelled and stays in the history as cancelled. This can't be undone.`;
    }
    return `${count ? `Esta mesa tiene ${count} producto(s) sin facturar:\n${list}\n\n` : "Esta mesa tiene productos sin facturar.\n\n"}Si la desocupas se borra todo: la orden se cancela y queda en el historial como cancelada. No se puede deshacer.`;
}
