/**
 * Transport-agnostic conversation state machine for WhatsApp interactive
 * messages and the kosher-phone SMS command set. INERT: nothing imports
 * this yet, no webhook calls it, nothing is sent.
 *
 * A channel adapter (WhatsApp webhook, SMS webhook) will:
 *   1. identify the member from the verified phone binding,
 *   2. parse the incoming text/button id into an `Input`,
 *   3. call `step(state, input)`,
 *   4. run the returned `effects` through the SAME server functions the
 *      website uses (suggestions query, send connect request, accept,
 *      propose/confirm session), then send the reply for `reply`.
 *
 * Replies are returned as message KEYS, not text: wording per language needs
 * Zalman's approval (AGENTS.md copy rule) and Meta template approval.
 */

export type State =
  | { name: "idle" }
  | { name: "browsing"; candidateIds: string[] } // 1-3 suggestions shown
  | { name: "confirm_request"; candidateId: string }
  | { name: "scheduling"; connectionId: string; slotIds: string[] }
  | { name: "stopped" };

export type Input =
  | { kind: "stop" }
  | { kind: "start" }
  | { kind: "help" }
  | { kind: "find" } // "LIST" / "Find a chavrusa" button
  | { kind: "choose"; index: number } // 1-based choice from a list
  | { kind: "yes" }
  | { kind: "no" }
  | { kind: "accept"; connectionId?: string }
  | { kind: "decline"; connectionId?: string }
  | { kind: "pick_slot"; index: number }
  | { kind: "unknown" };

export type Effect =
  | { type: "load_suggestions"; limit: 3 }
  | { type: "send_connect_request"; candidateId: string }
  | { type: "accept_request"; connectionId?: string }
  | { type: "decline_request_silently"; connectionId?: string } // never notify the requester
  | { type: "load_slots"; connectionId: string; limit: 3 }
  | { type: "confirm_slot"; connectionId: string; slotId: string }
  | { type: "opt_out_channel" }
  | { type: "opt_in_channel" };

export type ReplyKey =
  | "help"
  | "stopped"
  | "started"
  | "suggestions" // adapter fills with effect results
  | "confirm_request"
  | "request_sent"
  | "cancelled"
  | "slots"
  | "slot_confirmed"
  | "accepted"
  | "declined_ack"
  | "not_understood"
  | "send_start_to_resume";

export interface Step {
  state: State;
  effects: Effect[];
  reply: ReplyKey;
}

/** Context the adapter supplies: what is currently pending for this member. */
export interface Context {
  /** candidate ids returned by load_suggestions (set when state becomes browsing) */
  candidateIds?: string[];
  slotIds?: string[];
  connectionId?: string;
}

const say = (state: State, reply: ReplyKey, effects: Effect[] = []): Step => ({ state, effects, reply });

export function step(state: State, input: Input, ctx: Context = {}): Step {
  // Carrier/WhatsApp rules: STOP always works, from any state, first.
  if (input.kind === "stop") return say({ name: "stopped" }, "stopped", [{ type: "opt_out_channel" }]);
  if (state.name === "stopped") {
    return input.kind === "start"
      ? say({ name: "idle" }, "started", [{ type: "opt_in_channel" }])
      : say(state, "send_start_to_resume");
  }
  if (input.kind === "help") return say(state, "help");
  if (input.kind === "find") {
    return say({ name: "browsing", candidateIds: ctx.candidateIds ?? [] }, "suggestions", [
      { type: "load_suggestions", limit: 3 },
    ]);
  }
  if (input.kind === "accept") return say(state, "accepted", [{ type: "accept_request", connectionId: input.connectionId }]);
  if (input.kind === "decline") {
    return say(state, "declined_ack", [{ type: "decline_request_silently", connectionId: input.connectionId }]);
  }

  switch (state.name) {
    case "browsing":
      if (input.kind === "choose" && input.index >= 1 && input.index <= state.candidateIds.length) {
        return say({ name: "confirm_request", candidateId: state.candidateIds[input.index - 1] }, "confirm_request");
      }
      break;
    case "confirm_request":
      if (input.kind === "yes") {
        return say({ name: "idle" }, "request_sent", [{ type: "send_connect_request", candidateId: state.candidateId }]);
      }
      if (input.kind === "no") return say({ name: "idle" }, "cancelled");
      break;
    case "scheduling":
      if (input.kind === "pick_slot" && input.index >= 1 && input.index <= state.slotIds.length) {
        return say({ name: "idle" }, "slot_confirmed", [
          { type: "confirm_slot", connectionId: state.connectionId, slotId: state.slotIds[input.index - 1] },
        ]);
      }
      break;
    case "idle":
      break;
  }
  return say(state, "not_understood");
}

/** SMS command grammar for kosher/feature phones. Hebrew keywords included. */
export function parseSmsCommand(raw: string): Input {
  const text = raw.trim().toUpperCase().replace(/\s+/g, " ");
  const w = text.split(" ");
  const n = Number.parseInt(w[1] ?? "", 10);
  switch (w[0]) {
    case "STOP": case "STOPALL": case "UNSUBSCRIBE": case "CANCEL": case "END": case "QUIT": case "הפסק":
      return { kind: "stop" };
    case "START": case "UNSTOP": case "התחל":
      return { kind: "start" };
    case "HELP": case "INFO": case "עזרה":
      return { kind: "help" };
    case "LIST": case "FIND": case "חפש":
      return { kind: "find" };
    case "YES": case "Y": case "כן":
      return w[1] && Number.isInteger(n) ? { kind: "choose", index: n } : { kind: "yes" };
    case "NO": case "N": case "לא":
      return { kind: "no" };
    case "ACCEPT": case "קבל":
      return { kind: "accept" };
    case "DECLINE": case "דחה":
      return { kind: "decline" };
    case "TIME": case "זמן":
      return Number.isInteger(n) ? { kind: "pick_slot", index: n } : { kind: "unknown" };
    default:
      return /^[1-9]$/.test(text) ? { kind: "choose", index: Number(text) } : { kind: "unknown" };
  }
}
