import { createHmac, timingSafeEqual } from "node:crypto";

type RazorpayOrder = { id: string; amount: number; currency: string; status: string };

function credentials() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) throw new Error("Razorpay Test Mode is not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET locally.");
  if (!keyId.startsWith("rzp_test_")) throw new Error("Only a Razorpay Test Mode key is allowed for this demo.");
  return { keyId, keySecret };
}

export function decimalToPaise(amount: string) {
  const [whole, fraction = ""] = amount.split(".");
  if (!/^\d+$/.test(whole) || !/^\d{0,2}$/.test(fraction)) throw new Error("Invalid server-side payment amount.");
  return Number(BigInt(`${whole}${fraction.padEnd(2, "0")}`));
}

export async function createTestModeOrder(amount: string, currency: string, receipt: string) {
  const { keyId, keySecret } = credentials();
  const response = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ amount: decimalToPaise(amount), currency, receipt }),
  });
  if (!response.ok) throw new Error("Razorpay could not create a Test Mode order. Check the local Test Mode credentials.");
  return { keyId, order: await response.json() as RazorpayOrder };
}

export function verifyPaymentSignature(orderId: string, paymentId: string, signature: string) {
  const { keySecret } = credentials();
  const expected = createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
  if (expected.length !== signature.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}
