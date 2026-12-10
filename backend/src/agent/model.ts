import type { modelTools } from "../tools/schema.ts";

export interface Conversation { instructions: string; input: Record<string, unknown>[] }
export interface ModelCall { id: string; name: string; arguments: unknown }
export type ModelTurn =
  | { output: Record<string, unknown>[]; toolCalls: ModelCall[] }
  | { output: Record<string, unknown>[]; text: string };

export interface AgentModel {
  identity: { provider: string; model: string };
  next(conversation: Conversation, tools: typeof modelTools, signal: AbortSignal): Promise<ModelTurn>;
}

export type ScriptStep = (turn: number, previous: unknown[]) => { name: string; arguments: unknown }[] | string;

export class ScriptedModel implements AgentModel {
  identity = { provider: "Census", model: "scripted" };
  private step: ScriptStep;

  constructor(step: ScriptStep) {
    this.step = step;
  }

  async next({ input }: Conversation): Promise<ModelTurn> {
    const previous = input.filter(item => item.type === "function_call_output")
      .map(item => typeof item.output === "string" ? JSON.parse(item.output) : null);
    const result = this.step(previous.length, previous);
    return typeof result === "string" ? { output: [], text: result } : {
      output: [],
      toolCalls: result.map((call, i) => ({ id: "script-" + previous.length + "-" + i, ...call })),
    };
  }
}
