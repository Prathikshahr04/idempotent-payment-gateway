
import type { PaymentProcessor } from "../paymentProcessor.js";
import type { PrismaClient } from "@prisma/client";

interface PaymentJobData {
  chargeId: string;
  amount: number;
  currency: string;
  customerId: string;
  idempotencyKey: string;
}

export async function processPayment(
  data: PaymentJobData,
  processor: PaymentProcessor,
  prisma: PrismaClient,
) {
  const {
    chargeId,
    amount,
    currency,
    customerId,
    idempotencyKey,
  } = data;

  console.log(`Processing payment: ${chargeId}`);

  const charge = await processor.charge({
    amount,
    currency,
    customerId,
    idempotencyKey,
  });

  await prisma.charge.update({
    where: { id: chargeId },
    data: {
      processorChargeId: charge.id,
      amount: charge.amount,
      currency: charge.currency,
      customerId: charge.customerId,
      status: charge.status,
    },
  });

  console.log(`Payment processed: ${charge.id}`);

  return charge;
}
