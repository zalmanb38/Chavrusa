import chabadFile from "@/content/library/chabad-structures.json";
import proposedFile from "@/content/library/proposed-structures.json";
import approvalsFile from "@/content/library/structure-approvals.json";
import structuresFile from "@/content/library/structures.json";
import { activeStructures } from "./structuredata";

/** The reference tables in use: the verified ones, plus any proposal the release owner has approved (none by default). */
export const LIVE = activeStructures(structuresFile as { works: Record<string, unknown> }, chabadFile as { works: Record<string, unknown> }, proposedFile, approvalsFile);
