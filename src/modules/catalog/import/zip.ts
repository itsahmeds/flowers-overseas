/**
 * @purpose The upload's zip reader: entries counted, bytes actually inflated counted and stopped at the limit (012b AC-41)
 * @spec 012b
 *
 * Spec 012b §14.3, advisor F3 (TASK-319). An `.xlsx` is a zip, and a zip can lie: its headers
 * declare sizes this reader never reads. The compressed bytes are pushed to fflate's streaming
 * inflater one kilobyte at a time, every inflated chunk is counted as it arrives, and the read
 * stops as soon as the total passes `maxInflatedBytes` (a kilobyte of deflate inflates to about a
 * megabyte at most, so memory never holds much more than the limit). More than `maxZipEntries`
 * entries stops it too. Only the parts the reader may need are kept; every other part is inflated,
 * counted and dropped. Nothing is written anywhere.
 */
import { Unzip, UnzipInflate, type UnzipFile } from "fflate";

import { CATALOGUE_IMPORT_LIMITS } from "@/config/catalogue-import";

export type ZipRefusal = "unsafe" | "unreadable";

export type ZipRead =
  | {
      readonly ok: true;
      /** Every entry name, in file order. */
      readonly names: readonly string[];
      /** The kept parts' inflated bytes. */
      readonly parts: ReadonlyMap<string, Uint8Array>;
    }
  | { readonly ok: false; readonly reason: ZipRefusal };

const PUSH_BYTES = 1024;

function joined(chunks: readonly Uint8Array[], byteLength: number): Uint8Array {
  const out = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** Reads `bytes` as a zip, keeping the parts `keep` accepts. */
export function readZip(
  bytes: Uint8Array,
  keep: (name: string) => boolean,
  limits = CATALOGUE_IMPORT_LIMITS,
): ZipRead {
  const names: string[] = [];
  const chunks = new Map<string, { list: Uint8Array[]; size: number }>();
  let inflated = 0;
  let refusal: ZipRefusal | undefined;
  const open: UnzipFile[] = [];

  const unzip = new Unzip((file) => {
    if (refusal !== undefined) return;
    names.push(file.name);
    if (names.length > limits.maxZipEntries) {
      refusal = "unsafe";
      return;
    }
    const kept = keep(file.name)
      ? { list: [] as Uint8Array[], size: 0 }
      : undefined;
    if (kept !== undefined) chunks.set(file.name, kept);
    file.ondata = (error, data) => {
      if (refusal !== undefined) return;
      if (error !== null) {
        refusal = "unreadable";
        return;
      }
      inflated += data.byteLength;
      if (inflated > limits.maxInflatedBytes) {
        refusal = "unsafe";
        file.terminate();
        return;
      }
      if (kept !== undefined) {
        kept.list.push(data);
        kept.size += data.byteLength;
      }
    };
    open.push(file);
    file.start();
  });
  unzip.register(UnzipInflate);

  try {
    for (
      let offset = 0;
      offset < bytes.byteLength && refusal === undefined;
      offset += PUSH_BYTES
    ) {
      const end = Math.min(offset + PUSH_BYTES, bytes.byteLength);
      unzip.push(bytes.subarray(offset, end), end === bytes.byteLength);
    }
  } catch {
    refusal ??= "unreadable";
  }
  if (refusal === undefined && names.length === 0) refusal = "unreadable";
  if (refusal !== undefined) {
    for (const file of open) file.terminate();
    return { ok: false, reason: refusal };
  }
  const parts = new Map<string, Uint8Array>();
  for (const [name, kept] of chunks)
    parts.set(name, joined(kept.list, kept.size));
  return { ok: true, names, parts };
}
