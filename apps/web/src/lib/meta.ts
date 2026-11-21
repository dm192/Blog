import { useEffect } from "react";

function setMeta(attribute: "name" | "property", key: string, value: string | undefined): void {
  if (!value) return;
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute("content", value);
}

export interface PageMeta {
  title?: string | undefined;
  description?: string | undefined;
  image?: string | undefined;
}

/** Client-side document metadata. The server already renders RSS and sitemap. */
export function usePageMeta({ title, description, image }: PageMeta): void {
  useEffect(() => {
    if (title) {
      document.title = title;
      setMeta("property", "og:title", title);
      setMeta("name", "twitter:title", title);
    }
    if (description) {
      setMeta("name", "description", description);
      setMeta("property", "og:description", description);
      setMeta("name", "twitter:description", description);
    }
    if (image) {
      setMeta("property", "og:image", image);
      setMeta("name", "twitter:image", image);
    }
    setMeta("property", "og:type", "website");
    setMeta("name", "twitter:card", "summary_large_image");
    return () => {
      // Keep the last metadata when navigating away; the next page overwrites it.
    };
  }, [title, description, image]);
}
