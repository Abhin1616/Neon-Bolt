// The public address of the site, used for Stripe's success / cancel redirects.
// On Vercel the frontend and the API share one domain, so this is just the site address.
export function appUrl(): string {
  const explicit = process.env.APP_URL
  if (explicit) return explicit.replace(/\/+$/, '')
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL
  if (vercel) return `https://${vercel}`
  return 'http://localhost:5173'
}

export const isProd = () => process.env.NODE_ENV === 'production' || !!process.env.VERCEL
