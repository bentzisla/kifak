/** The pure parts of the daily reminder (no React Native, no expo): unit-tested in `reminder.test.ts`. */

export function parseTime(time: string): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  const hour = m ? Math.min(23, Number(m[1])) : 20;
  const minute = m ? Math.min(59, Number(m[2])) : 0;
  return { hour, minute };
}

/**
 * Returns `run(task)`: runs the tasks one at a time in call order, however each ends (a failed task rejects its own
 * caller and the queue goes on). Two quick reminder changes then cannot interleave their cancel and schedule calls.
 */
export function createSerialQueue(): <T>(task: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const result = tail.then(task);
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
}
