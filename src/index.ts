import { errorMonitor, EventEmitter } from 'node:events';

export type EventMap<T> = Record<keyof T, AnyRest | Listener>;
type AnyRest = [...args: any[]];
/* Kept here rather than imported from ts-gems: the published typings must not import a package
 * the consumer does not install. */
type IfNever<T, Y, N> = [T] extends [never] ? Y : N;
type StrictOmit<T, K extends keyof T> = Pick<T, Exclude<keyof T, K>>;
type Listener<P extends any[] = any[]> = (...args: P) => any;
type IfEventMap<T extends EventMap<T> | never, True, False> = IfNever<
  T,
  False,
  {} extends T ? False : True
>;
type EventNames<
  T extends EventMap<T> | never,
  K extends keyof T | string | symbol,
> = IfEventMap<
  T,
  K | (keyof T & (string | symbol)) | keyof EventEmitterEventMap,
  string | symbol
>;
type ParametersOf<
  T extends EventMap<T> | never,
  K extends keyof T | string | symbol,
> = IfEventMap<
  T,
  K extends keyof T
    ? AnyRest // todo, Refactor in next typescript versions. IfFunction<T[K], T[K], AnyRest>
    : AnyRest,
  AnyRest
>;
type ListenerOf<
  T extends EventMap<T> | never,
  K extends string | symbol,
> = IfEventMap<
  T,
  K extends keyof T
    ? Listener // todo, Refactor in next typescript versions. IfFunction<T[K], Listener, T[K]>
    : Listener,
  Listener
>;

interface EventEmitterEventMap {
  newListener: [eventName: string | symbol, listener: Listener];
  removeListener: [eventName: string | symbol, listener: Listener];
}

export class AsyncEventEmitter<T extends EventMap<T> | never = never> {
  constructor() {
    EventEmitter.call(this as any);
  }

  /**
   * Calls each listener of `event` synchronously, like `EventEmitter.emit`. One difference: an
   * `error` event with no `error` listener returns `false` instead of throwing the error.
   * `events.errorMonitor` listeners still see it.
   * @returns `true` when the event had listeners, `false` otherwise
   */
  emit<K extends string | symbol>(
    event: EventNames<T, K>,
    ...args: ParametersOf<T, K>
  ): boolean {
    if (
      event === 'error' &&
      !EventEmitter.prototype.listenerCount.call(this, 'error')
    ) {
      EventEmitter.prototype.emit.call(this, errorMonitor, ...args);
      return false;
    }
    return EventEmitter.prototype.emit.call(this, event, ...args);
  }

  emitSafe<K extends string | symbol>(
    event: EventNames<T, K>,
    ...args: ParametersOf<T, K>
  ): boolean {
    const listeners = listenersOf(this, event);
    if (!listeners.length) return false;
    for (const listener of listeners) {
      try {
        const result = listener.apply(this, args);
        if (isPromiseLike(result)) {
          result.then(undefined, err =>
            reportListenerError(this, err, event, listener),
          );
        }
      } catch (err) {
        reportListenerError(this, err, event, listener);
      }
    }
    return true;
  }

  /**
   * Asynchronously calls each of the listeners registered for the event named `eventName`,
   * in the order they were registered, passing the supplied arguments to each.
   * @param event
   * @param args
   */
  async emitAsync<K extends string | symbol>(
    event: EventNames<T, K>,
    ...args: ParametersOf<T, K>
  ): Promise<boolean> {
    const listeners = listenersOf(this, event);
    if (!listeners.length) return false;
    await Promise.all(
      listeners.map(listener => callAsync(this, listener, args)),
    );
    return true;
  }

  /**
   * Asynchronously calls each of the listeners registered for the event named `eventName`,
   * in the order they were registered, passing the supplied arguments to each.
   * @param event
   * @param args
   */
  async emitAsyncSafe<K extends string | symbol>(
    event: EventNames<T, K>,
    ...args: ParametersOf<T, K>
  ): Promise<boolean> {
    const listeners = listenersOf(this, event);
    if (!listeners.length) return false;
    const results = await Promise.allSettled(
      listeners.map(listener => callAsync(this, listener, args)),
    );
    results.forEach((result, i) => {
      if (result.status === 'rejected') {
        reportListenerError(this, result.reason, event, listeners[i]);
      }
    });
    return true;
  }

