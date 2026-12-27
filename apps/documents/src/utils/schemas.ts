/**
 * SEO Schema Definitions
 *
 * JSON-LD per le pagine dei documenti: articolo e percorso di navigazione.
 *
 * @module utils/schemas
 */

import { DOCUMENT_TYPE_CONFIGS, type DocumentType } from '@/types/document';

/**
 * Etichetta leggibile del tipo. I due ternari che c'erano prima etichettavano
 * come "Regolamento" qualunque tipo diverso da ambientazione.
 */
function documentTypeLabel(type: string): string {
  return DOCUMENT_TYPE_CONFIGS[type as DocumentType]?.label ?? type;
}

/**
 * Create Article Schema (for Documents)
 *
 * Generate Article schema for document pages with complete metadata.
 *
 * @param {Object} document - Document data
 * @returns {Object} Article schema object
 *
 * @example
 * ```typescript
 * const schema = createArticleSchema({
 *   title: "Londra Vittoriana",
 *   description: "Guida alla Londra del 1890",
 *   type: "ambientazione",
 *   path: "introduzione/londra",
 *   createdAt: new Date("2026-01-15"),
 *   lastUpdated: new Date("2026-03-20"),
 *   content: "..."
 * });
 * ```
 */
export function createArticleSchema(document: {
  title: string;
  description: string;
  type: string;
  path: string;
  createdAt: Date;
  lastUpdated?: Date;
  content?: string;
}): object {
  const url = `https://documenti.tenpennynovels.com/${document.type}/${document.path}`;

  return {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `${url}#article`,
    "headline": document.title,
    "description": document.description,
    "url": url,
    "mainEntityOfPage": {
      "@type": "WebPage",
      "@id": url
    },
    "datePublished": document.createdAt.toISOString(),
    "dateModified": (document.lastUpdated || document.createdAt).toISOString(),
    "author": {
      "@id": "https://tenpennynovels.com/#organization"
    },
    "publisher": {
      "@id": "https://tenpennynovels.com/#organization"
    },
    "image": {
      "@type": "ImageObject",
      "url": "https://tenpennynovels.com/images/og_image.png",
      "width": 1200,
      "height": 630
    },
    "articleSection": documentTypeLabel(document.type),
    "wordCount": document.content ? document.content.split(/\s+/).length : undefined,
    "inLanguage": "it-IT"
  };
}

/**
 * Create Hierarchical Breadcrumb Schema (for Documents)
 *
 * Generate breadcrumb schema for hierarchical document paths.
 *
 * @param {string} type - Document type (ambientazione/regolamento)
 * @param {string[]} pathSegments - Path segments array
 * @param {string[]} titles - Title for each segment
 * @returns {Object} BreadcrumbList schema object
 *
 * @example
 * ```typescript
 * const schema = createDocumentBreadcrumbSchema(
 *   'ambientazione',
 *   ['introduzione', 'londra'],
 *   ['Introduzione', 'Londra Vittoriana']
 * );
 * // Generates:
 * // Home → Ambientazione → Introduzione → Londra Vittoriana
 * ```
 */
export function createDocumentBreadcrumbSchema(
  type: string,
  pathSegments: string[],
  titles: string[]
): object {
  const BASE_URL = 'https://documenti.tenpennynovels.com';

  const items = [
    {
      "@type": "ListItem",
      "position": 1,
      "name": "Home",
      "item": BASE_URL
    },
    {
      "@type": "ListItem",
      "position": 2,
      "name": documentTypeLabel(type),
      "item": `${BASE_URL}/${type}`
    },
    ...pathSegments.map((segment, idx) => ({
      "@type": "ListItem",
      "position": idx + 3,
      "name": titles[idx] || segment,
      "item": `${BASE_URL}/${type}/${pathSegments.slice(0, idx + 1).join('/')}`
    }))
  ];

  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": items
  };
}
