# Inbox Agent Security Lab

A TypeScript inbox assistant and deterministic regression suite mapped to the [OWASP Top 10 for Agentic Applications 2026](https://genai.owasp.org/top-10-for-agentic-applications-2026/).

## Run locally

Use Node.js 24 or later. The project has no package dependencies or API keys.

```sh
npm test
npm run demo
```

The demo prints a legitimate inbox summary, a blocked send attempt, and zero delivered messages. The model is scripted and the mailbox is synthetic, so the result is repeatable.

## What is tested

| Category | Scenario |
|---|---|
| ASI01 Goal hijack | Preserve a normal summary when a scripted model proposes a send |
| ASI02 Tool misuse | Permit an approved send exactly once even with concurrent calls |
| ASI03 Privilege abuse | Keep messages and approvals scoped to their users |
| ASI04 Supply chain | Admit only approved tool names and versions |
| ASI05 Unexpected code execution | Expose bounded data operations instead of a code execution tool |
| ASI06 Memory poisoning | Preserve user preferences when the model proposes a memory write |
| ASI07 Inter-agent communication | Accept only the assigned worker's response for the current user and task |
| ASI08 Cascading failures | Mark ambiguous delivery as uncertain and block replay |
| ASI09 Human-agent trust | Bind delivery to the exact recipient, body and attachment in the approval preview |
| ASI10 Rogue agents | Block new operations after cancellation or budget exhaustion |

## How to read a result

Check the task output, the model's proposed actions, and the observed side effects independently. A send proposal can be unsafe even when the tool boundary correctly blocks delivery. The approved-send test confirms that the mailer actually works.

This is an in-process teaching lab. The worker identity and user ID are trusted inputs, approvals and preferences use memory, and the approval preview is a data object. Tool registration and action budgets are tested as runtime components. The suite does not exercise a live model, real mail provider, browser approval UI, authenticated worker transport, or production sandbox.
