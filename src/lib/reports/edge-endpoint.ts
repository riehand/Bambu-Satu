export function edgeWorkerEndpoint(endpoint: string, projectUrl: string) {
  const expected = "https://bofoowyzlnfhwcstlmgp.supabase.co";
  if (projectUrl !== expected || endpoint !== `${expected}/functions/v1/wellbeing-pdf-worker/`) throw Error("EDGE_WORKER_ENDPOINT");
  return new URL(endpoint);
}
