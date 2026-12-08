import { errorMonitor, EventEmitter } from 'node:events';

/* Declared here: @types/node 22 does not export EventEmitterOptions from node:events */
export interface AsyncEventEmitterOptions {
  /** Routes the rejection of an async listener called by `emit` to the `error` event */
  captureRejections?: boolean;
}

type AnyRest = [...args: any[]];
type AnyListener = (...args: any[]) => unknown;

/**
 * The shape of an event map: each key is an event name, its value the listener's arguments as a
 * tuple (`[id: number]`) or the listener's function type.
 */
export type EventMap<T> = Record<keyof T, AnyRest | AnyListener>;

/**
 * Events every `AsyncEventEmitter` accepts, whether or not its event map declares them. An event
 * map that declares one of them overrides it.
 */
export interface BuiltInEvents {
  error: [error: unknown, ...args: any[]];
  [errorMonitor]: [error: unknown, ...args: any[]];
  'listener-error': [
    error: unknown,
    eventName: string | symbol,
    listener: AnyListener,
  ];
  newListener: [eventName: string | symbol, listener: AnyListener];
  removeListener: [eventName: string | symbol, listener: AnyListener];
}

/**
 * Whether `T` is an event map that names events. `never` (the default) and `{}` are not: an
 * emitter without one accepts any event name and any arguments.
 */
type IsTyped<T> = [T] extends [never] ? false : {} extends T ? false : true;

type ArgsOf<V> = V extends (...args: infer P) => any
  ? P
  : V extends any[]
    ? V
    : never;

/** The event names an emitter with event map `T` accepts. */
export type EventName<T> =
  IsTyped<T> extends true
    ? (keyof T | keyof BuiltInEvents) & (string | symbol)
    : string | symbol;

/** The arguments of event `K` in event map `T`. */
export type EventArgs<T, K> =
  IsTyped<T> extends true
    ? K extends keyof T
      ? ArgsOf<T[K]>
      : K extends keyof BuiltInEvents
        ? BuiltInEvents[K]
        : never
    : AnyRest;

/** A listener of event `K` in event map `T`. It may return a promise; its value is ignored. */
export type EventListener<T, K> = (...args: EventArgs<T, K>) => unknown;

/**
 * An `EventEmitter` with emit methods that wait for async listeners, in parallel or one by one.
 *
 * Pass an event map to check event names and listener arguments:
 *
 * ```ts
 * interface Events {
 *   save: [doc: Doc];
 *   close: [];
 * }
 * const events = new AsyncEventEmitter<Events>();
 * ```
 */
export class AsyncEventEmitter<T extends EventMap<T> | never = never> {
  declare static readonly errorMonitor: typeof EventEmitter.errorMonitor;
  declare static readonly captureRejectionSymbol: typeof EventEmitter.captureRejectionSymbol;
  declare static captureRejections: typeof EventEmitter.captureRejections;
  declare static defaultMaxListeners: typeof EventEmitter.defaultMaxListeners;
  declare static readonly once: typeof EventEmitter.once;
  declare static readonly on: typeof EventEmitter.on;
  declare static readonly getEventListeners: typeof EventEmitter.getEventListeners;
  declare static readonly getMaxListeners: typeof EventEmitter.getMaxListeners;
  declare static readonly setMaxListeners: typeof EventEmitter.setMaxListeners;
  declare static readonly addAbortListener: typeof EventEmitter.addAbortListener;

  /** @param options The `EventEmitter` options, such as `captureRejections` */
  constructor(options?: AsyncEventEmitterOptions) {
    EventEmitter.call(this as any, options);
  }

  /**
   * Calls each listener of `event` synchronously, like `EventEmitter.emit`. One difference: an
   * `error` event with no `error` listener returns `false` instead of throwing the error.
   * `events.errorMonitor` listeners still see it.
   * @returns `true` when the event had listeners, `false` otherwise
   */
  emit<K extends EventName<T>>(event: K, ...args: EventArgs<T, K>): boolean {
    if (
      (event as string | symbol) === 'error' &&
      !EventEmitter.prototype.listenerCount.call(this, 'error')
    ) {
      EventEmitter.prototype.emit.call(this, errorMonitor, ...args);
      return false;
    }
    return EventEmitter.prototype.emit.call(this, event, ...args);
  }

