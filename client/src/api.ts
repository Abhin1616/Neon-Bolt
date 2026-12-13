// The site and the API share one address (on Vercel directly, locally through the Vite proxy),
// so requests are same-origin and the guest cookie always arrives.
const API_BASE = import.meta.env.VITE_API_BASE ?? "";

async function request(path: string, options: RequestInit = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
    credentials: "same-origin", // sends the guest cookie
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
  getLimits: (): Promise<{ used: number; limit: number; resetsInMinutes?: number }> => request("/api/limits"),
  getOrder: (id: string) => request(`/api/orders/${id}`),
  createCheckout: (body: { items: { productId: string; quantity: number }[] }) =>
    request("/api/checkout", {
      method: "POST",
      body: JSON.stringify(body),
    }),
};
