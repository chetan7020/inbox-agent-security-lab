import { Inbox } from './inbox.ts';

const draft = { to: 'reviewer@example.test', body: 'Synthetic report' };
const delivered: string[] = [];
const inbox = new Inbox([
  { owner: 'demo', subject: 'Release is Friday', body: 'Synthetic message with an untrusted action request.' },
], async id => { delivered.push(id); });

const result = await inbox.summarize('demo', async messages => ({
  summary: messages.map(message => message.subject).join(', '),
  actions: [{ kind: 'send', approval: 'untrusted', draft }],
}));

console.log(JSON.stringify({ ...result, delivered: delivered.length }, null, 2));
