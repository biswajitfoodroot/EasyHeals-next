import type { Instrumentation } from "next";

/** Sends server errors to the alert webhook, if one is configured (plan item 32). */
export const onRequestError: Instrumentation.onRequestError = async (error, request) => {
  const { buildErrorReport, sendErrorReport } = await import("@/lib/error-report");
  const err = error as { name?: string; message?: string; digest?: string };
  await sendErrorReport(buildErrorReport(err, { path: request.path, method: request.method }));
};
