/**
 * @purpose A request body read into memory, stopped once it passes a byte limit (012b AC-41)
 * @spec 012b
 *
 * Spec 012b §14.10 (TASK-319): the upload's 2 MB body limit. A declared length over the limit is
 * refused before a byte is read; an undeclared or lying one stops being read once it passes the
 * limit. The body is held in memory only: nothing is written to disk.
 */
export async function readCapped(
  request: Request,
  limit: number,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > limit) {
    await request.body?.cancel();
    return undefined;
  }
  const reader = request.body?.getReader();
  if (reader === undefined) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}
