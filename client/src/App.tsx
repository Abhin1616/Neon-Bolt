import './index.css'
import { Hero } from './components/Hero/Hero'

function OrderSuccess() {
  return (
    <div style={{ textAlign: 'center', padding: '4rem 1rem', color: '#fff' }}>
      <h1 style={{ fontFamily: "'Anton', 'Bebas Neue', sans-serif", fontSize: '3rem', marginBottom: '1rem' }}>Order Placed!</h1>
      <p style={{ fontSize: '1.2rem', marginBottom: '2rem', color: 'rgba(255,255,255,0.8)' }}>
        Your order has been placed successfully. Thank you for your purchase!
      </p>
      <button
        onClick={() => window.location.href = '/'}
        style={{
          background: '#C8F860',
          border: 'none',
          borderRadius: '999px',
          padding: '1rem 2rem',
          fontSize: '1rem',
          fontWeight: '600',
          cursor: 'pointer',
          textTransform: 'uppercase',
        }}
      >
        Shop Again
      </button>
    </div>
  )
}

function OrderCancel() {
  return (
    <div style={{ textAlign: 'center', padding: '4rem 1rem', color: '#fff' }}>
      <h1 style={{ fontFamily: "'Anton', 'Bebas Neue', sans-serif", fontSize: '3rem', marginBottom: '1rem' }}>Order Cancelled</h1>
      <p style={{ fontSize: '1.2rem', marginBottom: '2rem', color: 'rgba(255,255,255,0.8)' }}>
        Your order was not completed. No payment was charged.
      </p>
      <button
        onClick={() => window.location.href = '/'}
        style={{
          background: '#C8F860',
          border: 'none',
          borderRadius: '999px',
          padding: '1rem 2rem',
          fontSize: '1rem',
          fontWeight: '600',
          cursor: 'pointer',
          textTransform: 'uppercase',
        }}
      >
        Return to Shop
      </button>
    </div>
  )
}

export default function App() {
  const path = typeof window !== 'undefined' ? window.location.pathname : '/'

  if (path === '/order-success') {
    return <OrderSuccess />
  }

  if (path === '/order-cancel') {
    return <OrderCancel />
  }

  return <Hero />
}