# node-events-async

Node.js `EventEmitter` with methods that wait for async listeners, in parallel or one by one.

[![NPM Version][npm-image]][npm-url]
[![NPM Downloads][downloads-image]][downloads-url]
[![CI Tests][ci-test-image]][ci-test-url]
[![Test Coverage][coveralls-image]][coveralls-url]

Upgrading from 1.x: see the
[migration notes](https://github.com/panates/node-events-async/blob/main/docs/MIGRATION-1-to-2.md).

## Installation

```bash
npm install node-events-async
```

The package is ESM only and needs Node.js 22 or later.

## Usage

`AsyncEventEmitter` is a drop-in `EventEmitter`: `on`, `once`, `off`, `emit`, the static helpers
such as `AsyncEventEmitter.once()` and the `captureRejections` option work as usual. It adds emit
methods that return a promise.

```ts
import { AsyncEventEmitter } from 'node-events-async';

const events = new AsyncEventEmitter();

events.on('save', async doc => {
  await writeToDatabase(doc);
});
events.on('save', async doc => {
  await updateSearchIndex(doc);
});

// Runs both listeners at the same time and waits for both
await events.emitAsync('save', { id: 1 });

// Runs the listeners one after another, in the order they were added
await events.emitAsyncSerial('save', { id: 1 });
```

### Typed events

Pass an event map to check event names and listener arguments. Each key is an event name and its
value the listener's arguments as a tuple (or the listener's function type):

```ts
interface Events {
  save: [doc: Doc];
  close: [];
}

const events = new AsyncEventEmitter<Events>();

events.on('save', doc => indexDocument(doc)); // doc is a Doc
await events.emitAsync('save', doc);
await events.emitAsync('save', 42); // type error: 42 is not a Doc
await events.emitAsync('saved', doc); // type error: unknown event
```

`error`, `listener-error`, `newListener`, `removeListener` and `events.errorMonitor` are accepted
without being declared. Without an event map, any event name and arguments are accepted.

### Errors

`emitAsync` and `emitAsyncSerial` reject with the first error a listener throws. The `Safe`
methods (`emitSafe`, `emitAsyncSafe`, `emitAsyncSerialSafe`) never throw or reject: they call every
listener and emit the error of each failing one as a `listener-error` event, with the event name and
the listener that failed:

```ts
events.on('listener-error', (error, eventName, listener) => {
  console.error(`A listener of "${String(eventName)}" failed`, error);
});

await events.emitAsyncSafe('save', doc); // a failing listener does not stop the others
events.emitSafe('change', value); // the synchronous version
```

`emitSafe` does not wait for async listeners, but it still reports their rejections as
`listener-error`. An error thrown by a `listener-error` listener itself is ignored.

## API

Every emit method returns `false` when the event has no listeners, and `true` otherwise.

| Method                                | Listeners run               | When a listener fails             |
| ------------------------------------- | --------------------------- | --------------------------------- |
| `emitSafe(event, ...args)`            | synchronously, in order     | emits `listener-error`, continues |
| `emitAsync(event, ...args)`           | all at once (`Promise.all`) | rejects                           |
| `emitAsyncSafe(event, ...args)`       | all at once                 | emits `listener-error`            |
| `emitAsyncSerial(event, ...args)`     | one by one, in order        | rejects                           |
| `emitAsyncSerialSafe(event, ...args)` | one by one, in order        | emits `listener-error`, continues |

Things to know:

- `emit('error', err)` with no `error` listener returns `false` instead of throwing, unlike
  `EventEmitter`. `events.errorMonitor` listeners still see the error.
- Listeners are called with the emitter as `this`, as `emit` does.
- The value a listener returns is ignored. `emitAsyncSerial` and `emitAsyncSerialSafe` always call
  every listener.
- `emitAsync` and `emitAsyncSafe` start every listener before they wait for any of them. A listener
  that throws before it returns counts as a rejected promise.

## License

Available under the [MIT](https://github.com/panates/node-events-async/blob/main/LICENSE) license.

[npm-image]: https://img.shields.io/npm/v/node-events-async
[npm-url]: https://npmjs.org/package/node-events-async
[downloads-image]: https://img.shields.io/npm/dm/node-events-async.svg
[downloads-url]: https://npmjs.org/package/node-events-async
[ci-test-image]: https://github.com/panates/node-events-async/actions/workflows/test.yml/badge.svg
[ci-test-url]: https://github.com/panates/node-events-async/actions/workflows/test.yml
[coveralls-image]: https://img.shields.io/coveralls/panates/node-events-async/main.svg
[coveralls-url]: https://coveralls.io/r/panates/node-events-async
