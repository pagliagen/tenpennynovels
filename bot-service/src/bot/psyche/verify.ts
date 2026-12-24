/** Una frase della battuta: parlata o dentro un'azione tra asterischi. */
export interface Sentence { text: string; action: boolean }

export function splitSentences(content: string): Sentence[] {
  return content.split(/(\*[^*]+\*)/).flatMap((part) => {
    const action = part.startsWith('*') && part.endsWith('*') && part.length > 2;
    const body = (action ? part.slice(1, -1) : part).trim();
    return body ? (body.match(/[^.!?…]+[.!?…]*["»”']*/g) ?? [body]).map((s) => ({ text: s.trim(), action })).filter((s) => /\p{L}/u.test(s.text)) : [];
  });
}

export function joinSentences(sentences: Sentence[]): string {
  const blocks: Sentence[] = [];
  for (const s of sentences) {
    const last = blocks.at(-1);
    if (last && last.action === s.action) last.text += ` ${s.text}`;
    else blocks.push({ ...s });
  }
  return blocks.map((b) => (b.action ? `*${b.text}*` : b.text)).join(' ');
}
