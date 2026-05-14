import type { SessionEvent } from './types.js';

export class EventEmitter {
  private listeners: Set<(event: SessionEvent) => void> = new Set();

  on(handler: (event: SessionEvent) => void): () => void {
    this.listeners.add(handler);
    return () => {
      this.listeners.delete(handler);
    };
  }

  emit(event: SessionEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Don't let subscriber errors break the emitter
      }
    }
  }

  removeAll(): void {
    this.listeners.clear();
  }
}
