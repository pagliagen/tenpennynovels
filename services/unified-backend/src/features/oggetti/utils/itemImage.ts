/** `image` nel catalogo è solo il nome del file: gli artefatti stanno in apps/game/public/artifacts/items/ */
export function itemImageUrl(item: { imageUrl?: string | null; image?: string | null } | null | undefined): string | undefined {
  if (item?.imageUrl) return item.imageUrl;
  return item?.image ? `/artifacts/items/${item.image}` : undefined;
}
