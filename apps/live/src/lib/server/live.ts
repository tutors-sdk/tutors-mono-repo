import * as env from "$app/env/private";
import log from "@tutors/logger";
import { createIngestor, createLivePipeline, liveConfigFromEnv, type Ingestor, type LivePipeline } from "@tutors/live-store";

/**
 * The live pipeline this app process owns.
 *
 * Built once, on the first request that needs it, so a deployment with no live
 * configuration never opens a connection it will not use and the app still
 * starts when Valkey is down.
 *
 * On the memory bus the app also runs the ingest consumer: the events published
 * by `/api/live/events` never leave the process, so nothing else could consume
 * them. With `LIVE_BUS=redis` that job belongs to `services/live-ingest`.
 */
export interface LiveContext extends LivePipeline {
  ingestor?: Ingestor;
}

let contextPromise: Promise<LiveContext> | undefined;

export function liveContext(): Promise<LiveContext> {
  contextPromise ??= build();
  return contextPromise;
}

async function build(): Promise<LiveContext> {
  // Named one by one: SvelteKit only serves variables the environment contract declares,
  // and `pnpm check:env` reads these names to keep the contract honest.
  const config = liveConfigFromEnv({
    LIVE_BUS: env.LIVE_BUS,
    LIVE_HOT_STORE: env.LIVE_HOT_STORE,
    LIVE_WAREHOUSE: env.LIVE_WAREHOUSE,
    LIVE_REDIS_URL: env.LIVE_REDIS_URL,
    LIVE_DATABASE_URL: env.LIVE_DATABASE_URL,
    LIVE_INGEST_IN_PROCESS: env.LIVE_INGEST_IN_PROCESS,
    LIVE_RETENTION_DAYS: env.LIVE_RETENTION_DAYS,
    LIVE_TERMS: env.LIVE_TERMS,
  });
  const pipeline = await createLivePipeline(config);
  log.info("live pipeline ready", {
    bus: pipeline.bus.kind,
    hotStore: pipeline.hot.kind,
    warehouse: pipeline.warehouse.kind,
    ingestInProcess: config.ingestInProcess
  });

  if (!config.ingestInProcess) return pipeline;

  const ingestor = createIngestor({
    hot: pipeline.hot,
    warehouse: pipeline.warehouse,
    onError: (error, event) => log.error("live ingest failed to handle an event", { type: event?.type, error: String(error) })
  });
  await ingestor.run(pipeline.bus);
  return { ...pipeline, ingestor };
}
