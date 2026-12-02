/**
 * The request that adds a hospital to the EasyHeals Network or ends its membership.
 * It is the same API the Providers page uses, so both screens always show the same data.
 *
 * A new member joins as "Network Partner" (basic): a simple Yes must not promise the
 * "Verified Partner" or "Premium" badge. The tier can still be changed on the Providers page.
 */
export type NetworkRequest =
  | { method: "POST"; body: { entityId: string; entityType: "hospital"; tierCode: "basic"; agreementType: "network_partnership" } }
  | { method: "DELETE"; body: { agreementId: string } };

export function buildNetworkRequest(hospital: { id: string; networkAgreementId?: string | null }, join: boolean): NetworkRequest | null {
  if (join) {
    return { method: "POST", body: { entityId: hospital.id, entityType: "hospital", tierCode: "basic", agreementType: "network_partnership" } };
  }
  // without the agreement there is nothing to end
  return hospital.networkAgreementId ? { method: "DELETE", body: { agreementId: hospital.networkAgreementId } } : null;
}
