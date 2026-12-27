/** Testo senza tag HTML, per anteprime e controlli «è vuoto». Non è un sanificatore. */
export function stripTags(html: string): string {
  let text = html;
  let previous: string;
  do {
    previous = text;
    text = text.replace(/<[^<>]*>/g, '');
  } while (text !== previous);
  return text;
}
