// VIS11: what the information overlay shows of the pizza under the cursor.
// Only the pizza itself: never the customer's name, contacts or dietary
// profile (the kitchen schedule does not carry them).
export interface PizzaHoverInfo {
  workItemId: string;
  kind: 'REGULAR' | 'SPECIAL';
  // The order of a regular pizza; null for a special one.
  orderNumber: string | null;
  name: string | null;
  sizeName: string | null;
  ingredients: string[];
}

// The pizza under the cursor and where the cursor is, in pixels from the
// top-left corner of the 3D view, with the size of the view (to keep the
// overlay inside it).
export interface PizzaHover {
  info: PizzaHoverInfo;
  x: number;
  y: number;
  width: number;
  height: number;
}

// The key under which a pizza model keeps its information (userData).
export const PIZZA_HOVER_INFO = 'hoverInfo';
