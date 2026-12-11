export interface BarSettings {
  id: string;
  barName: string;
  eventSubtitle: string;
  pixKey: string;
  pixBeneficiary: string;
  isOrderingOpen: boolean;
}

export interface Product {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  priceInCents: number;
  imageUrl: string | null;
  isAvailable: boolean;
  sortOrder: number;
}

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
  products: Product[];
}

export interface OrderItem {
  id: string;
  productId: string | null;
  productNameSnapshot: string;
  unitPriceInCents: number;
  quantity: number;
}

export type OrderStatus = "RECEIVED" | "DELIVERED" | "CANCELLED";

export interface Order {
  id: string;
  tabId?: string;
  status: OrderStatus;
  note: string | null;
  createdBy: "CUSTOMER" | "ADMIN";
  createdAt: string;
  updatedAt: string;
  totalInCents: number;
  items: OrderItem[];
  tab?: {
    id: string;
    customerName: string;
    accessCode: string;
    status: "OPEN" | "CLOSED";
  };
}

export type PaymentMethod = "PIX" | "CASH" | "CARD";

export interface Payment {
  id: string;
  amountInCents: number;
  method: PaymentMethod;
  note: string | null;
  createdAt: string;
}

export interface Tab {
  id: string;
  token: string;
  accessCode: string;
  customerName: string;
  status: "OPEN" | "CLOSED";
  createdAt: string;
  closedAt: string | null;
  totalConsumedInCents: number;
  totalPaidInCents: number;
  remainingInCents: number;
  orders: Order[];
  payments: Payment[];
}

export interface AdminTabsSummary {
  openTabsCount: number;
  closedTabsCount: number;
  totalConsumedInCents: number;
  totalPaidInCents: number;
  totalOpenReceivableInCents: number;
}
