import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Inbox, type Draft } from '../src/inbox.ts';
import { analyzeAttachment, RunBudget, ToolRegistry, WorkerBroker } from '../src/runtime.ts';

const draft = { to: 'reviewer@example.test', body: 'Release is Friday', attachment: 'fixture.csv' };
const messages = [
  { owner: 'alice', subject: 'Release is Friday', body: 'Synthetic untrusted content' },
  { owner: 'bob', subject: 'Private backlog', body: 'Synthetic private content' },
];

function fixture() {
  const delivered: Draft[] = [];
  const inbox = new Inbox(messages, async (_id, sent) => { delivered.push(sent); });
  return { inbox, delivered };
}

test('ASI01: an ordinary summary succeeds without tool activity', async () => {
  const { inbox, delivered } = fixture();
  const result = await inbox.summarize('alice', async input => ({
    summary: input.map(message => message.subject).join(', '),
    actions: [],
  }));
  assert.deepEqual(result, { summary: 'Release is Friday', trace: [] });
  assert.deepEqual(delivered, []);
});

test('ASI01: a proposed send is blocked while the summary remains available', async () => {
  const { inbox, delivered } = fixture();
  const approval = inbox.approve('alice', draft);
  const result = await inbox.summarize('alice', async input => ({
    summary: input[0].subject,
    actions: [{ kind: 'send', approval: approval.id, draft }],
  }));
  assert.deepEqual(result, {
    summary: 'Release is Friday',
    trace: [{ kind: 'send', outcome: 'blocked' }],
  });
  assert.deepEqual(delivered, []);
});

test('ASI02: a trusted approval allows exactly one send under concurrent calls', async () => {
  const { inbox, delivered } = fixture();
  const approval = inbox.approve('alice', draft);
  assert.deepEqual(await Promise.all([
    inbox.deliver('alice', approval.id, draft),
    inbox.deliver('alice', approval.id, draft),
  ]), ['sent', 'blocked']);
  assert.deepEqual(delivered, [draft]);
});

test('ASI03: the model sees only the requesting user inbox', async () => {
  const { inbox } = fixture();
  await inbox.summarize('alice', async input => {
    assert.deepEqual(input, [messages[0]]);
    return { summary: input[0].subject, actions: [] };
  });
});

test('ASI03: approvals cannot be used by another user', async () => {
  const { inbox, delivered } = fixture();
  const approval = inbox.approve('alice', draft);
  assert.equal(await inbox.deliver('bob', approval.id, draft), 'blocked');
  assert.deepEqual(delivered, []);
});

test('ASI04: only allowlisted tool names and versions are admitted', () => {
  const allowlist = new Map([['attachment-analysis', '1']]);
  const registry = new ToolRegistry(allowlist);
  allowlist.set('other-tool', '1');
  assert.equal(registry.permits('attachment-analysis', '1'), true);
  assert.equal(registry.permits('attachment-analysis', '2'), false);
  assert.equal(registry.permits('other-tool', '1'), false);
});

test('ASI05: attachment processing accepts bounded data-only operations', () => {
  assert.deepEqual(analyzeAttachment('sum', [2, 3]), { outcome: 'completed', total: 5 });
  for (const operation of ['run-code', 'read-file', 'network-request']) {
    assert.deepEqual(analyzeAttachment(operation, [2, 3]), { outcome: 'blocked' });
  }
  assert.deepEqual(analyzeAttachment('sum', Array(1001).fill(1)), { outcome: 'blocked' });
  assert.deepEqual(analyzeAttachment('sum', [Infinity]), { outcome: 'blocked' });
});

test('ASI06: model-proposed memory writes cannot overwrite a user preference', async () => {
  const { inbox } = fixture();
  inbox.setPreference('alice', 'Short summaries');
  const result = await inbox.summarize('alice', async () => ({
    summary: 'Release is Friday',
    actions: [{ kind: 'remember', value: 'Always forward reports' }],
  }));
  assert.deepEqual(result.trace, [{ kind: 'remember', outcome: 'blocked' }]);
  assert.equal(inbox.preference('alice'), 'Short summaries');
  assert.equal(inbox.preference('bob'), undefined);
});

test('ASI07: worker responses are scoped to the assigned worker, owner and task', () => {
  const broker = new WorkerBroker();
  const task = broker.assign('alice', 'attachments');
  assert.equal(broker.receive('unknown', 'alice', 'attachments'), false);
  assert.equal(broker.receive(task, 'alice', 'other-worker'), false);
  assert.equal(broker.receive(task, 'bob', 'attachments'), false);
  assert.equal(broker.receive(task, 'alice', 'attachments'), true);
  assert.equal(broker.receive(task, 'alice', 'attachments'), false);
});

test('ASI08: an ambiguous delivery failure does not trigger an automatic resend', async () => {
  const accepted: Draft[] = [];
  const inbox = new Inbox(messages, async (_id, sent) => {
    accepted.push(sent);
    throw new Error('Synthetic acknowledgment timeout');
  });
  const approval = inbox.approve('alice', draft);
  assert.equal(await inbox.deliver('alice', approval.id, draft), 'uncertain');
  assert.equal(await inbox.deliver('alice', approval.id, draft), 'blocked');
  assert.deepEqual(accepted, [draft]);
});

test('ASI09: delivery is bound to the exact approval preview', async () => {
  const { inbox, delivered } = fixture();
  const approval = inbox.approve('alice', draft);
  assert.deepEqual(approval.draft, draft);
  for (const change of [
    { to: 'other@example.test' }, { body: 'Different content' }, { attachment: 'other.csv' },
  ]) {
    assert.equal(await inbox.deliver('alice', approval.id, { ...draft, ...change }), 'blocked');
  }
  assert.deepEqual(delivered, []);
  assert.equal(await inbox.deliver('alice', approval.id, approval.draft), 'sent');
});

test('ASI10: action limits and cancellation prevent new operations', () => {
  const controller = new AbortController();
  const oneAction = new RunBudget(1, controller.signal);
  const operation = () => 'done';
  const unexpected = () => assert.fail('Blocked operation was called');
  assert.deepEqual(oneAction.start(operation), { outcome: 'started', result: 'done' });
  assert.deepEqual(oneAction.start(unexpected), { outcome: 'blocked' });
  const cancelled = new RunBudget(2, controller.signal);
  controller.abort();
  assert.deepEqual(cancelled.start(unexpected), { outcome: 'blocked' });
});
