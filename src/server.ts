
import chargesRouter from "./routes/charges.js";
import express, { type Request, type Response } from "express";
import { z } from "zod";
import { prisma } from "./prismaClient.js";
import { FakeProcessor } from "./processor.js";
import { StripeProcessor } from "./stripeProcessor.js";
import { withIdempotency } from "./idempotency.js";
import { IdempotencyConflictError } from "./errors.js";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import type { PaymentProcessor } from "./paymentProcessor.js";

const chargeSchema = z.object({
  amount: z.number().int().positive(),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/),
  customerId: z.string().trim().min(1),
});

export function createApp(processor: PaymentProcessor = new FakeProcessor()) {
  const app = express();

  app.use(express.json());
  app.use("/charges", chargesRouter);

  app.post("/charges", async (req: Request, res: Response) => {
    const idempotencyKey = req.header("Idempotency-Key");

    if (!idempotencyKey?.trim()) {
      return res.status(400).json({
        error: "Idempotency-Key header is required",
      });
    }

    const validation = chargeSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        error: "Invalid request body",
        details: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const payload = validation.data;
    const key = idempotencyKey.trim();
    const { amount, currency, customerId } = payload;

    try {
      const result = await withIdempotency(
        prisma,
        key,
        payload,
        async () => {
          const jobId = createHash("sha256")
            .update(key)
            .digest("hex");

          // Save the payment and outbox event atomically.
          await prisma.$transaction(async (tx) => {
            const charge = await tx.charge.create({
              data: {
                idempotencyKey: key,
                processorChargeId: null,
                amount,
                currency: currency.toUpperCase(),
                customerId,
                status: "pending",
              },
            });

            await tx.outboxEvent.create({
              data: {
                eventKey: `payment:${jobId}`,
                eventType: "payment.process",
                payload: {
                  chargeId: charge.id,
                  amount,
                  currency: currency.toUpperCase(),
                  customerId,
                  idempotencyKey: key,
                },
              },
            });
          });

          return {
            status: 202,
            body: {
              chargeId: undefined,
              jobId,
              status: "accepted",
              message: "Payment accepted for background processing",
            },
          };
        },
      );

      return res
        .status(result.status)
        .set("Idempotent-Replayed", String(result.replayed))
        .json(result.body);
    } catch (err) {
      if (err instanceof IdempotencyConflictError) {
        return res.status(422).json({ error: err.message });
      }

      console.error(err);

      return res.status(500).json({
        error: "Internal error processing charge",
      });
    }
  });

  app.get("/health", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  return app;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 3000);
  const stripeProcessor = new StripeProcessor();

  createApp(stripeProcessor).listen(port, () => {
    console.log(`Payment gateway listening on http://localhost:${port}`);
  });
}
