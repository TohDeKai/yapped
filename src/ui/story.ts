// Story state, kept apart from the DOM so it can be tested: which slides are
// visible or hidden, where we are, and the end screen after the last slide.

interface Item {
  id: string;
}

const ALWAYS_SHOWN = new Set(['intro', 'finale']);

export class Story<T extends Item> {
  private hiddenIds = new Set<string>();
  /** Position in `visible`; equal to visible.length means the end screen. */
  index = 0;

  constructor(private readonly all: T[]) {}

  get visible(): T[] {
    return this.all.filter((s) => !this.hiddenIds.has(s.id));
  }

  get hidden(): T[] {
    return this.all.filter((s) => this.hiddenIds.has(s.id));
  }

  get atEnd(): boolean {
    return this.index >= this.visible.length;
  }

  get current(): T | null {
    return this.atEnd ? null : this.visible[this.index];
  }

  goTo(i: number) {
    this.index = Math.max(0, Math.min(i, this.visible.length));
  }

  next() {
    this.goTo(this.index + 1);
  }

  prev() {
    this.goTo(this.index - 1);
  }

  restart() {
    this.index = 0;
  }

  canHide(id: string): boolean {
    return !ALWAYS_SHOWN.has(id);
  }

  hide(id: string) {
    if (!this.canHide(id)) return;
    this.hiddenIds.add(id);
    this.goTo(this.index); // the next slide slides into this position
  }

  unhide(id: string) {
    this.hiddenIds.delete(id);
  }
}
