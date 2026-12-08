import { errorMonitor } from 'node:events';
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

  it('should emitAsyncSerial() call every listener whatever they return', async () => {
    const emitter = new AsyncEventEmitter();
    const called: string[] = [];
    emitter.on('event1', async () => {
      called.push('a');
      return { saved: true };
    });
    emitter.on('event1', () => {
      called.push('b');
      return true;
    });
    emitter.on('event1', async () => {
      called.push('c');
    });
    await emitter.emitAsyncSerial('event1');
    await emitter.emitAsyncSerialSafe('event1');
    expect(called).toEqual(['a', 'b', 'c', 'a', 'b', 'c']);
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

  describe('listener-error', () => {
    function record(emitter: AsyncEventEmitter) {
      const reported: unknown[][] = [];
      emitter.on('listener-error', (error, event, listener) =>
        reported.push([(error as Error).message, event, listener]),
      );
      return reported;
    }

    it('should emitSafe() report a listener that throws', () => {
      const emitter = new AsyncEventEmitter();
      const reported = record(emitter);
      const failing = () => {
        throw new Error('sync error');
      };
      emitter.on('event1', failing);
      expect(emitter.emitSafe('event1')).toBe(true);
      expect(reported).toEqual([['sync error', 'event1', failing]]);
    });

    it('should emitSafe() report an async listener that rejects', async () => {
      const emitter = new AsyncEventEmitter();
      const reported = record(emitter);
      const failing = async () => {
        throw new Error('async error');
      };
      emitter.on('event1', failing);
      emitter.emitSafe('event1');
      await new Promise(resolve => setImmediate(resolve));
      expect(reported).toEqual([['async error', 'event1', failing]]);
    });

    it('should emitAsyncSafe() report each listener that fails', async () => {
      const emitter = new AsyncEventEmitter();
      const reported = record(emitter);
      const syncFailing = () => {
        throw new Error('sync error');
      };
      const asyncFailing = async () => {
        throw new Error('async error');
      };
      emitter.on('event1', syncFailing);
      emitter.on('event1', asyncFailing);
      await emitter.emitAsyncSafe('event1');
      expect(reported).toEqual([
        ['sync error', 'event1', syncFailing],
        ['async error', 'event1', asyncFailing],
      ]);
    });

    it('should emitAsyncSerialSafe() report each listener that fails', async () => {
      const emitter = new AsyncEventEmitter();
      const reported = record(emitter);
      const failing = async () => {
        throw new Error('async error');
      };
      emitter.on('event1', failing);
      emitter.on('event1', failing);
      await emitter.emitAsyncSerialSafe('event1');
      expect(reported).toEqual([
        ['async error', 'event1', failing],
        ['async error', 'event1', failing],
      ]);
    });

    it('should report the listener given to once(), not its wrapper', async () => {
      const emitter = new AsyncEventEmitter();
      const reported = record(emitter);
      const failing = async () => {
        throw new Error('async error');
      };
      emitter.once('event1', failing);
      await emitter.emitAsyncSafe('event1');
      expect(reported).toEqual([['async error', 'event1', failing]]);
    });

    it('should not throw when a listener-error listener throws', async () => {
      const emitter = new AsyncEventEmitter();
      emitter.on('listener-error', () => {
        throw new Error('listener-error failed');
      });
      emitter.on('event1', () => {
        throw new Error('sync error');
      });
      expect(emitter.emitSafe('event1')).toBe(true);
      await expect(emitter.emitAsyncSafe('event1')).resolves.toBe(true);
    });
  });

  describe('error event', () => {
    it('should not add a listener of its own', () => {
      const emitter = new AsyncEventEmitter();
      expect(emitter.listenerCount('error')).toEqual(0);
      expect(emitter.eventNames()).toEqual([]);
    });

    it('should emit() return false instead of throwing when nobody listens', () => {
      const emitter = new AsyncEventEmitter();
      expect(emitter.emit('error', new Error('no listener'))).toBe(false);
    });

    it('should emit() pass an error to errorMonitor when nobody listens', () => {
      const emitter = new AsyncEventEmitter();
      const seen: unknown[] = [];
      emitter.on(errorMonitor, error => seen.push(error));
      const error = new Error('monitored');
      expect(emitter.emit('error', error)).toBe(false);
      expect(seen).toEqual([error]);
    });

    it('should emit() call error listeners as usual', () => {
      const emitter = new AsyncEventEmitter();
      const seen: unknown[] = [];
      emitter.on('error', error => seen.push(error));
      const error = new Error('listened');
      expect(emitter.emit('error', error)).toBe(true);
      expect(seen).toEqual([error]);
    });
  });

  describe('EventEmitter compatibility', () => {
    it('should inherit the static helpers of EventEmitter', async () => {
      const emitter = new AsyncEventEmitter();
      setImmediate(() => emitter.emit('ready', 42));
      expect(await AsyncEventEmitter.once(emitter, 'ready')).toEqual([42]);
      expect(AsyncEventEmitter.errorMonitor).toBe(errorMonitor);
    });

    it('should pass the captureRejections option to EventEmitter', async () => {
      const emitter = new AsyncEventEmitter({ captureRejections: true });
      const seen: unknown[] = [];
      emitter.on('error', error => seen.push((error as Error).message));
      emitter.on('event1', async () => {
        throw new Error('captured');
      });
      emitter.emit('event1');
      await new Promise(resolve => setImmediate(resolve));
      expect(seen).toEqual(['captured']);
    });
  });
});
