/* Type tests: `npm run compile` (tsc --noEmit) checks this file; mocha does not run it.
 * Each @ts-expect-error line must fail to compile, or tsc reports the directive as unused. */
import { errorMonitor, EventEmitter } from 'node:events';
import { AsyncEventEmitter, type EventMap } from '../src/index.js';

interface Events {
  save: [id: number, name: string];
  close: [];
  data: (chunk: Buffer) => void;
}

export async function typedEmitter() {
  const events = new AsyncEventEmitter<Events>();

  events.on('save', (id, name) => {
    const n: number = id;
    const s: string = name;
    return [n, s];
  });
  events.on('data', chunk => chunk.byteLength);
  events.once('close', async () => undefined);
  await events.emitAsync('save', 1, 'a');
  await events.emitAsyncSafe('close');
  await events.emitAsyncSerial('data', Buffer.from(''));
  events.emitSafe('save', 1, 'a');
  events.emit('close');

  // @ts-expect-error: wrong argument type
  await events.emitAsync('save', 'not a number', 'a');
  // @ts-expect-error: missing argument
  events.emit('save', 1);
  // @ts-expect-error: unknown event
  await events.emitAsync('unknown');
  // @ts-expect-error: unknown event
  events.on('unknown', () => undefined);
  // @ts-expect-error: listener argument of the wrong type
  events.on('save', (id: string) => id);

  /* A Promise's resolve on an event without arguments (MIGRATION-1-to-2.md) */
  await new Promise<void>(resolve => events.once('close', resolve));
  await new Promise(resolve => events.once('close', () => resolve(undefined)));
  // @ts-expect-error: resolve of an untyped Promise needs an argument 'close' does not give
  await new Promise(resolve => events.once('close', resolve));

  /* The built-in events are always accepted */
  events.on('listener-error', (error, eventName, listener) => [
    error,
    eventName,
    listener,
  ]);
  events.on('error', error => error);
  events.on(errorMonitor, error => error);
  events.on('newListener', (eventName, listener) => [eventName, listener]);
  events.emit('error', new Error('failed'));

  const count: number = events.listenerCount('save', () => undefined);
  const names: (string | symbol)[] = events.eventNames();
  return [count, names];
}

export async function untypedEmitter() {
  const events = new AsyncEventEmitter();
  events.on('anything', (a: number, b: string) => [a, b]);
  await events.emitAsync('anything', 1, 'b', { more: true });
  events.emit(Symbol('event'));
  const emitter: EventEmitter = events;
  return emitter;
}

/* The pattern opra uses: a generic base class with `never` as the default event map */
class Adapter<T extends EventMap<T> = never> extends AsyncEventEmitter<T> {
  /* Inside a class whose event map is a type parameter, T is not known yet */
  async forward(error: Error) {
    this.emit('error', error);
    await this.emitAsyncSafe('error', error);
    this.on('listener-error', (...args) => args);
    // @ts-expect-error: a listener with named parameters needs `(...args)` here (migration notes)
    this.on('listener-error', (err: unknown) => err);
  }
}

interface AdapterEvents {
  request: [url: string];
}

interface HttpAdapterEvents extends AdapterEvents {
  response: [status: number];
}

class HttpAdapter extends Adapter<HttpAdapterEvents> {}

export async function subclassPatterns() {
  const untyped = new Adapter();
  await untyped.emitAsync('whatever', 1, 2, 3);

  const http = new HttpAdapter();
  http.on('request', url => url.toUpperCase());
  await http.emitAsync('response', 200);
  // @ts-expect-error: an inherited event with the wrong argument type
  await http.emitAsync('request', 200);
}

export function staticsAndOptions() {
  const withOptions = new AsyncEventEmitter({ captureRejections: true });
  const once: typeof EventEmitter.once = AsyncEventEmitter.once;
  const monitor: typeof errorMonitor = AsyncEventEmitter.errorMonitor;
  return [withOptions, once, monitor];
}
