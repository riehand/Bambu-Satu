import "server-only";
import type { PrismaClient } from "@prisma/client";
import { generateAssessmentReportPdf } from "./pdf";
import { downloadReportObject, uploadReportObject } from "./storage";
import { createReportWorker } from "./worker-core";
export { digestPdf } from "./worker-core";
export function reportWorker(db: PrismaClient, signingKey: string, identity = { kid: "local-v1", issuer: "wellbeing-local-pdf-worker" }) {
  return createReportWorker(db, signingKey, {
    render: generateAssessmentReportPdf, download: downloadReportObject, upload: uploadReportObject,
  }, identity);
}
