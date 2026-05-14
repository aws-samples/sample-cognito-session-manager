import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from '../src/event-emitter.js';
import type { SessionEvent } from '../src/types.js';

describe('EventEmitter', () => {
  it('delivers events to subscribers', () => {
    const emitter = new EventEmitter();
    const handler = vi.fn();
    emitter.on(handler);

    const event: SessionEvent = { type: 'signedOut' };
    emitter.emit(event);

    expect(handler).toHaveBeenCalledWith(event);
  });

  it('supports multiple subscribers', () => {
    const emitter = new EventEmitter();
    const h1 = vi.fn();
    const h2 = vi.fn();
    emitter.on(h1);
    emitter.on(h2);

    emitter.emit({ type: 'signedOut' });

    expect(h1).toHaveBeenCalledOnce();
    expect(h2).toHaveBeenCalledOnce();
  });

  it('returns unsubscribe function', () => {
    const emitter = new EventEmitter();
    const handler = vi.fn();
    const unsub = emitter.on(handler);

    unsub();
    emitter.emit({ type: 'signedOut' });

    expect(handler).not.toHaveBeenCalled();
  });

  it('does not break when subscriber throws', () => {
    const emitter = new EventEmitter();
    const thrower = vi.fn(() => { throw new Error('oops'); });
    const handler = vi.fn();
    emitter.on(thrower);
    emitter.on(handler);

    emitter.emit({ type: 'signedOut' });

    expect(thrower).toHaveBeenCalled();
    expect(handler).toHaveBeenCalled();
  });

  it('removeAll clears all subscribers', () => {
    const emitter = new EventEmitter();
    const h1 = vi.fn();
    const h2 = vi.fn();
    emitter.on(h1);
    emitter.on(h2);

    emitter.removeAll();
    emitter.emit({ type: 'signedOut' });

    expect(h1).not.toHaveBeenCalled();
    expect(h2).not.toHaveBeenCalled();
  });

  it('does not deliver to same handler twice if added twice', () => {
    const emitter = new EventEmitter();
    const handler = vi.fn();
    emitter.on(handler);
    emitter.on(handler);

    emitter.emit({ type: 'signedOut' });

    // Set-based: same reference only stored once
    expect(handler).toHaveBeenCalledOnce();
  });
});
