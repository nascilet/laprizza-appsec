// WEB08 / BCK12 - client ordering. Shapes of the public order API.

export type PizzaKind = 'PREDEFINED' | 'PERSONALIZED';

export type FulfilmentType = 'TABLE' | 'NON_TABLE';

export interface Fulfilment {
  type: FulfilmentType;
  markerCode: string | null;
}

// One line of the request: what the back end validates and prices.
export interface OrderItemRequest {
  kind: PizzaKind;
  productId?: string;
  sourceProductId?: string;
  components?: string[];
  pizzaSizeCode: string;
  quantity: number;
}

export interface OrderRequest {
  items: OrderItemRequest[];
  fulfilment: Fulfilment;
}

export interface OrderedPizza {
  kind: PizzaKind;
  name: string;
  pizzaSizeCode: string;
  sizeName: string;
  components: { productId: string; name: string; pizzaComponentTypeCode: string }[];
  allergenCodes: string[];
  unitPrice: number;
}

export interface OrderLine {
  lineNo: number;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  pizza: OrderedPizza;
}

export interface Quote {
  fulfilment: Fulfilment;
  items: OrderLine[];
  pizzaCount: number;
  totalPrice: number;
  allergenCodes: string[];
}

export type OrderStatus = 'CONFIRMED' | 'IN_PREPARATION' | 'READY';

export interface PizzaWorkItemSummary {
  id: string;
  lineNo: number;
  unitIndex: number;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
}

export interface Order {
  id: string;
  orderNumber: string;
  client: { kind: 'ACCOUNT' | 'GUEST'; customerNumber: string | null };
  fulfilment: Fulfilment;
  items: OrderLine[];
  pizzaCount: number;
  totalPrice: number;
  allergenCodes: string[];
  status: OrderStatus;
  confirmedAt: string;
  readyAt: string | null;
  // Only in the detail and the submission response.
  pizzas?: PizzaWorkItemSummary[];
  // Only once, in the response to a guest submission.
  accessToken?: string;
}

// Options to personalize a pizza (GET /api/catalogue/pizza-builder).
export interface PizzaBuilderOptions {
  pizzaSizes: { code: string; name: string }[];
  componentTypes: {
    code: string;
    name: string;
    assemblyOrder: number;
    minComponents: number;
    // Null when the type has no maximum (e.g. toppings).
    maxComponents: number | null;
  }[];
  components: {
    id: string;
    name: string;
    pizzaComponentTypeCode: string;
    allergens: { code: string; name: string; euCode?: string | null }[];
    sizes: { code: string; price: number }[];
  }[];
}

// Limits of BCK12 (OrderItem.MAX_QUANTITY, Order.MAX_PIZZAS_PER_ORDER).
export const MAX_QUANTITY_PER_LINE = 20;
export const MAX_PIZZAS_PER_ORDER = 20;
