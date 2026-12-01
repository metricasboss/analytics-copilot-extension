// Ícone automático por nome de evento: eventos do GA4 por nome exato; os da
// loja por palavra no nome; o resto fica no genérico. Sem modelo.
export const ICON_PATHS = {
  megaphone: "M3 10v4h3l10 5V5L6 10z M19 9a4 4 0 0 1 0 6 M7 14v6h3v-5",
  click: "M9 9l11 4-5 2-2 5z M5 3v3 M3 5h3 M12 4l-2 2 M4 12l2-2",
  list: "M9 6h11 M9 12h11 M9 18h11 M4 6h.01 M4 12h.01 M4 18h.01",
  pointer: "M6 3l13 9-6 1-3 6z",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  heart: "M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-3 4.5 4.5 0 0 1 8 3c0 6-8 11-8 11z",
  cartPlus: "M3 4h2l3 11h10l2-8H6 M9 19h.01 M17 19h.01 M13 8v4 M11 10h4",
  cartMinus: "M3 4h2l3 11h10l2-8H6 M9 19h.01 M17 19h.01 M11 10h4",
  cart: "M3 4h2l3 11h10l2-8H6 M9 19h.01 M17 19h.01",
  checkout: "M5 21V4h12l-2 4 2 4H5",
  truck: "M3 6h11v10H3z M14 10h4l3 3v3h-7 M7 18a1.5 1.5 0 1 0 .01 0 M17 18a1.5 1.5 0 1 0 .01 0",
  card: "M3 6h18v12H3z M3 10h18 M7 15h4",
  purchase: "M5 8h14l-1 13H6z M9 8V6a3 3 0 0 1 6 0v2 M9 14l2 2 4-4",
  refund: "M9 7L4 12l5 5 M4 12h11a5 5 0 0 1 0 10",
  page: "M6 3h8l4 4v14H6z M14 3v4h4",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M20 20l-4-4",
  scroll: "M12 4v16 M7 15l5 5 5-5 M7 9l5-5 5 5",
  user: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M4 21c0-5 4-7 8-7s8 2 8 7",
  flask: "M9 3h6 M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3 M8 15h8",
  tap: "M9 11V5a1.5 1.5 0 0 1 3 0v6 M12 10a1.5 1.5 0 0 1 3 0v2 M15 11a1.5 1.5 0 0 1 3 0v4c0 4-3 6-6 6s-4-1-6-5l-2-3a1.5 1.5 0 0 1 3-1l2 2",
  bug: "M9 9h6v7a3 3 0 0 1-6 0z M9 5l1.5 2 M15 5l-1.5 2 M4 12h5 M15 12h5 M5 19l4-2 M19 19l-4-2",
  bolt: "M13 3L4 14h7l-1 7 9-11h-7z",
};

const EXACT = {
  view_promotion: "megaphone", select_promotion: "click", view_item_list: "list", select_item: "pointer",
  view_item: "eye", add_to_wishlist: "heart", add_to_cart: "cartPlus", remove_from_cart: "cartMinus",
  view_cart: "cart", begin_checkout: "checkout", add_shipping_info: "truck", add_payment_info: "card",
  purchase: "purchase", refund: "refund", page_view: "page", search: "search", view_search_results: "search",
  scroll: "scroll", login: "user", sign_up: "user", click: "tap",
};

// A ordem importa: o primeiro padrão que casar vence.
const PATTERNS = [
  [/error|exception|erro/i, "bug"],
  [/ab_?test|experiment|varify|variation/i, "flask"],
  [/promo|banner|campaign|coupon|cupom/i, "megaphone"],
  [/shipping|delivery|frete|entrega/i, "truck"],
  [/payment|pagamento|pix|boleto/i, "card"],
  [/checkout/i, "checkout"],
  [/cart|carrinho|sacola|orderform/i, "cart"],
  [/categor|list|plp/i, "list"],
  [/search|busca/i, "search"],
  [/user|login|profile|identif|email|cadastro/i, "user"],
  [/scroll/i, "scroll"],
  [/click|select|interaction|tap/i, "tap"],
  [/page|screen/i, "page"],
  [/view|impression/i, "eye"],
];

export function eventIcon(name) {
  const value = String(name ?? "");
  if (Object.hasOwn(EXACT, value)) return { icon: EXACT[value], from: "ga4" };
  const match = PATTERNS.find(([pattern]) => pattern.test(value));
  return match ? { icon: match[1], from: "nome" } : { icon: "bolt", from: "genérico" };
}
