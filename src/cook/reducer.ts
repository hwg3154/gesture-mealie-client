export type Toast = { ref: string; name: string };

export type CookState = {
  stepIndex: number;
  completedStepIds: string[];
  checkedIngredientRefs: string[];
  toast: Toast | null;
};

export type IngredientChoice = { ref: string; name: string; header: boolean };

export type CookAction =
  | { type: "hydrate"; state: CookState }
  | { type: "next"; count: number }
  | { type: "prev" }
  | { type: "goto"; index: number; count: number }
  | { type: "toggle-step"; id: string }
  | { type: "mark-done"; id: string }
  | { type: "toggle-ingredient"; ref: string }
  | { type: "check-next"; ingredients: IngredientChoice[] }
  | { type: "undo-check" }
  | { type: "dismiss-toast" }
  | { type: "clear" };

export const emptyCook: CookState = {
  stepIndex: 0,
  completedStepIds: [],
  checkedIngredientRefs: [],
  toast: null,
};

export function cookReducer(state: CookState, action: CookAction): CookState {
  switch (action.type) {
    case "hydrate":
      return action.state;
    case "clear":
      return emptyCook;
    case "next":
      if (state.stepIndex >= action.count - 1) return state;
      return { ...state, stepIndex: state.stepIndex + 1 };
    case "prev":
      if (state.stepIndex <= 0) return state;
      return { ...state, stepIndex: state.stepIndex - 1 };
    case "goto": {
      if (action.index < 0 || action.index >= action.count || action.index === state.stepIndex) return state;
      return { ...state, stepIndex: action.index };
    }
    case "toggle-step": {
      const has = state.completedStepIds.includes(action.id);
      return {
        ...state,
        completedStepIds: has
          ? state.completedStepIds.filter((id) => id !== action.id)
          : [...state.completedStepIds, action.id],
      };
    }
    case "mark-done":
      if (state.completedStepIds.includes(action.id)) return state;
      return { ...state, completedStepIds: [...state.completedStepIds, action.id] };
    case "toggle-ingredient": {
      const has = state.checkedIngredientRefs.includes(action.ref);
      return {
        ...state,
        checkedIngredientRefs: has
          ? state.checkedIngredientRefs.filter((id) => id !== action.ref)
          : [...state.checkedIngredientRefs, action.ref],
      };
    }
    case "check-next": {
      const next = action.ingredients.find((item) => !item.header && item.ref && !state.checkedIngredientRefs.includes(item.ref));
      if (!next) return state;
      return {
        ...state,
        checkedIngredientRefs: [...state.checkedIngredientRefs, next.ref],
        toast: { ref: next.ref, name: next.name },
      };
    }
    case "undo-check":
      if (!state.toast) return state;
      return {
        ...state,
        checkedIngredientRefs: state.checkedIngredientRefs.filter((id) => id !== state.toast?.ref),
        toast: null,
      };
    case "dismiss-toast":
      return state.toast ? { ...state, toast: null } : state;
    default:
      return state;
  }
}
