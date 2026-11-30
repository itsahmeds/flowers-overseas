/**
 * The photographs a render shows (spec 012b §2.2, §2.7, AC-23; spec 006 §2.5; TASK-524).
 *
 * Every view that picks a product's photo (the card's `photoFor()`, the PDP's gallery and so its
 * schema `image`) awaits `catalogPhotos()` and picks from the manifest it answers. The same manifest
 * is installed as the one in force (`setMediaManifest()`), because `MediaAsset`, the provenance
 * note and the loader resolve synchronously against it: the card's choice and the `<img>` it
 * renders therefore read one source.
 *
 * In the database source a render reads the uploads once (the request's read scope) and installs
 * what it read, so a page regenerated after an admin photo change shows the change; renders in one
 * process all install the same rows, so a concurrent render sees an equal manifest. In the static
 * source the provider answers the manifest already in force and nothing is installed.
 */
import {
  type MediaManifest,
  getMediaManifest,
  setMediaManifest,
} from "@/modules/ui";

import { mediaProvider } from "./providers";

/** This render's photographs, installed as the manifest in force. */
export async function catalogPhotos(): Promise<MediaManifest> {
  const photos = await mediaProvider().photos();
  if (photos !== getMediaManifest()) setMediaManifest(photos);
  return photos;
}
