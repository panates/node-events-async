# Migrating from 1.x to 2.0

Version 2.0 fixes behavior that surprised users of 1.x. Most code keeps working; check the items
below in this order.

## Node.js 22 or later

2.0 needs Node.js 22 or later. Node.js 20 is no longer supported.

## Typed event maps are checked

In 1.x, `new AsyncEventEmitter<Events>()` accepted any event name and any arguments. In 2.0 the
compiler checks them against the map:

```ts
interface Events {
  save: [doc: Doc];
}
const events = new AsyncEventEmitter<Events>();

await events.emitAsync('save', doc); // fine
await events.emitAsync('saved', doc); // 2.0: error, the map has no 'saved'
events.on('save', (id: number) => {}); // 2.0: error, the listener gets a Doc
```

What to do:

- Add every event your class emits or listens to to its map, with the arguments as a tuple.
- `error`, `listener-error`, `newListener`, `removeListener` and `events.errorMonitor` need no
  entry. Declare `error` yourself when you want its arguments checked.
- A listener may take fewer arguments than the event gives, not more. This also applies to a
  Promise's `resolve`. In `new Promise(resolve => ...)` without a type argument, `resolve` needs
  one argument, so it no longer compiles as the listener of an event without arguments:

  ```ts
  interface Events {
    connect: [];
  }

  await new Promise(resolve => client.once('connect', resolve)); // 2.0: error TS2345
  await new Promise<void>(resolve => client.once('connect', resolve)); // fine
  await new Promise<void>(resolve => client.once('connect', () => resolve())); // fine
  ```

  Code that uses your emitter is affected too: when you move a library to 2.0, its users' code
  can stop compiling in the same way.

- An emitter without a map (`new AsyncEventEmitter()`, or a generic class whose map defaults to
  `never`) is not checked, as before.
- Inside a generic class whose map is a type parameter (`class Base<T extends EventMap<T> = never>
  extends AsyncEventEmitter<T>`), `T` is not known yet. Emitting works there, but a listener with
  named parameters does not compile: write it as `(...args) => ...` or add it from a subclass with
  a concrete map.
- The exported `EventMap` type keeps its name and shape. `EventName`, `EventArgs`,
  `EventListener` and `BuiltInEvents` are new exports.

## emitAsyncSerial calls every listener

In 1.x, `emitAsyncSerial` and `emitAsyncSerialSafe` stopped at the first listener that returned a
truthy value, so a listener such as `doc => repository.save(doc)` kept the listeners after it from
running. In 2.0 every listener runs and return values are ignored.

What to do: if you relied on stopping, keep a flag in the event's arguments and check it in the
listeners that come later.

## No hidden error listener

1.x added an empty `error` listener in the constructor. In 2.0 there is none:

- `listenerCount('error')` is `0` and `eventNames()` is empty on a new emitter. A check such as
  `if (emitter.listenerCount('error'))` now tells whether someone listens.
- `emit('error', err)` with no `error` listener still does not throw. It returns `false` (1.x
  returned `true`), and `events.errorMonitor` listeners receive the error.

## Errors of the Safe methods are reported

- `emitAsyncSafe` and `emitAsyncSerialSafe` used to drop errors. In 2.0 each error is emitted as a
  `listener-error` event, as `emitSafe` already did.
- `emitSafe` now also reports the rejection of an async listener as `listener-error`. In 1.x it
  became an unhandled rejection.
- `emitAsyncSafe` no longer rejects when a listener throws before it returns a promise.

```ts
events.on('listener-error', (error, eventName, listener) => {
  logger.error(`A listener of "${String(eventName)}" failed`, error);
});
```

## Smaller changes

- Listeners are called with the emitter as `this` in every emit method, as `emit` does.
- `emitAsync` starts every listener even when one throws synchronously.
- The constructor takes the `EventEmitter` options (`captureRejections`), and the class inherits
  the `EventEmitter` statics (`AsyncEventEmitter.once`, `AsyncEventEmitter.errorMonitor`, ...).
- `putil-promisify` is no longer a dependency.
