import { Queue, Worker, type JobsOptions } from "bullmq";
import IORedis from "ioredis";
import { Resend } from "resend";

import { env } from "@/lib/utils/env";
import { processRegulation } from "@/lib/jobs/embedder";

export type ProcessRegulationJob = {
  regulationId: string;
};

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;
const allSourcesFailureKey = "scraper:all-sources-failed-count";

const defaultJobOptions: JobsOptions = {
  attempts: 3,
  backoff: {
    type: "exponential",
    delay: 1000
  },
  removeOnComplete: 100,
  removeOnFail: 100
};

let connection: IORedis | null = null;
let regulationProcessingQueue: Queue<ProcessRegulationJob> | null = null;

function getConnection() {
  if (connection) {
    return connection;
  }

  connection = new IORedis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false
  });

  return connection;
}

export function getRegulationProcessingQueue() {
  if (regulationProcessingQueue) {
    return regulationProcessingQueue;
  }

  regulationProcessingQueue = new Queue<ProcessRegulationJob>(
    "regulation-processing",
    {
      connection: getConnection(),
      defaultJobOptions
    }
  );

  return regulationProcessingQueue;
}

let regulationProcessingWorker: Worker<ProcessRegulationJob> | null = null;

export function getRegulationProcessingWorker() {
  if (regulationProcessingWorker) {
    return regulationProcessingWorker;
  }

  regulationProcessingWorker = new Worker<ProcessRegulationJob>(
    "regulation-processing",
    async (job) => {
      await processRegulation(job.data.regulationId);
    },
    {
      connection: getConnection(),
      concurrency: 1
    }
  );

  regulationProcessingWorker.on("failed", (job, error) => {
    console.error("Regulation processing job failed", {
      jobId: job?.id,
      regulationId: job?.data.regulationId,
      error
    });
  });

  return regulationProcessingWorker;
}

export async function enqueueProcessRegulationJob(regulationId: string) {
  return getRegulationProcessingQueue().add("process-regulation", { regulationId });
}

export async function incrementAllSourcesFailureCount() {
  const count = await getConnection().incr(allSourcesFailureKey);
  await getConnection().expire(allSourcesFailureKey, 60 * 60 * 24 * 7);
  return count;
}

export async function resetAllSourcesFailureCount() {
  await getConnection().del(allSourcesFailureKey);
}

export async function sendAllSourcesFailedAlert(details: {
  count: number;
  errors: string[];
}) {
  if (!resend) {
    console.warn("Skipping scraper alert email because Resend is not configured.");
    return;
  }

  await resend.emails.send({
    from: env.EMAIL_FROM,
    to: [env.EMAIL_FROM],
    subject: `ComplianceIQ scraper failure streak: ${details.count}`,
    text: [
      "All configured regulation sources failed during the latest scrape run.",
      `Failure streak: ${details.count}`,
      "",
      ...details.errors.map((error, index) => `${index + 1}. ${error}`)
    ].join("\n")
  });
}
