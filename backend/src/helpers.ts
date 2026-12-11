import { Order, OrderItem, Payment, Tab } from "@prisma/client";

export type TabWithDetails = Tab & {
  orders: (Order & { items: OrderItem[] })[];
  payments: Payment[];
};

export function computeTabFinancials(tab: TabWithDetails) {
  const totalConsumedInCents = tab.orders
    .filter((order) => order.status !== "CANCELLED")
    .reduce((sum, order) => {
      const orderTotal = order.items.reduce(
        (acc, item) => acc + item.unitPriceInCents * item.quantity,
        0
      );
      return sum + orderTotal;
    }, 0);

  const totalPaidInCents = tab.payments.reduce(
    (sum, payment) => sum + payment.amountInCents,
    0
  );

  const remainingInCents = Math.max(0, totalConsumedInCents - totalPaidInCents);

  return {
    totalConsumedInCents,
    totalPaidInCents,
    remainingInCents,
  };
}

export function serializeGuestTab(tab: TabWithDetails) {
  const financials = computeTabFinancials(tab);
  return {
    id: tab.id,
    token: tab.token,
    accessCode: tab.accessCode,
    customerName: tab.customerName,
    status: tab.status,
    createdAt: tab.createdAt,
    closedAt: tab.closedAt,
    ...financials,
    orders: tab.orders.map((order) => ({
      id: order.id,
      status: order.status,
      note: order.note,
      createdBy: order.createdBy,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      totalInCents: order.items.reduce(
        (acc, item) => acc + item.unitPriceInCents * item.quantity,
        0
      ),
      items: order.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productNameSnapshot: item.productNameSnapshot,
        unitPriceInCents: item.unitPriceInCents,
        quantity: item.quantity,
      })),
    })),
    payments: tab.payments.map((payment) => ({
      id: payment.id,
      amountInCents: payment.amountInCents,
      method: payment.method,
      note: payment.note,
      createdAt: payment.createdAt,
    })),
  };
}
