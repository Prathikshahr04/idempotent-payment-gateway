
import { Queue } from "bullmq";
import { redisConnection } from "../redisConnection.js";

export const paymentQueue = new Queue("payment-processing", {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 2000,
    },
    removeOnComplete: 1000,
    removeOnFail: false,
  },
});
