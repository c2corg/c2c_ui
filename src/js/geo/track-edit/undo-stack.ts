// The undo and redo history of an editor, ported from eslopemap (app/js/undo-stack.js): snapshots of its state,
// the last `max` ones. The snapshots are not copied: the editor never changes a state it gave, it makes a new one.

export const MAX_UNDO = 50;

export type UndoStack<S> = {
  /** Before a change: the state it changes, to come back to */
  push(state: S): void;
  /** The state to come back to, given the current one (kept to redo), or null when there is none */
  undo(current: S): S | null;
  /** The state undone last, given the current one (kept to undo again), or null */
  redo(current: S): S | null;
  clear(): void;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
};

export function createUndoStack<S>(max = MAX_UNDO): UndoStack<S> {
  const undoStack: S[] = [];
  const redoStack: S[] = [];

  const add = (stack: S[], state: S) => {
    stack.push(state);
    if (stack.length > max) stack.splice(0, stack.length - max);
  };

  return {
    push(state) {
      add(undoStack, state);
      redoStack.length = 0;
    },
    undo(current) {
      const state = undoStack.pop();
      if (state === undefined) return null;
      add(redoStack, current);
      return state;
    },
    redo(current) {
      const state = redoStack.pop();
      if (state === undefined) return null;
      add(undoStack, current);
      return state;
    },
    clear() {
      undoStack.length = 0;
      redoStack.length = 0;
    },
    get canUndo() {
      return undoStack.length > 0;
    },
    get canRedo() {
      return redoStack.length > 0;
    },
  };
}
