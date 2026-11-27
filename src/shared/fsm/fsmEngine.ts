export type State = string;
export type Transition = string;
export type FsmDefinition = { states: State[]; transitions: Record<State, Partial<Record<Transition, State>>> };

export function canTransition(def: FsmDefinition, from: State, t: Transition) {
  return Boolean(def.transitions[from]?.[t]);
}
