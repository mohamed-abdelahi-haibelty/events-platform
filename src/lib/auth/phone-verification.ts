/** Provider seam; phone verification is unavailable until a provider is approved. */
export interface PhoneVerification {
  readonly enabled: boolean;
  request(phone: string): Promise<{ status: "disabled" } | { status: "sent" }>;
  verify(
    phone: string,
    code: string,
  ): Promise<{ status: "disabled" } | { status: "verified" } | { status: "invalid" }>;
}
export const phoneVerification: PhoneVerification = {
  enabled: false,
  async request() {
    return { status: "disabled" };
  },
  async verify() {
    return { status: "disabled" };
  },
};
