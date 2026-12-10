import { z } from "zod";
const selectionSchema=z.strictObject({assessmentSessionId:z.uuid(),reportId:z.uuid()});
// Reference only, NEVER authorization. Recipient must authenticate and invoke read_assessment_v1 again.
export function encodeChatbotSelection(assessmentSessionId:string,reportId:string) {
 const value=selectionSchema.parse({assessmentSessionId,reportId});
 return `WB1:${value.assessmentSessionId}:${value.reportId}`;
}
export function parseChatbotSelection(reference:string) {
 const parts=reference.split(":");
 if(parts.length!==3 || parts[0]!=="WB1")throw Error("INVALID_EXPLICIT_SELECTION");
 return selectionSchema.parse({assessmentSessionId:parts[1],reportId:parts[2]});
}
