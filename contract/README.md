# @underthing/contract

The types of underthing's WhatsApp channel contract with each product: what a
product calls the channel for (`WhatsappChannel`, in `src/channel.ts`) and the
events the channel hands it (`ChannelProduct` and `ChannelEvent`, in
`src/events.ts`). The decisions behind it are mirana's
[ADR-0019](https://github.com/leomontigatti/mirana/blob/main/docs/adr/0019-the-channel-contract-between-mirana-and-underthing.md).

Types, and the one constant `contractVersion`, shipped as TypeScript source. A product installs it from git at a
tag, so taking a new contract is a deliberate bump:

```sh
pnpm add "github:leomontigatti/underthing#contract-v1.0&path:/contract"
```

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
