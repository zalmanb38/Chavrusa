import file from "@/content/library/bavli-perakim.json";
import type { PerakimTable } from "./perakim";

/** The verified Bavli Perek → Daf table (see perakim.ts). */
export const PERAKIM = file as unknown as PerakimTable;
