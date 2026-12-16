export type SourceProduct = {
  sourceUrl: string;
  originalName: string;
  jpy: number | null;
  images: string[];
  variants: { name: string; image: string; jpy?: number | null }[];
  incomplete: string[];
};

export type ProductImportLookup =
  | { kind: "collection"; urls: string[]; pages: string[]; total: number | null }
  | { kind: "product"; product: SourceProduct };

export const IMPORT_LIMIT = 24;
export const MAX_IMPORT_IMAGES = 12;

// Reference snapshot from the official product gallery, available if live HTML is rate limited.
export const chiikawaGallerySample: SourceProduct = {
  sourceUrl: "https://chiikawamarket.jp/products/4571609419976",
  originalName: "ちいかわ ラバーストラップキーホルダー（古本屋）",
  jpy: 770,
  variants: [{ name: "古本屋", image: "" }],
  incomplete: [],
  images: [
    "4571609419976_1.jpg?v=1796089034",
    "image_1_8d7e8a84-b5a3-4c97-8730-f2dbfb95837c.jpg?v=1796089034",
    "image_2_25b0888d-5488-46e2-b54d-7f6cddb7ee1b.jpg?v=1796089034",
    "image_3_632c8fa5-577f-4174-b587-0aa2b28f6147.jpg?v=1796089034",
    "image_4_222d263c-5eb5-4795-9c51-214314dfa5b4.jpg?v=1796089034",
    "4571609419976_1_6673b0da-6522-4643-aa21-675e355e9490.jpg?v=1796089040",
    "4571609419976_2.jpg?v=1796089034",
  ].map((path) => `https://chiikawamarket.jp/cdn/shop/files/${path}`),
};
