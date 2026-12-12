const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:5000";

async function request(path: string, options: RequestInit = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
    credentials: "include", // sends the guest_session cookie
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed: ${res.status}`);
  }

  return res.json();
}

export const api = {
  getProducts: () => request("/api/products"),
  getProduct: (id: string) => request(`/api/products/${id}`),
  getOrders: () => request("/api/orders"),
  getOrder: (id: string) => request(`/api/orders/${id}`),
  createCheckout: (body: { items: { productId: string; quantity: number }[] }) =>
    request("/api/checkout", {
      method: "POST",
      body: JSON.stringify(body),
    }),
};
