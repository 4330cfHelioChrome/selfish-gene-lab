import type { PayoffTable } from './engine/types';
import type { WorkerReply, WorkerRequest } from './worker';
import StrategyWorker from './worker?worker&inline';

/** Longest wait for one pair before the worker is stopped. */
const PATIENCE = 4000;

export interface Failure {
  strategyId: string;
  message: string;
}

export interface Job {
  result: Promise<{ table: PayoffTable } | { failure: Failure }>;
  cancel: () => void;
}

/** Plays all pairs in a fresh worker. A cancelled job never settles. */
export function playAll(request: WorkerRequest): Job {
  const worker = new StrategyWorker();
  let timer = 0;
  const cancel = () => {
    clearTimeout(timer);
    worker.terminate();
  };
  const result = new Promise<{ table: PayoffTable } | { failure: Failure }>((resolve) => {
    let current: string[] = [];
    const fail = (strategyId: string, message: string) => {
      cancel();
      resolve({ failure: { strategyId, message } });
    };
    const watch = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        // Built-in strategies always finish, so blame custom code.
        const suspect = current.find((id) => id.startsWith('c-')) ?? current[0] ?? '';
        fail(suspect, 'Took too long to answer. Check the code for an endless loop.');
      }, PATIENCE);
    };
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.type === 'pair') {
        current = data.ids;
        watch();
      } else if (data.type === 'done') {
        cancel();
        resolve({ table: data.table });
      } else {
        fail(data.strategyId, data.message);
      }
    };
    worker.onerror = (event) => fail('', event.message || 'The strategy worker could not start.');
    watch();
    worker.postMessage(request);
  });
  return { result, cancel };
}
