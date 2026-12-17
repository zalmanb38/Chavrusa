import { libraryEnabled } from "../library/release";
import { availability } from "./config";

/** The page, menu link and disclosures exist only while the feature can answer. */
export function aiChavrusaOffered(): boolean {
  return availability(process.env).enabled && libraryEnabled();
}
