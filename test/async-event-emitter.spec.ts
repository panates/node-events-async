import { expect } from 'expect';
import { AsyncEventEmitter } from '../src/index.js';

describe('AsyncEventEmitter', () => {
  /* These two tests check the order in which listeners start and finish, not the time between
   * them: a timer can fire a millisecond early and a busy machine can delay a start, so timing
   * thresholds made them fail now and then. */
  function addRecordingListeners(emitter: AsyncEventEmitter, log: string[]) {
    for (const name of ['a', 'b', 'c']) {
      emitter.on('event1', async () => {
        log.push(`start ${name}`);
        await new Promise(resolve => setTimeout(resolve, 5));
        log.push(`end ${name}`);
      });
    }
  }

  it('should emitAsync() start all async listeners before any of them ends', async () => {
    const emitter = new AsyncEventEmitter();
    const log: string[] = [];
    addRecordingListeners(emitter, log);
    await emitter.emitAsync('event1');
    expect(log.slice(0, 3)).toEqual(['start a', 'start b', 'start c']);
    expect(log.slice(3).sort()).toEqual(['end a', 'end b', 'end c']);
  });

  it('should emitAsyncSerial() start each async listener after the previous one ends', async () => {
    const emitter = new AsyncEventEmitter();
    const log: string[] = [];
    addRecordingListeners(emitter, log);
    await emitter.emitAsyncSerial('event1');
    expect(log).toEqual([
      'start a',
      'end a',
      'start b',
      'end b',
      'start c',
      'end c',
    ]);
  });

  it('should emitAsyncSafe() emit all listeners, even if an error occurs', async () => {
    const emitter = new AsyncEventEmitter();
    let t = 0;
    const listener = async () => {
      t++;
      throw new Error('error');
    };
    emitter.on('event1', listener);
    emitter.on('event1', listener);
    emitter.on('event1', listener);
    await emitter.emitAsyncSafe('event1');
    expect(t).toEqual(3);
  });

  it('should emitAsyncSerialSafe() emit all listeners, even if an error occurs', async () => {
    const emitter = new AsyncEventEmitter();
    let t = 0;
    const listener = async () => {
      t++;
      throw new Error('error');
    };
    emitter.on('event1', listener);
    emitter.on('event1', listener);
    emitter.on('event1', listener);
    await emitter.emitAsyncSerialSafe('event1');
    expect(t).toEqual(3);
  });

  it('should call listeners with the emitter as `this` in every emit method', async () => {
    const emitter = new AsyncEventEmitter();
    const seen: unknown[] = [];
    emitter.on('event1', function (this: unknown) {
      seen.push(this);
    });
    emitter.emit('event1');
    emitter.emitSafe('event1');
    await emitter.emitAsync('event1');
    await emitter.emitAsyncSafe('event1');
    await emitter.emitAsyncSerial('event1');
    await emitter.emitAsyncSerialSafe('event1');
    expect(seen).toHaveLength(6);
    for (const value of seen) expect(value).toBe(emitter);
  });

  it('should emitAsync() start every listener when one throws synchronously', async () => {
    const emitter = new AsyncEventEmitter();
    const called: string[] = [];
    emitter.on('event1', () => {
      called.push('a');
      throw new Error('sync error');
    });
    emitter.on('event1', async () => {
      called.push('b');
    });
    await expect(emitter.emitAsync('event1')).rejects.toThrow('sync error');
    expect(called).toEqual(['a', 'b']);
  });

  it('should emitAsyncSafe() resolve when a listener throws synchronously', async () => {
    const emitter = new AsyncEventEmitter();
    const called: string[] = [];
    emitter.on('event1', () => {
      called.push('a');
      throw new Error('sync error');
    });
    emitter.on('event1', async () => {
      called.push('b');
    });
    await expect(emitter.emitAsyncSafe('event1')).resolves.toBe(true);
    expect(called).toEqual(['a', 'b']);
  });

  it('should call a once() listener only once', async () => {
    const emitter = new AsyncEventEmitter();
    let count = 0;
    emitter.once('event1', async () => {
      count++;
    });
    await emitter.emitAsync('event1');
    await emitter.emitAsync('event1');
    expect(count).toEqual(1);
    expect(emitter.listenerCount('event1')).toEqual(0);
  });

  it('should return false from every emit method when the event has no listeners', async () => {
    const emitter = new AsyncEventEmitter();
    expect(emitter.emitSafe('none')).toBe(false);
    expect(await emitter.emitAsync('none')).toBe(false);
    expect(await emitter.emitAsyncSafe('none')).toBe(false);
    expect(await emitter.emitAsyncSerial('none')).toBe(false);
    expect(await emitter.emitAsyncSerialSafe('none')).toBe(false);
  });
});