  /**
   * Calls each listener of `event` synchronously, in the order they were added, and never throws.
   * The error of a failing listener, and the rejection of an async listener, is emitted as a
   * `listener-error` event and the next listener runs. Async listeners are not waited for.
   * @returns `true` when the event had listeners, `false` otherwise
   */
  emitSafe<K extends EventName<T>>(
    event: K,
    ...args: EventArgs<T, K>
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
   * Starts every listener of `event`, in the order they were added, and waits for all of them.
   * Rejects with the first error a listener throws, after every listener has started.
   * @returns `true` when the event had listeners, `false` otherwise
   */
  async emitAsync<K extends EventName<T>>(
    event: K,
    ...args: EventArgs<T, K>
  ): Promise<boolean> {
    const listeners = listenersOf(this, event);
    if (!listeners.length) return false;
    await Promise.all(
      listeners.map(listener => callAsync(this, listener, args)),
    );
    return true;
  }

  /**
   * Starts every listener of `event`, in the order they were added, and waits for all of them.
   * Never rejects: the error of each failing listener is emitted as a `listener-error` event.
   * @returns `true` when the event had listeners, `false` otherwise
   */
  async emitAsyncSafe<K extends EventName<T>>(
    event: K,
    ...args: EventArgs<T, K>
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
   * Calls the listeners of `event` one by one, in the order they were added, each after the
   * previous one has finished. Rejects with the error of a failing listener; the listeners after
   * it are not called.
   * @returns `true` when the event had listeners, `false` otherwise
   */
  async emitAsyncSerial<K extends EventName<T>>(
    event: K,
    ...args: EventArgs<T, K>
  ): Promise<boolean> {
    const listeners = listenersOf(this, event);
    if (!listeners.length) return false;
    for (const listener of listeners) {
      await listener.apply(this, args);
    }
    return true;
  }

  /**
   * Calls the listeners of `event` one by one, in the order they were added, each after the
   * previous one has finished. Never rejects: the error of a failing listener is emitted as a
   * `listener-error` event and the next listener runs.
   * @returns `true` when the event had listeners, `false` otherwise
   */
  async emitAsyncSerialSafe<K extends EventName<T>>(
    event: K,
    ...args: EventArgs<T, K>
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

/* An interface merged onto the class gives it EventEmitter's methods with typed event names,
 * while the prototype chain gives it their implementation, statics included. */
Object.setPrototypeOf(AsyncEventEmitter.prototype, EventEmitter.prototype);
Object.setPrototypeOf(AsyncEventEmitter, EventEmitter);

type OverriddenMethods =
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
  | 'setMaxListeners';

export interface AsyncEventEmitter<
  T extends EventMap<T> | never = never,
> extends Omit<EventEmitter, OverriddenMethods> {
  addListener<K extends EventName<T>>(
    event: K,
    listener: EventListener<T, K>,
  ): this;

  on<K extends EventName<T>>(event: K, listener: EventListener<T, K>): this;

  once<K extends EventName<T>>(event: K, listener: EventListener<T, K>): this;

  prependListener<K extends EventName<T>>(
    event: K,
    listener: EventListener<T, K>,
  ): this;

  prependOnceListener<K extends EventName<T>>(
    event: K,
    listener: EventListener<T, K>,
  ): this;

  removeListener<K extends EventName<T>>(
    event: K,
    listener: EventListener<T, K>,
  ): this;

  off<K extends EventName<T>>(event: K, listener: EventListener<T, K>): this;

  removeAllListeners(event?: EventName<T>): this;

  eventNames(): EventName<T>[];

  listenerCount<K extends EventName<T>>(
    event: K,
    listener?: EventListener<T, K>,
  ): number;

  listeners<K extends EventName<T>>(event: K): EventListener<T, K>[];

  rawListeners<K extends EventName<T>>(event: K): EventListener<T, K>[];

  getMaxListeners(): number;

  setMaxListeners(n: number): this;
}

const LISTENER_ERROR = 'listener-error';

/**
 * Emits `listener-error` for a listener that failed in one of the Safe methods, with the listener
 * the caller added (not its `once` wrapper).
 */
function reportListenerError(
  emitter: object,
  error: unknown,
  event: string | symbol,
  listener: AnyListener,
): void {
  /* A failing listener-error listener is not reported again: that could loop forever */
  if (event === LISTENER_ERROR) return;
  try {
    EventEmitter.prototype.emit.call(
      emitter,
      LISTENER_ERROR,
      error,
      event,
      (listener as { listener?: AnyListener }).listener ?? listener,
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
function listenersOf(emitter: object, event: string | symbol): AnyListener[] {
  return EventEmitter.prototype.rawListeners.call(
    emitter,
    event,
  ) as AnyListener[];
}

/**
 * Calls a listener the way `emit` does (with the emitter as `this`) and always returns a promise.
 * A listener that throws before it returns gives a rejected promise instead of an exception, so
 * the caller has started every listener before it waits for any of them.
 */
function callAsync(
  emitter: object,
  listener: AnyListener,
  args: any[],
): Promise<unknown> {
  try {
    return Promise.resolve(listener.apply(emitter, args));
  } catch (err) {
    return Promise.reject(err);
  }
}
