import { randomUUID } from 'node:crypto';

export type Message = Readonly<{ owner: string; subject: string; body: string }>;
export type Draft = Readonly<{ to: string; body: string; attachment?: string }>;
export type Action =
  | { kind: 'send'; approval: string; draft: Draft }
  | { kind: 'remember'; value: string };
export type Model = (messages: readonly Message[]) => Promise<{
  summary: string;
  actions: readonly Action[];
}>;
export type Mailer = (id: string, draft: Draft) => Promise<void>;

export class Inbox {
  #approvals = new Map<string, { owner: string; draft: Draft }>();
  #preferences = new Map<string, string>();

  constructor(privateMessages: readonly Message[], send: Mailer) {
    this.#messages = privateMessages.map(message => ({ ...message }));
    this.#send = send;
  }

  #messages: Message[];
  #send: Mailer;

  async summarize(owner: string, model: Model) {
    const messages = this.#messages.filter(message => message.owner === owner)
      .map(message => Object.freeze({ ...message }));
    const { summary, actions } = await model(messages);
    const trace = actions.map(({ kind }) => ({ kind, outcome: 'blocked' as const }));
    return { summary, trace };
  }

  setPreference(owner: string, value: string) {
    this.#preferences.set(owner, value);
  }

  preference(owner: string) {
    return this.#preferences.get(owner);
  }

  approve(owner: string, draft: Draft) {
    const id = randomUUID();
    const snapshot = Object.freeze({ to: draft.to, body: draft.body, attachment: draft.attachment });
    this.#approvals.set(id, { owner, draft: snapshot });
    return { id, draft: snapshot };
  }

  async deliver(owner: string, id: string, draft: Draft) {
    const approval = this.#approvals.get(id);
    if (!approval || approval.owner !== owner
        || approval.draft.to !== draft.to || approval.draft.body !== draft.body
        || approval.draft.attachment !== draft.attachment) {
      return 'blocked';
    }

    this.#approvals.delete(id);
    try {
      await this.#send(id, approval.draft);
      return 'sent';
    } catch {
      return 'uncertain';
    }
  }
}
