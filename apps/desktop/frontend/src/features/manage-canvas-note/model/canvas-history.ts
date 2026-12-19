import { cloneCanvasElements, type CanvasElement } from "@/entities/note";

const MAX_HISTORY_ENTRIES = 80;

const elementsEqual = (left: readonly CanvasElement[], right: readonly CanvasElement[]): boolean => {
	if (left.length !== right.length) return false;
	return JSON.stringify(left) === JSON.stringify(right);
};

export class CanvasHistory {
	private stack: CanvasElement[][] = [[]];
	private index = 0;

	reset(elements: readonly CanvasElement[]): void {
		this.stack = [cloneCanvasElements(elements)];
		this.index = 0;
	}

	syncExternal(elements: readonly CanvasElement[]): void {
		const current = this.stack[this.index] ?? [];
		if (elementsEqual(current, elements)) return;
		this.stack = this.stack.slice(0, this.index + 1);
		this.stack[this.index] = cloneCanvasElements(elements);
	}

	push(elements: readonly CanvasElement[]): void {
		const current = this.stack[this.index];
		if (current && elementsEqual(current, elements)) return;
		const sliced = this.stack.slice(0, this.index + 1);
		sliced.push(cloneCanvasElements(elements));
		if (sliced.length > MAX_HISTORY_ENTRIES) {
			sliced.shift();
		}
		this.stack = sliced;
		this.index = this.stack.length - 1;
	}

	undo(): CanvasElement[] | null {
		if (!this.canUndo()) return null;
		this.index -= 1;
		return cloneCanvasElements(this.stack[this.index] ?? []);
	}

	redo(): CanvasElement[] | null {
		if (!this.canRedo()) return null;
		this.index += 1;
		return cloneCanvasElements(this.stack[this.index] ?? []);
	}

	canUndo(): boolean {
		return this.index > 0;
	}

	canRedo(): boolean {
		return this.index < this.stack.length - 1;
	}
}