  /**
   * In a serial order, asynchronously calls each of the listeners registered for the event named `eventName`,
   * in the order they were registered, passing the supplied arguments to each.
   * @param event
   * @param args
   */
  async emitAsyncSerial<K extends string | symbol>(
    event: EventNames<T, K>,
    ...args: ParametersOf<T, K>
  ): Promise<boolean> {
    const listeners = listenersOf(this, event);
    if (!listeners.length) return false;
    for (const listener of listeners) {
      await listener.apply(this, args);
    }
    return true;
  }

  /**
   * In a serial order, asynchronously calls each of the listeners registered for the event named `eventName`,
   * in the order they were registered, passing the supplied arguments to each.
   * @param event
   * @param args
   */
  async emitAsyncSerialSafe<K extends string | symbol>(
    event: EventNames<T, K>,
    ...args: ParametersOf<T, K>
  ): Promise<boolean> {
    const listeners = listenersOf(this, event);
    if (!listeners.length) return false;
    for (const listener of listeners) {
      try {
        await listener.apply(this, args);
      } catch (err) {
        reportListenerError(this, err, event, listener);
      }
    }
    return true;
  }
}

Object.setPrototypeOf(AsyncEventEmitter.prototype, EventEmitter.prototype);

const LISTENER_ERROR = 'listener-error';

/**
 * Emits `listener-error` for a listener that failed in one of the Safe methods, with the listener
 * the caller added (not its `once` wrapper).
 */
function reportListenerError(
  emitter: object,
  error: unknown,
  event: string | symbol,
  listener: Listener,
): void {
  /* A failing listener-error listener is not reported again: that could loop forever */
  if (event === LISTENER_ERROR) return;
  try {
    EventEmitter.prototype.emit.call(
      emitter,
      LISTENER_ERROR,
      error,
      event,
      (listener as { listener?: Listener }).listener ?? listener,
    );
  } catch {
    /* A listener-error listener that throws must not make a Safe method throw */
  }
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof (value as PromiseLike<unknown> | undefined)?.then === 'function'
  );
}

/** The listeners of `event`, `once` wrappers included, untyped for the emit methods' own use. */
function listenersOf(emitter: object, event: string | symbol): Listener[] {
  return EventEmitter.prototype.rawListeners.call(emitter, event) as Listener[];
}

/**
 * Calls a listener the way `emit` does (with the emitter as `this`) and always returns a promise.
 * A listener that throws before it returns gives a rejected promise instead of an exception, so
 * the caller has started every listener before it waits for any of them.
 */
function callAsync(
  emitter: object,
  listener: Listener,
  args: any[],
): Promise<unknown> {
  try {
    return Promise.resolve(listener.apply(emitter, args));
  } catch (err) {
    return Promise.reject(err);
  }
}

export interface AsyncEventEmitter<
  T extends EventMap<T> | never = never,
> extends StrictOmit<
  EventEmitter,
  | 'addListener'
  | 'prependListener'
  | 'prependOnceListener'
  | 'removeListener'
  | 'removeAllListeners'
  | 'once'
  | 'on'
  | 'off'
  | 'emit'
  | 'eventNames'
  | 'listenerCount'
  | 'listeners'
  | 'rawListeners'
  | 'getMaxListeners'
  | 'setMaxListeners'
> {
  addListener<U extends string | symbol>(
    event: U,
    listener: ListenerOf<T, U>,
  ): this;

  prependListener<U extends string | symbol>(
    event: U,
    listener: ListenerOf<T, U>,
  ): this;

  prependOnceListener<U extends string | symbol>(
    event: U,
    listener: ListenerOf<T, U>,
  ): this;

  removeListener<U extends string | symbol>(
    event: U,
    listener: ListenerOf<T, U>,
  ): this;

  removeAllListeners(event?: keyof T): this;

  once<U extends string | symbol>(event: U, listener: ListenerOf<T, U>): this;

  on<U extends string | symbol>(event: U, listener: ListenerOf<T, U>): this;

  off<U extends string | symbol>(event: U, listener: ListenerOf<T, U>): this;

  eventNames<U extends string | symbol>(): U[];

  listenerCount(type: keyof T): number;

  listeners<U extends string | symbol>(type: U): ListenerOf<T, U>[];

  rawListeners<U extends string | symbol>(type: U): ListenerOf<T, U>[];

  getMaxListeners(): number;

  setMaxListeners(n: number): this;
}
