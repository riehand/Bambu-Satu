import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { renderAssessmentReportPdf, type AssessmentReportPdfData } from "./pdf-renderer";
export { isExpectedAssessmentReportPdf, type AssessmentReportPdfData } from "./pdf-renderer";
export async function generateAssessmentReportPdf(data: AssessmentReportPdfData) {
  const directory = join(process.cwd(), "public", "fonts");
  return renderAssessmentReportPdf(data, {
    regular: await readFile(join(directory, "NotoSans-Regular.ttf")),
    bold: await readFile(join(directory, "NotoSans-Bold.ttf")),
  });
}
