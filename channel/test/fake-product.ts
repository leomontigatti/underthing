import { WorkerEntrypoint } from "cloudflare:workers";
import type { ChannelProduct, Delivery, DeliveryResult } from "@underthing/contract";

// A product for the tests, bound to the channel as `PRODUCT_FAKE`
// (`vitest.config.ts`): it keeps what it is handed, in memory, and answers as
// a test tells it to. It runs in the tests' own isolate, so a test reads and
// sets `fakeProduct` directly.

type Answer = DeliveryResult | "throw";

interface FakeProductState {
  /** What it was handed, in order. */
  deliveries: Delivery[];
  /** What the next deliveries answer, by customer; `{ ok: true }` for any other. */
  answers: Map<string, Answer>;
  reset(): void;
}

export const fakeProduct: FakeProductState = {
  deliveries: [],
  answers: new Map<string, Answer>(),
  reset() {
    this.deliveries = [];
    this.answers.clear();
  },
};

export class FakeProduct extends WorkerEntrypoint implements ChannelProduct {
  async deliverWhatsappEvents(delivery: Delivery): Promise<DeliveryResult> {
    const answer = fakeProduct.answers.get(delivery.customerId) ?? { ok: true };
    if (answer === "throw") {
      throw new Error("the fake product failed");
    }
    if (answer.ok) {
      fakeProduct.deliveries.push(delivery);
    }
    return answer;
  }
}
