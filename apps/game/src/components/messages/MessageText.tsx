/**
 * Testo di un messaggio con `[b][i][u]`, link sicuri ed evidenziazione della ricerca.
 * Costruisce elementi React (mai HTML): vedi `lib/messages/messageFormat.ts`.
 */

'use client';

import { Fragment } from 'react';

import { parseMessage, splitByQuery, type MessageNode } from '@/lib/messages/messageFormat';

function Highlighted({ text, query }: { text: string; query: string }): JSX.Element {
  return (
    <>
      {splitByQuery(text, query).map((part, i) =>
        part.match ? <mark key={i}>{part.text}</mark> : <Fragment key={i}>{part.text}</Fragment>
      )}
    </>
  );
}

function renderNodes(nodes: MessageNode[], query: string): JSX.Element[] {
  return nodes.map((node, i) => {
    switch (node.type) {
      case 'text':
        return <Highlighted key={i} text={node.value} query={query} />;
      case 'link':
        return (
          <a key={i} href={node.url} target="_blank" rel="noopener noreferrer">
            <Highlighted text={node.label} query={query} />
          </a>
        );
      case 'b':
        return <strong key={i}>{renderNodes(node.children, query)}</strong>;
      case 'i':
        return <em key={i}>{renderNodes(node.children, query)}</em>;
      case 'u':
        return <u key={i}>{renderNodes(node.children, query)}</u>;
    }
  });
}

export function MessageText({ text, query = '' }: { text: string; query?: string }): JSX.Element {
  return <>{renderNodes(parseMessage(text), query)}</>;
}
