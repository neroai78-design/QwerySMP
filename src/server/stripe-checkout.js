import Stripe from 'stripe'

const catalog = {
  'qwery-plus': { name: 'Qwery+ Rank (30 days)', type: 'subscription', price: 999 },
  'key-common': { name: 'Common Key', type: 'key', price: 299 },
  'key-prime': { name: 'Prime Key', type: 'key', price: 499 },
  'key-crimson': { name: 'Crimson Key', type: 'key', price: 699 },
  'key-gold': { name: 'Gold Key', type: 'key', price: 899 },
  'key-amethyst': { name: 'Amethyst Key', type: 'key', price: 1099 },
  'shards-500': { name: '500 Shards', type: 'one-time', price: 499 },
  'shards-2500': { name: '2,500 Shards', type: 'one-time', price: 999 },
  'shards-5500': { name: '5,500 Shards', type: 'one-time', price: 1999 },
  'shards-12000': { name: '12,000 Shards', type: 'one-time', price: 3999 },
  'shards-32000': { name: '32,000 Shards', type: 'one-time', price: 7999 },
  'shards-70000': { name: '70,000 Shards', type: 'one-time', price: 14999 },
}

export class CheckoutRequestError extends Error {
  constructor(message) {
    super(message)
    this.name = 'CheckoutRequestError'
    this.statusCode = 400
  }
}

function validateCheckout(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new CheckoutRequestError('Invalid checkout request')
  }

  const { email, username, platform, items } = body
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new CheckoutRequestError('Enter a valid email address')
  }
  if (platform !== 'Java' && platform !== 'Bedrock') {
    throw new CheckoutRequestError('Choose a valid Minecraft edition')
  }
  if (
    typeof username !== 'string' ||
    (platform === 'Java' && !/^[A-Za-z0-9_]{3,16}$/.test(username)) ||
    (platform === 'Bedrock' && !/^\.[A-Za-z0-9_ ]{3,16}$/.test(username))
  ) {
    throw new CheckoutRequestError('Enter a valid Minecraft username')
  }
  if (!Array.isArray(items) || items.length === 0 || items.length > 20) {
    throw new CheckoutRequestError('Your basket is empty or invalid')
  }

  const seen = new Set()
  const validatedItems = items.map((item) => {
    if (
      !item ||
      typeof item.id !== 'string' ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 20 ||
      !catalog[item.id] ||
      seen.has(item.id)
    ) {
      throw new CheckoutRequestError('Your basket contains an invalid item')
    }
    seen.add(item.id)
    return { ...catalog[item.id], id: item.id, quantity: item.quantity }
  })

  return { email: email.trim(), username, platform, items: validatedItems }
}

function toStripeLineItems(items) {
  return items.flatMap((item) => {
    const description = item.id === 'qwery-plus' ? 'Includes 1 Amethyst Key; renews monthly.' : undefined
    const makeLineItem = (name, unitAmount, quantity, recurring = false) => ({
      price_data: {
        currency: 'eur',
        product_data: { name, ...(description ? { description } : {}) },
        unit_amount: unitAmount,
        ...(recurring ? { recurring: { interval: 'month' } } : {}),
      },
      quantity,
    })

    if (item.type === 'subscription') {
      return [makeLineItem(item.name, item.price, item.quantity, true)]
    }
    if (item.type === 'key' && item.quantity > 1) {
      return [
        makeLineItem(item.name, item.price, 1),
        makeLineItem(`Additional ${item.name}`, 100, item.quantity - 1),
      ]
    }
    return [makeLineItem(item.name, item.price, item.quantity)]
  })
}

export async function createStripeCheckoutSession(body, { secretKey, appUrl }) {
  if (typeof secretKey !== 'string' || !secretKey.startsWith('sk_test_')) {
    throw new Error('Stripe test mode is not configured')
  }

  let baseUrl
  try {
    const parsedUrl = new URL(appUrl)
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error()
    baseUrl = parsedUrl.origin
  } catch {
    throw new Error('A valid APP_URL is required')
  }

  const checkout = validateCheckout(body)
  const stripe = new Stripe(secretKey)
  const hasSubscription = checkout.items.some((item) => item.type === 'subscription')
  const session = await stripe.checkout.sessions.create({
    mode: hasSubscription ? 'subscription' : 'payment',
    line_items: toStripeLineItems(checkout.items),
    customer_email: checkout.email,
    success_url: `${baseUrl}/?checkout=success`,
    cancel_url: `${baseUrl}/?checkout=cancelled`,
    metadata: {
      minecraft_username: checkout.username,
      minecraft_platform: checkout.platform,
    },
  })

  if (!session.url) {
    throw new Error('Stripe did not return a checkout URL')
  }
  return session.url
}
