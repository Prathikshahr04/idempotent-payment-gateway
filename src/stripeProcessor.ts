import Stripe from "stripe";
import type { PaymentProcessor } from "./paymentProcessor.js";

export class StripeProcessor implements PaymentProcessor {
  private stripe: Stripe;

  constructor() {
    const secretKey = process.env.STRIPE_SECRET_KEY;

    if (!secretKey) {
      throw new Error("STRIPE_SECRET_KEY is missing");
    }

    this.stripe = new Stripe(secretKey);
  }

  async charge(input: {
    amount: number;
    currency: string;
    customerId: string;
    idempotencyKey: string;
  }) {
    const paymentIntent = await this.stripe.paymentIntents.create(
      {
  amount: input.amount,
  currency: input.currency.toLowerCase(),
  payment_method: "pm_card_visa",
  confirm: true,
  automatic_payment_methods: {
    enabled: true,
    allow_redirects: "never",
  },
  metadata: {
    customerId: input.customerId,
  },
},
      {
        idempotencyKey: input.idempotencyKey,
      }
    );

    if (paymentIntent.status !== "succeeded") {
      throw new Error(
        `Payment was not successful. Status: ${paymentIntent.status}`
      );
    }

    return {
      id: paymentIntent.id,
      amount: paymentIntent.amount,
      currency: paymentIntent.currency.toUpperCase(),
      customerId: input.customerId,
      status: "succeeded" as const,
    };
  }
}