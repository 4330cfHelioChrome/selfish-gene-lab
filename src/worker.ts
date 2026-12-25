import { getModel } from './engine/models';
import { buildTable, type Match, playMatch, StrategyError, type TableRequest } from './engine/payoff';
import type { PayoffTable } from './engine/types';

/** 'table' plays every pair. 'match' plays the two given strategies once. */
export type WorkerRequest = TableRequest & { modelId: string; kind: 'table' | 'match' };
export type WorkerReply =
  | { type: 'pair'; ids: [string, string] }
  | { type: 'done'; value: PayoffTable | Match }
  | { type: 'error'; strategyId: string; message: string };

const post = self.postMessage.bind(self) as (reply: WorkerReply) => void;

self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  const onPair = (a: string, b: string) => post({ type: 'pair', ids: [a, b] });
  try {
    const model = getModel(data.modelId)!;
    if (data.kind === 'match') onPair(data.strategies[0].id, data.strategies[1].id);
    const value = data.kind === 'match' ? playMatch(model, data) : buildTable(model, data, onPair);
    post({ type: 'done', value });
  } catch (error) {
    const strategyId = error instanceof StrategyError ? error.strategyId : '';
    post({ type: 'error', strategyId, message: error instanceof Error ? error.message : String(error) });
  }
};
