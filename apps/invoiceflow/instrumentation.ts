import { errorReporter } from "@p10/core/monitor.ts";

// Every uncaught server error becomes one structured log line (see packages/core/src/monitor.ts).
export const onRequestError = errorReporter("invoiceflow");
