import { CheckoutRequestError, createStripeCheckoutSession } from '../src/server/stripe-checkout.js'

export default async function handler(request, response) {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    return response.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const appUrl = process.env.APP_URL || (process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`)
    const url = await createStripeCheckoutSession(request.body, {
      secretKey: process.env.STRIPE_SECRET_KEY,
      appUrl,
    })
    return response.status(200).json({ url })
  } catch (error) {
    if (error instanceof CheckoutRequestError) {
      return response.status(error.statusCode).json({ error: error.message })
    }
    if (error.message === 'Stripe test mode is not configured' || error.message === 'A valid APP_URL is required') {
      console.error(error.message)
      return response.status(503).json({ error: 'Stripe test checkout is not configured yet' })
    }
    console.error('Stripe Checkout session creation failed')
    return response.status(502).json({ error: 'Could not start secure checkout. Please try again.' })
  }
}
