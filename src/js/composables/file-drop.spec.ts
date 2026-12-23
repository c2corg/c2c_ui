// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { useFileDrop } from './file-drop';

const dragEvent = (types: string[], files: File[] = []) =>
  ({
    preventDefault: vi.fn(),
    dataTransfer: { types, files, dropEffect: 'none' },
  }) as unknown as DragEvent;

describe('useFileDrop', () => {
  it('says files are dragged over, until they leave all the children they entered, and gives the files dropped', () => {
    const onFiles = vi.fn();
    const { dragging, listeners } = useFileDrop(onFiles);
    const file = new File(['<gpx />'], 'track.gpx');

    listeners.dragenter(dragEvent(['Files']));
    // over a child
    listeners.dragenter(dragEvent(['Files']));
    listeners.dragleave(dragEvent(['Files']));
    expect(dragging.value).toBe(true);
    listeners.dragleave(dragEvent(['Files']));
    expect(dragging.value).toBe(false);

    const over = dragEvent(['Files']);
    listeners.dragover(over);
    expect(over.preventDefault).toHaveBeenCalled();
    expect(over.dataTransfer!.dropEffect).toBe('copy');

    listeners.dragenter(dragEvent(['Files']));
    const drop = dragEvent(['Files'], [file]);
    listeners.drop(drop);
    expect(drop.preventDefault).toHaveBeenCalled();
    expect(dragging.value).toBe(false);
    expect(onFiles).toHaveBeenCalledWith([file]);
  });

  it('lets the drags of something else than files go, and all of them while disabled', () => {
    const onFiles = vi.fn();
    let enabled = true;
    const { dragging, listeners } = useFileDrop(onFiles, () => enabled);

    const text = dragEvent(['text/plain']);
    listeners.dragover(text);
    listeners.drop(text);
    expect(text.preventDefault).not.toHaveBeenCalled();

    enabled = false;
    const files = dragEvent(['Files'], [new File([''], 'track.gpx')]);
    listeners.dragenter(files);
    listeners.drop(files);
    expect(files.preventDefault).not.toHaveBeenCalled();
    expect(dragging.value).toBe(false);
    expect(onFiles).not.toHaveBeenCalled();
  });
});
