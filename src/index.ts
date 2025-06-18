import { EventEmitter } from 'events';
import promisify from 'putil-promisify';

export type DefaultEventMap = [never];
export type EventMap<T> = Record<keyof T, any[]> | DefaultEventMap;
type Key<K, T> = T extends DefaultEventMap ? string | symbol : K | keyof T;
type AnyRest = [...args: any[]];
type Args<K, T> = T extends DefaultEventMap
  ? AnyRest
  : K extends keyof T
    ? T[K]
    : never;

export class AsyncEventEmitter<
  T extends EventMap<T> = DefaultEventMap,
> extends EventEmitter<T> {
  constructor() {
    super();
    /** Prevents throwing error while emitting error event */
    this.on('error' as any, (() => undefined) as any);
  }

  /**
   * Asynchronously calls each of the listeners registered for the event named `eventName`,
   * in the order they were registered, passing the supplied arguments to each.
   * @param event
   * @param args
   */
  async emitAsync<K>(event: Key<K, T>, ...args: Args<K, T>): Promise<boolean> {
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
   * In a serial order, asynchronously calls each of the listeners registered for the event named `eventName`,
   * in the order they were registered, passing the supplied arguments to each.
   * @param event
   * @param args
   */
  async emitAsyncSerial<K>(
    event: Key<K, T>,
    ...args: Args<K, T>
  ): Promise<boolean> {
    const listeners = this.rawListeners(event);
    if (!listeners.length) return false;
    for (const listener of listeners) {
      if (await listener(...args)) break;
    }
    return true;
  }
}
