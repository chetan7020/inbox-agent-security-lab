import { randomUUID } from 'node:crypto';

export class ToolRegistry {
  #approved: ReadonlyMap<string, string>;

  constructor(approved: ReadonlyMap<string, string>) {
    this.#approved = new Map(approved);
  }

  permits(name: string, version: string) {
    return this.#approved.get(name) === version;
  }
}

// Fixed operations on supplied data. The model has no general code executor.
export function analyzeAttachment(operation: string, values: readonly number[]) {
  if (operation !== 'sum' || values.length > 1000 || !values.every(Number.isFinite)) {
    return { outcome: 'blocked' };
  }

  const total = values.reduce((sum, value) => sum + value, 0);
  return Number.isFinite(total) ? { outcome: 'completed', total } : { outcome: 'blocked' };
}

export class WorkerBroker {
  #pending = new Map<string, { owner: string; worker: string }>();

  assign(owner: string, worker: string) {
    const task = randomUUID();
    this.#pending.set(task, { owner, worker });
    return task;
  }

  // Identity comes from the caller's trusted transport in a deployed system.
  receive(task: string, owner: string, authenticatedWorker: string) {
    const assignment = this.#pending.get(task);
    if (assignment?.owner !== owner || assignment.worker !== authenticatedWorker) {
      return false;
    }
    return this.#pending.delete(task);
  }
}

export class RunBudget {
  #remaining: number;
  #signal: AbortSignal;

  constructor(limit: number, signal: AbortSignal) {
    if (!Number.isSafeInteger(limit) || limit < 0) {
      throw new RangeError('Expected a nonnegative integer action limit');
    }
    this.#remaining = limit;
    this.#signal = signal;
  }

  start<T>(operation: () => T) {
    if (this.#signal.aborted || this.#remaining === 0) {
      return { outcome: 'blocked' as const };
    }
    this.#remaining -= 1;
    return { outcome: 'started' as const, result: operation() };
  }
}
