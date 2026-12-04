import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { lookupJavaProfile } from './src/server/minecraft-profile.js'
import { CheckoutRequestError, createStripeCheckoutSession } from './src/server/stripe-checkout.js'

const minecraftProfileApi = {
  name: 'minecraft-profile-api',
  configureServer(server) {
    server.middlewares.use('/api/minecraft-profile', async (request, response) => {
      if (request.method !== 'GET') {
        response.statusCode = 405
        response.setHeader('Allow', 'GET')
        response.end(JSON.stringify({ error: 'Method not allowed' }))
        return
      }

      const requestUrl = new URL(request.url, 'http://localhost')
      const username = requestUrl.searchParams.get('username')
      if (!username || !/^[A-Za-z0-9_]{3,16}$/.test(username)) {
        response.statusCode = 400
        response.setHeader('Content-Type', 'application/json')
        response.end(JSON.stringify({ error: 'A valid Java username is required' }))
        return
      }

      try {
        const profile = await lookupJavaProfile(username)
        response.setHeader('Content-Type', 'application/json')
        response.setHeader('Cache-Control', 'no-store')
        response.end(JSON.stringify(profile))
      } catch (error) {
        console.error('Minecraft profile lookup failed:', error)
        response.statusCode = 502
        response.setHeader('Content-Type', 'application/json')
        response.end(JSON.stringify({ error: 'Minecraft profile lookup is temporarily unavailable' }))
      }
    })
  },
}

const stripeCheckoutApi = (env) => ({
  name: 'stripe-checkout-api',
  configureServer(server) {
    server.middlewares.use('/api/create-checkout-session', (request, response) => {
      if (request.method !== 'POST') {
        response.statusCode = 405
        response.setHeader('Allow', 'POST')
        response.end(JSON.stringify({ error: 'Method not allowed' }))
        return
      }

      if (!request.headers['content-type']?.includes('application/json')) {
        response.statusCode = 415
        response.end(JSON.stringify({ error: 'Expected a JSON request' }))
        return
      }

      let rawBody = ''
      let tooLarge = false
      request.setEncoding('utf8')
      request.on('data', (chunk) => {
        if (rawBody.length + chunk.length > 16_384) {
          tooLarge = true
          return
        }
        rawBody += chunk
      })
      request.on('end', async () => {
        response.setHeader('Content-Type', 'application/json')
        response.setHeader('Cache-Control', 'no-store')
        if (tooLarge) {
          response.statusCode = 413
          response.end(JSON.stringify({ error: 'Checkout request is too large' }))
          return
        }

        try {
          const body = JSON.parse(rawBody)
          const url = await createStripeCheckoutSession(body, {
            secretKey: env.STRIPE_SECRET_KEY,
            appUrl: env.APP_URL || 'pk_test_51Ucqc38hHGt7ufuht0mAKgkiCIHiU7PzizvuGdVlOWGCYqw5d0y1CjFpA4b9lJTSaGRZmTrDxENUrfmpLMBiU44i00sROvQt5H',
          })
          response.end(JSON.stringify({ url }))
        } catch (error) {
          if (error instanceof CheckoutRequestError) {
            response.statusCode = error.statusCode
            response.end(JSON.stringify({ error: error.message }))
            return
          }
          if (error instanceof SyntaxError) {
            response.statusCode = 400
            response.end(JSON.stringify({ error: 'Invalid JSON request' }))
            return
          }
          if (error.message === 'Stripe test mode is not configured' || error.message === 'A valid APP_URL is required') {
            console.error(error.message)
            response.statusCode = 503
            response.end(JSON.stringify({ error: 'Stripe test checkout is not configured yet' }))
            return
          }
          console.error('Stripe Checkout session creation failed')
          response.statusCode = 502
          response.end(JSON.stringify({ error: 'Could not start secure checkout. Please try again.' }))
        }
      })
    })
  },
})

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  return {
    plugins: [react(), minecraftProfileApi, stripeCheckoutApi(env)],
  }
})
