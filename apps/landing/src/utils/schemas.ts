/**
 * SEO Schema Definitions
 *
 * JSON-LD per la homepage e il percorso di navigazione dei crediti.
 *
 * @module utils/schemas
 */

/**
 * Organization Schema
 *
 * Identifies TenPennyNovels organization for search engines.
 *
 * @constant
 */
export const organizationSchema = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": "https://tenpennynovels.com/#organization",
  "name": "Ten Penny Novels",
  "url": "https://tenpennynovels.com",
  "logo": {
    "@type": "ImageObject",
    "url": "https://tenpennynovels.com/images/title.png",
    "width": 512,
    "height": 512
  },
  "description": "Gioco di ruolo online ambientato nella Londra Vittoriana. Esperienza GDR Call of Cthulhu via chat con narrazione stile Agatha Christie.",
  "contactPoint": {
    "@type": "ContactPoint",
    "email": "privacy@tenpennynovels.com",
    "contactType": "customer support"
  }
};

/**
 * WebSite Schema
 *
 * Identifies website metadata and search functionality.
 *
 * @constant
 */
export const websiteSchema = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": "https://tenpennynovels.com/#website",
  "name": "Ten Penny Novels",
  "url": "https://tenpennynovels.com",
  "inLanguage": "it",
  "publisher": {
    "@id": "https://tenpennynovels.com/#organization"
  },
  "potentialAction": {
    "@type": "SearchAction",
    "target": {
      "@type": "EntryPoint",
      "urlTemplate": "https://documenti.tenpennynovels.com/search?q={search_term_string}"
    },
    "query-input": "required name=search_term_string"
  }
};

/**
 * WebApplication Schema
 *
 * Defines TenPennyNovels as a web application game.
 *
 * @constant
 */
export const webApplicationSchema = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  "name": "Ten Penny Novels - Londra Vittoriana",
  "url": "https://tenpennynovels.com",
  "applicationCategory": "Game",
  "applicationSubCategory": "Role-Playing Game",
  "description": "Ten Penny Novels è un gioco di ruolo horror investigativo PvE, ambientato nella Londra vittoriana del 1895.",
  "operatingSystem": "Web Browser",
  "offers": {
    "@type": "Offer",
    "price": "0",
    "priceCurrency": "EUR"
  },
  "genre": ["Horror", "Mystery", "Victorian Era", "Role-Playing Game"],
  "gamePlatform": "Web",
  "inLanguage": "it"
};

/**
 * Homepage Schema
 *
 * Combined schema for homepage with all metadata.
 *
 * @constant
 */
export const homeSchema = {
  "@context": "https://schema.org",
  "@graph": [
    organizationSchema,
    websiteSchema,
    webApplicationSchema
  ]
};

/**
 * Create Breadcrumb Schema
 *
 * Generate breadcrumb navigation schema for pages.
 *
 * @param {Array<{name: string, url: string}>} items - Breadcrumb items
 * @returns {Object} Breadcrumb schema object
 *
 * @example
 * ```typescript
 * const breadcrumb = createBreadcrumbSchema([
 *   { name: "Home", url: "https://tenpennynovels.com/" },
 *   { name: "Privacy", url: "https://tenpennynovels.com/privacy/" }
 * ]);
 * ```
 */
export const createBreadcrumbSchema = (items: Array<{ name: string; url: string }>) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": items.map((item, index) => ({
    "@type": "ListItem",
    "position": index + 1,
    "name": item.name,
    "item": item.url
  }))
});

/**
 * Credits Page Breadcrumb
 *
 * @constant
 */
export const creditsBreadcrumb = createBreadcrumbSchema([
  { name: "Home", url: "https://tenpennynovels.com/" },
  { name: "Crediti", url: "https://tenpennynovels.com/credits/" }
]);
