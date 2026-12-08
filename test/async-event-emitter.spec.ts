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
});
