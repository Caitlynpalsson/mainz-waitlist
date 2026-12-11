/** Keyword match for a stand-in photo. A farmer's own photo is chosen before this runs. */
const RULES: { key: string; test: RegExp }[] = [
  { key: 'jam', test: /\b(?:jam|jelly|preserves|marmalade)\b/ },
  { key: 'eggs', test: /\beggs?\b/ },
  { key: 'honey', test: /\bhoney(?:comb)?\b/ },
  { key: 'peaches', test: /\b(?:peaches?|nectarines?)\b/ },
  { key: 'apples', test: /\bapples?\b/ },
  { key: 'berries', test: /\b(?:berr(?:y|ies)|strawberr(?:y|ies)|blueberr(?:y|ies)|raspberr(?:y|ies)|blackberr(?:y|ies))\b/ },
  { key: 'cheese', test: /\b(?:cheese|cheddar|gouda)\b/ },
  { key: 'milk', test: /\b(?:milk|dairy|yogurt|cream|butter)\b/ },
  { key: 'chicken', test: /\b(?:chicken|poultry)\b/ },
  { key: 'pork', test: /\b(?:lamb|pork|bacon|sausage)\b/ },
  { key: 'beef', test: /\b(?:beef|steak|brisket|roast|burger|meat)\b/ },
  { key: 'tomatoes', test: /\btomatoes?\b/ },
  { key: 'pumpkin', test: /\b(?:squash|pumpkin|zucchini)\b/ },
  { key: 'bread', test: /\b(?:bread|loaf|baked|pastry|muffin|biscuit)\b/ },
  { key: 'flowers', test: /\b(?:flowers?|bouquet|tulips?|roses?|lavender)\b/ },
  { key: 'herbs', test: /\b(?:herbs?|basil|mint|rosemary|thyme|parsley|cilantro)\b/ },
  { key: 'greens', test: /\b(?:lettuce|kale|spinach|greens|salad|vegetables?|chard|arugula)\b/ },
];

export function stockMatchKey(name: string, category = ''): string {
  const text = `${name} ${category}`.toLowerCase();
  const hit = RULES.find((rule) => rule.test.test(text));
  return hit ? hit.key : 'produce';
}
