import { Worker } from "bullmq";
import { redisConnection } from "../redisConnection.js";
import { StripeProcessor } from "../stripeProcessor.js";
import { prisma } from "../prismaClient.js";

const stripeProcessor = new StripeProcessor();

export const paymentWorker = new Worker(
  "payment-processing",
  async (job) => {
    const {
      chargeId,
      amount,
      currency,
      customerId,
      idempotencyKey,
    } = job.data;

    console.log(`Processing payment: ${chargeId}`);

    const charge = await stripeProcessor.charge({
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

    console.log(`Payment succeeded: ${charge.id}`);

    return charge;
  },
  {
    connection: redisConnection,
    concurrency: 5,
  },
);

paymentWorker.on("completed", (job) => {
  console.log(`Job ${job.id} completed successfully`);
});

paymentWorker.on("failed", async (job, error) => {
  console.error(`Job ${job?.id} failed: ${error.message}`);

  // Mark the payment failed only after all retries are exhausted.
  if (job && job.attemptsMade >= Number(job.opts.attempts ?? 1)) {
    await prisma.charge.update({
      where: { id: job.data.chargeId },
      data: { status: "failed" },
    });
  }
});

console.log("Payment worker is running...");