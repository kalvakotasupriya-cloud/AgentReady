"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { MerchantPolicyType } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";

const editablePolicyTypes = new Set<MerchantPolicyType>(["SHIPPING", "RETURN", "PAYMENT"]);

export async function saveMerchantPolicy(formData: FormData) {
  const merchantId = String(formData.get("merchantId") ?? "").trim();
  const type = String(formData.get("type") ?? "").trim() as MerchantPolicyType;
  const content = String(formData.get("content") ?? "").trim();

  if (!merchantId || !editablePolicyTypes.has(type)) {
    redirect("/?merchantError=Select%20a%20valid%20merchant%20and%20policy%20type.");
  }
  if (content.length < 10 || content.length > 10_000) {
    redirect(`/?merchant=${merchantId}&merchantError=Policy%20content%20must%20be%20between%2010%20and%2010000%20characters.`);
  }

  const prisma = getPrisma();
  const merchant = await prisma.merchant.findUnique({ where: { id: merchantId }, select: { id: true } });
  if (!merchant) {
    redirect("/?merchantError=That%20merchant%20is%20no%20longer%20available.");
  }

  const existing = await prisma.merchantPolicy.findFirst({
    where: { merchantId, type },
    orderBy: { updatedAt: "desc" },
    select: { id: true },
  });

  if (existing) {
    await prisma.merchantPolicy.update({ where: { id: existing.id }, data: { content } });
  } else {
    await prisma.merchantPolicy.create({ data: { merchantId, type, content } });
  }

  revalidatePath("/");
  redirect(`/?merchant=${merchantId}`);
}
