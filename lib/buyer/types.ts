export type BuyerIntent = {
  raw: string;
  category?: string;
  keywords: string[];
  maxPrice?: number;
  minPrice?: number;
  currency?: string;
  variant?: string;
  quantity?: number;
};

export type BuyerRecommendation = {
  productId: string;
  name: string;
  brand?: string | null;
  category?: string | null;
  price: string; // decimal as string
  currency: string;
  stock: number;
  variants: { name: string; value: string; available: boolean; stock: number }[];
  explanation: string;
};

export type BuyerResult = {
  intent: BuyerIntent;
  recommendations: BuyerRecommendation[];
  clarification?: string;
};
