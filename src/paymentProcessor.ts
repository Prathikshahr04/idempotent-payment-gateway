export interface PaymentProcessor {
  charge(input: {
    amount: number;
    currency: string;
    customerId: string;
    idempotencyKey: string;
  }): Promise<{
    id: string;
    amount: number;
    currency: string;
    customerId: string;
    status: "succeeded" | "failed";
  }>;
}