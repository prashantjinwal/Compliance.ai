import fs from "node:fs";
import path from "node:path";

const dotenvFiles = [
  ".env",
  ".env.local",
  ".env.development",
  ".env.development.local",
  ".env.production",
  ".env.production.local",
  ".env.test",
  ".env.test.local"
];

function loadDotEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) {
    return;
  }

  const raw = fs.readFileSync(filePath, "utf8");

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");

    if (separatorIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed
      .slice(separatorIndex + 1)
      .trim()
      .replace(/^['"]|['"]$/g, "");

    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

for (const file of dotenvFiles) {
  loadDotEnvFile(path.join(process.cwd(), file));
}

async function main() {
  const [{ getRegulationProcessingQueue, getRegulationProcessingWorker }, { runAll }] = await Promise.all([
    import("@/lib/jobs/queue"),
    import("@/lib/jobs/scraper")
  ]);

  const queue = getRegulationProcessingQueue();
  const worker = getRegulationProcessingWorker();

  try {
    const stats = await runAll();
    const startedAt = Date.now();

    while (true) {
      const counts = await queue.getJobCounts(
        "waiting",
        "active",
        "delayed",
        "prioritized"
      );
      const pending =
        (counts.waiting ?? 0) +
        (counts.active ?? 0) +
        (counts.delayed ?? 0) +
        (counts.prioritized ?? 0);

      if (pending === 0) {
        break;
      }

      if (Date.now() - startedAt > 15 * 60 * 1000) {
        throw new Error(
          `Timed out waiting for regulation-processing jobs to finish. Pending jobs: ${pending}`
        );
      }

      console.log(
        JSON.stringify(
          {
            message: "Waiting for regulation-processing jobs to finish",
            counts
          },
          null,
          2
        )
      );

      await new Promise((resolve) => setTimeout(resolve, 2000));
    }

    console.log(JSON.stringify({ success: true, stats }, null, 2));
  } finally {
    await worker.close();
    await queue.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
