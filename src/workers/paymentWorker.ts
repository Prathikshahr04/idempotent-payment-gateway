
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

// Improved failure and retry logging
paymentWorker.on("failed", async (job, error) => {
  if (!job) {
    console.error("Payment job failed:", error.message);
    return;
  }

  const maxAttempts = Number(job.opts.attempts ?? 1);

  if (job.attemptsMade < maxAttempts) {
    console.warn(
      `Payment job ${job.id} failed on attempt ${job.attemptsMade}/${maxAttempts}. Retrying...`,
    );
    return;
  }

  console.error(
    `Payment job ${job.id} permanently failed after ${job.attemptsMade} attempts.`,
  );

  try {
    await prisma.charge.update({
      where: { id: job.data.chargeId },
      data: { status: "failed" },
    });

    console.log(`Charge ${job.data.chargeId} marked as failed.`);
  } catch (dbError) {
    console.error("Could not update failed charge:", dbError);
  }
});

console.log("Payment worker is running...");
