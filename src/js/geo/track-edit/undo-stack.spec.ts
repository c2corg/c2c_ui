// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { createUndoStack, MAX_UNDO } from './undo-stack';

describe('createUndoStack', () => {
  it('has nothing to undo nor redo at first', () => {
    const stack = createUndoStack<number>();

    expect(stack.canUndo).toBe(false);
    expect(stack.canRedo).toBe(false);
    expect(stack.undo(1)).toBeNull();
    expect(stack.redo(1)).toBeNull();
  });

  it('undoes and redoes, keeping the current state to come back to', () => {
    const stack = createUndoStack<number>();
    stack.push(1);
    stack.push(2);

    expect(stack.canUndo).toBe(true);
    expect(stack.undo(3)).toBe(2);
    expect(stack.undo(2)).toBe(1);
    expect(stack.undo(1)).toBeNull();
    expect(stack.canRedo).toBe(true);
    expect(stack.redo(1)).toBe(2);
    expect(stack.redo(2)).toBe(3);
    expect(stack.redo(3)).toBeNull();
    expect(stack.canUndo).toBe(true);
  });

  it('forgets what could be redone on a new change', () => {
    const stack = createUndoStack<number>();
    stack.push(1);
    stack.undo(2);
    expect(stack.canRedo).toBe(true);

    stack.push(5);

    expect(stack.canRedo).toBe(false);
  });

  it('keeps the last 50 states', () => {
    const stack = createUndoStack<number>();
    for (let i = 0; i < MAX_UNDO + 10; i++) stack.push(i);

    const undone: number[] = [];
    let state = stack.undo(-1);
    while (state !== null) {
      undone.push(state);
      state = stack.undo(state);
    }

    expect(MAX_UNDO).toBe(50);
    expect(undone).toHaveLength(50);
    expect(undone[0]).toBe(59);
    expect(undone[49]).toBe(10);
  });

  it('keeps at most max redo states too', () => {
    const stack = createUndoStack<number>(2);
    stack.push(1);
    stack.push(2);
    stack.undo(3);
    stack.undo(2);

    expect(stack.redo(1)).toBe(2);
    expect(stack.redo(2)).toBe(3);
    expect(stack.redo(3)).toBeNull();
  });

  it('clears both histories', () => {
    const stack = createUndoStack<number>();
    stack.push(1);
    stack.push(2);
    stack.undo(3);

    stack.clear();

    expect(stack.canUndo).toBe(false);
    expect(stack.canRedo).toBe(false);
  });
});
