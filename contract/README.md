# @underthing/contract

The types of underthing's WhatsApp channel contract with each product: what a
product calls the channel for (`WhatsappChannel`, in `src/channel.ts`) and the
events the channel hands it (`ChannelProduct` and `ChannelEvent`, in
`src/events.ts`). The decisions behind it are mirana's
[ADR-0019](https://github.com/leomontigatti/mirana/blob/main/docs/adr/0019-the-channel-contract-between-mirana-and-underthing.md).

Types, and the one constant `contractVersion`, shipped as TypeScript source. A
product installs it from git at a tag, so taking a new contract is a deliberate
bump:

```sh
pnpm add "github:leomontigatti/underthing#contract-v1.1&path:/contract"
```

A product's Worker exports a `WorkerEntrypoint` named `ChannelProduct`, which
underthing's `cloudflare.config.ts` binds as `PRODUCT_<NAME>`; the product binds the
channel's `WhatsappChannel` entrypoint with `props`
`{ "product": "<name>", "contractVersion": 1 }`.

## Versions

`contractVersion` is the version. Within it a change only adds: a new event
kind, a new optional field, or a new member of a `reason`, `state`, `mode` or
`action` union. A product ignores an event kind it does not know, and treats a
union member it does not know as an unknown failure or state.
A removal or a changed meaning is a new version; the channel serves both until
every product moved. Tag each release `contract-v<version>.<n>`.

```sh
pnpm check   # tsc
```

## Changes

- **1.1**, additions only:
  - `at` on template, number and account events (Meta's entry time), so a product can drop a repeated older one;
  - `otherRestrictions`, the restrictions of kinds other than business-started messaging;
  - `outcomeUnknown` on a send, for an answer that never came or could not be read;
  - `invalidFinish` on a signup;
  - before taking 1.1, check every failure branch that reaches `metaError`
    by ruling out other reasons by name (`notConnected` and
    `connectionFailed` on a send; `numberNotInAccount`, `numberTaken` and
    `accountTaken` on a signup): test `reason === "metaRefused"` instead,
    since `outcomeUnknown` and `invalidFinish` carry none. Both releases are
    `contractVersion` 1, so the channel cannot tell which a product runs:
    deploying a channel that returns them has, as its precondition, every
    product it binds already running 1.1;
  - documented: `restricted.until`'s unit, an edit's `type`, the rejected element's `key`, and the product's entrypoint name.
- **1.0**: the first contract.
