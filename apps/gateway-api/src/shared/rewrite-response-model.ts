/** Replace `"model":"<upstream id>"` with the client-requested `provider/alias`. */
export function rewriteResponseModel(
  text: string,
  requestedModelAlias: string,
): string {
  if (!text || !requestedModelAlias) {
    return text;
  }
  const replacement = `"model":${JSON.stringify(requestedModelAlias)}`;
  return text.replace(/"model"\s*:\s*"[^"]*"/g, () => replacement);
}
