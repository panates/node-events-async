import { EventEmitter } from 'events';
import promisify from 'putil-promisify';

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
    /** Prevents throwing error while emitting error event */
    this.on('error' as any, (() => undefined) as any);
  }

  emitSafe<K extends string | symbol>(
    event: EventNames<T, K>,
    ...args: ParametersOf<T, K>
  ): boolean {
    const listeners = this.rawListeners(event);
    if (!listeners.length) return false;
    for (const listener of listeners) {
      try {
        listener(...args);
      } catch (err) {
        this.emit('listener-error', err, event, listener);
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
    const listeners = this.rawListeners(event);
    if (!listeners.length) return false;
    const promises = listeners.reduce<Promise<void>[]>((a, fn) => {
      const x = fn(...args);
      if (promisify.isPromise(x)) a.push(x);
      return a;
    }, []);
    return Promise.all(promises).then(() => true);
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
    const listeners = this.rawListeners(event);
    if (!listeners.length) return false;
    const promises = listeners.reduce<Promise<void>[]>((a, fn) => {
      const x = fn(...args);
      if (promisify.isPromise(x)) a.push(x);
      return a;
    }, []);
    return Promise.allSettled(promises).then(() => true);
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
    const listeners = this.rawListeners(event);
    if (!listeners.length) return false;
    for (const listener of listeners) {
      if (await listener(...args)) break;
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
    const listeners = this.rawListeners(event);
    if (!listeners.length) return false;
    for (const listener of listeners) {
      try {
        if (await listener(...args)) break;
      } catch {
        //
      }
    }
    return true;
  }
}

Object.setPrototypeOf(AsyncEventEmitter.prototype, EventEmitter.prototype);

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

  emit<K extends string | symbol>(
    event: EventNames<T, K>,
    ...args: ParametersOf<T, K>
  ): boolean;

  eventNames<U extends string | symbol>(): U[];

  listenerCount(type: keyof T): number;

  listeners<U extends string | symbol>(type: U): ListenerOf<T, U>[];

  rawListeners<U extends string | symbol>(type: U): ListenerOf<T, U>[];

  getMaxListeners(): number;

  setMaxListeners(n: number): this;
}
