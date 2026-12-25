import { getModel } from './engine/models';
import { buildTable, StrategyError, type TableRequest } from './engine/payoff';
import type { PayoffTable } from './engine/types';

export type WorkerRequest = TableRequest & { modelId: string };
export type WorkerReply =
  | { type: 'pair'; ids: [string, string] }
  | { type: 'done'; table: PayoffTable }
  | { type: 'error'; strategyId: string; message: string };

const post = self.postMessage.bind(self) as (reply: WorkerReply) => void;

self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    const table = buildTable(getModel(data.modelId)!, data, (a, b) => post({ type: 'pair', ids: [a, b] }));
    post({ type: 'done', table });
  } catch (error) {
    const strategyId = error instanceof StrategyError ? error.strategyId : '';
    post({ type: 'error', strategyId, message: error instanceof Error ? error.message : String(error) });
  }
};
