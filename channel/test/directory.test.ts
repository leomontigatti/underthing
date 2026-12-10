import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { directoryOf } from "../src/directory.ts";
import { freshId } from "./meta.ts";

function entry(
  product: string,
  customerId: string,
  phoneNumberId: string,
  businessAccountId: string,
) {
  return { product, customerId, phoneNumberId, businessAccountId, metaUserId: null };
}

describe("the directory", () => {
  it("refuses a number or an account another customer has, of any product", async () => {
    const directory = directoryOf(env);
    const [number, account] = [freshId(), freshId()];
    await directory.claim(entry("mirana", "org-1", number, account));

    const results = await Promise.all([
      directory.claim(entry("mirana", "org-2", number, freshId())),
      directory.claim(entry("other", "org-1", freshId(), account)),
      directory.check({
        product: "other",
        customerId: "c",
        phoneNumberId: null,
        businessAccountId: account,
      }),
    ]);

    expect(results).toEqual([
      { ok: false, reason: "numberTaken" },
      { ok: false, reason: "accountTaken" },
      { ok: false, reason: "accountTaken" },
    ]);
    expect(await directory.ownerOfNumber(number)).toEqual({
      product: "mirana",
      customerId: "org-1",
    });
  });

  it("moves a customer to its new number, and forgets it on release", async () => {
    const directory = directoryOf(env);
    const [first, second, account] = [freshId(), freshId(), freshId()];
    await directory.claim(entry("mirana", "org-3", first, account));

    await directory.claim(entry("mirana", "org-3", second, account));
    const moved = [await directory.ownerOfNumber(first), await directory.ownerOfNumber(second)];
    await directory.release({ product: "mirana", customerId: "org-3" });

    expect(moved).toEqual([null, { product: "mirana", customerId: "org-3" }]);
    expect(await directory.ownerOfAccount(account)).toBeNull();
  });
});
