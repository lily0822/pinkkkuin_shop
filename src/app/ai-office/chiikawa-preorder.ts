export const chiikawaSeriesName = "吉伊卡哇 12/18 新品";
export const chiikawaCollection = "https://chiikawamarket.jp/collections/20261218";
export const chiikawaCollectionCount = { pages: 1, products: 14 };
export const chiikawaCharmJpy = 770;
export const chiikawaCharmName = "吉伊卡哇橡膠吊飾";
export const chiikawaCharmOriginal = "ちいかわ ラバーストラップキーホルダー";

export function priceFromYen(jpy: number) {
  return Math.round(jpy * 3 / 100) * 10;
}

// Official galleries reviewed from the collection's eight character detail pages.
const roles = [
  {
    "id": "4571609419914",
    "ja": "ちいかわ",
    "zh": "吉伊卡哇",
    "files": [
      "4571609419914_2_34b9c487-3321-4f8d-b943-6f006cf2d82e.jpg?v=1796088313",
      "image_1_912914ab-8920-4ccd-bb6a-9e9061aa138d.jpg?v=1796088177",
      "image_2_ae2523f1-5f6a-435d-bf87-a5fd1bbb837a.jpg?v=1796088177",
      "image_3_a31e2ee7-5123-4fd4-b240-8aabd30bac8f.jpg?v=1796088177",
      "image_4_61de118f-b619-4636-8fbd-aa4982ce30b7.jpg?v=1796088177",
      "4571609419914_2.jpg?v=1796088170",
      "4571609419914_3.jpg?v=1796088170",
      "4571609419914_1.jpg?v=1796088170"
    ]
  },
  {
    "id": "4571609419969",
    "ja": "ハチワレ",
    "zh": "小八",
    "files": [
      "4571609419969_1.jpg?v=1796088239",
      "image_1_aaad10a6-ed30-4d7d-a916-4557511a4b38.jpg?v=1796088277",
      "image_2_57142e8b-7a63-4185-927b-d523fe09bf90.jpg?v=1796088277",
      "image_3_76b89363-e720-42e4-bd7c-892fb1e5ffe4.jpg?v=1796088277",
      "image_4_e4b850d1-4029-4cf0-a524-fc8fa24af3bb.jpg?v=1796088277",
      "4571609419969_1_a437b8f7-e4d8-4d63-8c76-37fa5f2f3a00.jpg?v=1796088294",
      "4571609419969_2.jpg?v=1796088239"
    ]
  },
  {
    "id": "4571609419983",
    "ja": "うさぎ",
    "zh": "烏薩奇",
    "files": [
      "4571609419983_1.jpg?v=1796088343",
      "image_1_1d5e45f4-1d30-493b-ab44-a3840f0b849f.jpg?v=1796088343",
      "image_2_35182806-0117-47b0-b68c-5c0397b47b7c.jpg?v=1796088343",
      "image_3_f7024bce-ce5c-4a8c-81db-908f0e54e221.jpg?v=1796088343",
      "image_4_68448203-5a9e-4667-a274-93c191851de0.jpg?v=1796088343",
      "4571609419983_1_00a582c7-4066-4595-a26a-77c0feafb797.jpg?v=1796088351",
      "4571609419983_2.jpg?v=1796088343"
    ]
  },
  {
    "id": "4571609419945",
    "ja": "モモンガ",
    "zh": "小桃鼠",
    "files": [
      "4571609419945_1.jpg?v=1796088887",
      "image_1_79d1382a-dfdc-423e-a965-636677f181e3.jpg?v=1796088887",
      "image_2_bf1d98eb-c6f2-4ec4-9cf5-219e9f0ecea4.jpg?v=1796088887",
      "image_3_eb419ab0-bbed-4691-bcba-de1209694a41.jpg?v=1796088887",
      "image_4_0863b950-3843-490f-80c4-c8c65e09201e.jpg?v=1796088887",
      "4571609419945_1_5d051a51-c26e-4738-ac52-f30642f87460.jpg?v=1796088899",
      "4571609419945_2.jpg?v=1796088887"
    ]
  },
  {
    "id": "4571609419938",
    "ja": "くりまんじゅう",
    "zh": "栗子饅頭",
    "files": [
      "4571609419938_1.jpg?v=1796088920",
      "image_1_b8c38df7-27d7-43cb-94d3-3959d8655bae.jpg?v=1796088920",
      "image_2_4c925530-9597-4d48-b48e-d7fe141e2ce2.jpg?v=1796088920",
      "image_3_b262a6d4-4303-4882-b7e1-28ec45da0ce5.jpg?v=1796088920",
      "image_4_92663dc8-4e0f-4bf0-9021-6d9aedde0181.jpg?v=1796088920",
      "4571609419938_1_3e73300e-6bc1-4eb7-bf7c-4f4a93443dfa.jpg?v=1796088929",
      "4571609419938_2.jpg?v=1796088920"
    ]
  },
  {
    "id": "4571609420019",
    "ja": "ラッコ",
    "zh": "海獺",
    "files": [
      "4571609420019_1.jpg?v=1796088951",
      "image_1_b75e19fe-261a-4d77-aef4-698031212887.jpg?v=1796088951",
      "image_2_ea215fe4-fed2-4ee8-87d9-20ce32abf8df.jpg?v=1796088951",
      "image_3_54c34df7-2359-4f7a-8e7d-a7199d5aff3b.jpg?v=1796088951",
      "image_4_351c2327-fd25-4599-b925-b11bd0e1d966.jpg?v=1796088951",
      "4571609420019_1_61295fdc-7b3c-46d2-9bc7-e093b6f22944.jpg?v=1796088957",
      "4571609420019_2.jpg?v=1796088951"
    ]
  },
  {
    "id": "4571609419990",
    "ja": "シーサー",
    "zh": "風獅爺",
    "files": [
      "4571609419990_1.jpg?v=1796088977",
      "image_1_b291b08a-5e34-47e3-98c0-015c450823e3.jpg?v=1796088977",
      "image_2_579554b3-ff48-4bd8-b17c-3df6d5dd519d.jpg?v=1796088977",
      "image_3_3d09b662-3112-435f-9546-bde0136cc4c1.jpg?v=1796088977",
      "image_4_5b70a84a-eb86-4326-9aa7-262ac13a119c.jpg?v=1796088977",
      "4571609419990_1_c4752a28-ad04-4031-9596-302c13889bab.jpg?v=1796088986",
      "4571609419990_2.jpg?v=1796088977"
    ]
  },
  {
    "id": "4571609419976",
    "ja": "古本屋",
    "zh": "古本屋",
    "files": [
      "4571609419976_1.jpg?v=1796089034",
      "image_1_8d7e8a84-b5a3-4c97-8730-f2dbfb95837c.jpg?v=1796089034",
      "image_2_25b0888d-5488-46e2-b54d-7f6cddb7ee1b.jpg?v=1796089034",
      "image_3_632c8fa5-577f-4174-b587-0aa2b28f6147.jpg?v=1796089034",
      "image_4_222d263c-5eb5-4795-9c51-214314dfa5b4.jpg?v=1796089034",
      "4571609419976_1_6673b0da-6522-4643-aa21-675e355e9490.jpg?v=1796089040",
      "4571609419976_2.jpg?v=1796089034"
    ]
  }
];

export const chiikawaCharmRoles = roles.map(({ id, ja, zh, files }) => ({
  id, ja, zh,
  url: `https://chiikawamarket.jp/products/${id}`,
  images: files.map((file) => `https://chiikawamarket.jp/cdn/shop/files/${file}`),
}));

export const chiikawaCollectionItems = [
  ["4571609413806", "福神栗子饅頭與阿龜吊飾組"],
  ["4571609413790", "變溫柔的烏薩奇與御守組"],
  ...chiikawaCharmRoles.map((role) => [role.id, `${chiikawaCharmName}（${role.zh}）`]),
  ["4571609412267", "吉伊卡哇與腳踏車"],
  ["4571609412274", "小八與腳踏車"],
  ["4571609413806-01", "福神栗子饅頭與阿龜吊飾組（預約）"],
  ["4571609413790-01", "變溫柔的烏薩奇與御守組（預約）"],
].map(([id, name]) => ({ id, name, url: `${chiikawaCollection}/products/${id}` }));
