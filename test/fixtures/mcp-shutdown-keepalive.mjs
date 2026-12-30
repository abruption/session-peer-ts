// Smoke-test preload: keep the installed CLI alive until its own SIGTERM
// listener has handled the parent's deliberate post-overflow signal. Do not
// register a signal listener here, which would mask a missing CLI handler.
import { Socket } from 'node:net';

const barrier = new Socket({ fd: 3, readable: true, writable: true });
barrier.once('end', () => barrier.destroy());
barrier.on('error', () => barrier.destroy());
barrier.resume();

const originalEmit = process.emit;
let acknowledged = false;
process.emit = function (event, ...args) {
  const handled = Reflect.apply(originalEmit, this, [event, ...args]);
  if (event === 'SIGTERM' && handled && !acknowledged) {
    acknowledged = true;
    process.emit = originalEmit;
    barrier.write('term-handled\n');
  }
  return handled;
};
