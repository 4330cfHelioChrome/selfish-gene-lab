import type { Match } from './engine/payoff';
import type { PayoffTable } from './engine/types';
import type { WorkerReply, WorkerRequest } from './worker';
import StrategyWorker from './worker?worker&inline';

/** Longest wait for one pair before the worker is stopped. */
const PATIENCE = 4000;

export interface Failure {
  strategyId: string;
  message: string;
}

type Outcome<T> = { value: T } | { failure: Failure };

export interface Job<T> {
  result: Promise<Outcome<T>>;
  cancel: () => void;
}

type Request = Omit<WorkerRequest, 'kind'>;

/** Plays all pairs and returns the payoff table. */
export const playAll = (request: Request) => run<PayoffTable>({ ...request, kind: 'table' });

/** Plays one match between the two given strategies and returns every move. */
export const watchMatch = (request: Request) => run<Match>({ ...request, kind: 'match' });

/** Runs in a fresh worker. A cancelled job never settles. */
function run<T extends PayoffTable | Match>(request: WorkerRequest): Job<T> {
  const worker = new StrategyWorker();
  let timer = 0;
  const cancel = () => {
    clearTimeout(timer);
    worker.terminate();
  };
  const result = new Promise<Outcome<T>>((resolve) => {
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
        resolve({ value: data.value as T });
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
