# node-events-async

Node.js `EventEmitter` with methods that wait for async listeners, in parallel or one by one.

[![NPM Version][npm-image]][npm-url]
[![NPM Downloads][downloads-image]][downloads-url]
[![CI Tests][ci-test-image]][ci-test-url]
[![Test Coverage][coveralls-image]][coveralls-url]

## Installation

```bash
npm install node-events-async
```

The package is ESM only and needs Node.js 22 or later.

## Usage

`AsyncEventEmitter` is a drop-in `EventEmitter`: `on`, `once`, `off`, `emit` and the other methods
work as usual. It adds emit methods that return a promise.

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

### Stopping a serial emit

`emitAsyncSerial` and `emitAsyncSerialSafe` stop at the first listener that returns (or resolves
to) a truthy value. The listeners after it are not called.

```ts
events.on('authorize', async user => user.isAdmin); // true stops here
events.on('authorize', async user => checkPermissions(user));

await events.emitAsyncSerial('authorize', user);
```

### Errors

`emitAsync` and `emitAsyncSerial` reject with the first error a listener throws. The `Safe`
variants keep going and call every listener:

```ts
await events.emitAsyncSafe('save', doc); // a failing listener does not stop the others
```

`emitSafe` is the synchronous version. It catches the error of each listener and emits it as a
`listener-error` event:

```ts
events.on('listener-error', (error, eventName, listener) => {
  console.error(`A listener of "${String(eventName)}" failed`, error);
});

events.emitSafe('change', value);
```

## API

Every emit method returns `false` when the event has no listeners, and `true` otherwise.

| Method                                | Listeners run               | When a listener fails             |
| ------------------------------------- | --------------------------- | --------------------------------- |
| `emitSafe(event, ...args)`            | synchronously, in order     | emits `listener-error`, continues |
| `emitAsync(event, ...args)`           | all at once (`Promise.all`) | rejects                           |
| `emitAsyncSafe(event, ...args)`       | all at once                 | ignores the rejection             |
| `emitAsyncSerial(event, ...args)`     | one by one, in order        | rejects                           |
| `emitAsyncSerialSafe(event, ...args)` | one by one, in order        | ignores the error, continues      |

Things to know:

- The constructor adds an empty `error` listener, so `emit('error', err)` never throws.
- `emitAsync` and `emitAsyncSafe` call every listener synchronously first and then wait for the
  promises. In `emitAsyncSafe` only rejected promises are ignored: a listener that is not `async`
  and throws makes the call reject.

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
