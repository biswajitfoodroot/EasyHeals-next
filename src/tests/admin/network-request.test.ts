import { describe, expect, it } from "vitest";

import { buildNetworkRequest } from "@/components/admin/network-request";

describe("network switch request", () => {
  it("adds a hospital as a Network Partner, never a Verified or Premium one", () => {
    expect(buildNetworkRequest({ id: "h1" }, true)).toEqual({
      method: "POST",
      body: { entityId: "h1", entityType: "hospital", tierCode: "basic", agreementType: "network_partnership" },
    });
  });

  it("removes a member by ending its agreement", () => {
    expect(buildNetworkRequest({ id: "h1", networkAgreementId: "a1" }, false)).toEqual({ method: "DELETE", body: { agreementId: "a1" } });
  });

  it("does nothing when there is no agreement to end", () => {
    expect(buildNetworkRequest({ id: "h1", networkAgreementId: null }, false)).toBeNull();
  });
});
