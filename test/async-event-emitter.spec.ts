import { expect } from 'expect';
import { AsyncEventEmitter } from '../src/index.js';

describe('AsyncEventEmitter', () => {
  it('should emitAsyncSerial() emit async listeners parallel', async () => {
    const emitter = new AsyncEventEmitter();
    const t: number[] = [];
    const listener = async () =>
      new Promise<void>(resolve => {
        t.push(Date.now());
        setTimeout(resolve, 50);
      });
    emitter.on('event1', listener);
    emitter.on('event1', listener);
    emitter.on('event1', listener);
    await emitter.emitAsync('event1');
    expect(t[1] - t[0]).toBeLessThanOrEqual(5);
    expect(t[2] - t[1]).toBeLessThanOrEqual(5);
  });

  it('should emitAsyncSerial() emit async listeners one by one', async () => {
    const emitter = new AsyncEventEmitter();
    const t: number[] = [];
    const listener = async () =>
      new Promise<void>(resolve => {
        t.push(Date.now());
        setTimeout(resolve, 50);
      });
    emitter.on('event1', listener);
    emitter.on('event1', listener);
    emitter.on('event1', listener);
    await emitter.emitAsyncSerial('event1');
    expect(t[1] - t[0]).toBeGreaterThanOrEqual(50);
    expect(t[2] - t[1]).toBeGreaterThanOrEqual(50);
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
});
