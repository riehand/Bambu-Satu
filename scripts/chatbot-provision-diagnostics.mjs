// Allowlisted codes only. Never serialize driver messages, SQL, URL, cause or stack.
const known = new Set(['URL_INVALID','URL_ENCODING_INVALID','URL_OPTIONS_REJECTED','PROJECT_ENDPOINT_MISMATCH','DATABASE_ROLE_MISMATCH','DATABASE_PORT_MISMATCH','MODE_REJECTED','APPROVAL_REQUIRED','CREDENTIAL_PLAN_REQUIRED','WEBSITE_URL_REQUIRED','POSTGRES_VERSION_MISMATCH','OPERATOR_IDENTITY_MISMATCH','GATEWAY_OVERLOAD_DRIFT','GATEWAY_DRIFT','ROLE_DRIFT','RUNTIME_MEMBERSHIP_DRIFT','EXECUTE_ACL_DRIFT','TABLE_ACL_RLS_DRIFT','AUTHORITY_ACL_DRIFT','RLS_POLICY_BASELINE_MISMATCH','SCHEMA_DRIFT','PERIOD_DRIFT','EXISTING_CONFIGURATION','BASELINE_UNAVAILABLE','INPUT','STORE','LOGIN','VERIFY','KEY_LENGTH','PASSWORD_FORMAT','AUDIT_LOGGING_REVIEW_REQUIRED']);
const network = { '28P01':'DATABASE_AUTHENTICATION_FAILED','28000':'DATABASE_AUTHENTICATION_FAILED','42501':'OPERATOR_PRIVILEGE_DENIED','CONNECT_TIMEOUT':'CONNECTION_TIMEOUT','ETIMEDOUT':'CONNECTION_TIMEOUT','ENOTFOUND':'DNS_LOOKUP_FAILED','EAI_AGAIN':'DNS_LOOKUP_FAILED','ECONNREFUSED':'CONNECTION_REFUSED','EHOSTUNREACH':'CONNECTION_REFUSED','ENETUNREACH':'CONNECTION_REFUSED','ECONNRESET':'CONNECTION_RESET','CONNECTION_CLOSED':'CONNECTION_RESET','CONNECTION_ENDED':'CONNECTION_RESET','57014':'STATEMENT_TIMEOUT','55P03':'LOCK_TIMEOUT','42P01':'REQUIRED_OBJECT_MISSING','42883':'REQUIRED_FUNCTION_MISSING','3F000':'REQUIRED_OBJECT_MISSING','42704':'REQUIRED_OBJECT_MISSING','SELF_SIGNED_CERT_IN_CHAIN':'TLS_CERTIFICATE_FAILED','DEPTH_ZERO_SELF_SIGNED_CERT':'TLS_CERTIFICATE_FAILED','UNABLE_TO_VERIFY_LEAF_SIGNATURE':'TLS_CERTIFICATE_FAILED','UNABLE_TO_GET_ISSUER_CERT_LOCALLY':'TLS_CERTIFICATE_FAILED','CERT_HAS_EXPIRED':'TLS_CERTIFICATE_FAILED','ERR_TLS_CERT_ALTNAME_INVALID':'TLS_CERTIFICATE_FAILED','ERR_SSL_WRONG_VERSION_NUMBER':'TLS_CERTIFICATE_FAILED','EPROTO':'TLS_CERTIFICATE_FAILED' };
export function diagnosticCode(error,stage) {
 const code=error?.code ?? error?.cause?.code;
 if(known.has(code))return code;
 if(Object.hasOwn(network,code??''))return network[code];
 if(known.has(error?.message))return error.message;
 if(stage==='TLS_CA_LOAD')return 'TLS_CA_UNAVAILABLE';
 if(stage==='INPUT')return 'INPUT_INVALID';
 return 'INTERNAL_RUNNER_ERROR';
}
const safeIdent = v => typeof v === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(v) ? v : 'INVALID';
const safeHex = v => typeof v === 'string' && /^[a-f0-9]{12}$/.test(v) ? v : null;
export function sanitizePolicyDiff(diff) {
 if (!diff || typeof diff !== 'object') return undefined;
 const allowedCategories = new Set(['POLICY_SET_MISMATCH','ROLE_MISMATCH','COMMAND_MISMATCH','PERMISSIVE_MISMATCH','USING_EXPRESSION_MISMATCH','WITH_CHECK_EXPRESSION_MISMATCH','POLICY_ORDERING_MISMATCH']);
 const categories = Array.isArray(diff.categories) ? diff.categories.filter(c => allowedCategories.has(c)) : [];
 const items = Array.isArray(diff.items) ? diff.items.slice(0, 25).map(item => {
  const base = { kind: safeIdent(item?.kind), schemaname: safeIdent(item?.schemaname), tablename: safeIdent(item?.tablename), policyname: safeIdent(item?.policyname) };
  if (item?.kind === 'UNEXPECTED_POLICY') {
   return { ...base, cmd: safeIdent(item?.cmd), permissive: safeIdent(item?.permissive), rolesHash: safeHex(item?.rolesHash) };
  }
  if (item?.kind === 'CHANGED_POLICY' && Array.isArray(item?.changedFields)) {
   return { ...base, changedFields: item.changedFields.slice(0, 5).map(f => ({ field: safeIdent(f?.field), category: allowedCategories.has(f?.category) ? f.category : 'INTERNAL_RUNNER_ERROR', expectedHash: safeHex(f?.expectedHash), actualHash: safeHex(f?.actualHash) })) };
  }
  return base;
 }) : [];
 return { categories, missingCount: Number(diff.missingCount) || 0, unexpectedCount: Number(diff.unexpectedCount) || 0, changedCount: Number(diff.changedCount) || 0, orderingMismatch: Boolean(diff.orderingMismatch), items };
}
export function failureReport(error,mode,stage,commitAttempted=false) {
 const code=diagnosticCode(error,stage);
 const report={status:mode==='preflight'?'PREFLIGHT_FAILED':commitAttempted?'COMMIT_UNKNOWN_STOP':'PROVISIONING_STOPPED_BEFORE_COMMIT',mode,stage,code,mutated:commitAttempted?'UNKNOWN':false,action:commitAttempted?'PRESERVE_PACKAGE_RECONCILE_NO_RETRY':'REVIEW_DIAGNOSTIC_NO_MUTATION'};
 if(code==='RLS_POLICY_BASELINE_MISMATCH' && error?.policyDiff) report.policyDiff=sanitizePolicyDiff(error.policyDiff);
 return report;
}
export function fail(code) {const error=new Error(code);error.code=code;throw error;}
