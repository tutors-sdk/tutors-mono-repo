/**
 * Public entry point of @tutors/metrics: the shared Prometheus registry, the SvelteKit handle that records
 * request metrics, and the /metrics endpoint (guarded by METRICS_TOKEN, and closed without one unless METRICS_PUBLIC is TRUE).
 */
export { metricsRegistry, httpRequestDuration, httpRequestsTotal, httpRequestsInFlight } from "./metrics.ts";
export { metricsHandle } from "./middleware.ts";
export { metricsEndpoint, type MetricsEndpointOptions } from "./endpoint.ts";
