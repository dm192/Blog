import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@deyloom/react";
import { useEffect, useState, type RefObject } from "react";
import { cn } from "../../lib/format";

export interface TocHeading {
  id: string;
  text: string;
  level: 2 | 3;
}

export function useToc(
  articleRef: RefObject<HTMLElement | null>,
  contentKey: string,
): { headings: TocHeading[]; activeId: string } {
  const [headings, setHeadings] = useState<TocHeading[]>([]);
  const [activeId, setActiveId] = useState("");

  useEffect(() => {
    const article = articleRef.current;
    if (!article) return;
    const nodes = Array.from(article.querySelectorAll<HTMLElement>("h2[id], h3[id]"));
    setHeadings(
      nodes.map((node) => ({
        id: node.id,
        text: (node.textContent ?? "").trim(),
        level: node.tagName === "H2" ? 2 : 3,
      })),
    );
  }, [articleRef, contentKey]);

  useEffect(() => {
    if (headings.length === 0) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      let current = headings[0]?.id ?? "";
      for (const heading of headings) {
        const element = document.getElementById(heading.id);
        if (element && element.getBoundingClientRect().top <= 150) current = heading.id;
      }
      setActiveId(current);
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [headings]);

  return { headings, activeId };
}

const jumpTo = (id: string) => {
  const element = document.getElementById(id);
  if (!element) return;
  element.scrollIntoView({ behavior: "smooth", block: "start" });
  window.history.replaceState(null, "", `#${id}`);
};

export function Toc({ headings, activeId }: { headings: TocHeading[]; activeId: string }) {
  if (headings.length === 0) return null;
  return (
    <nav className="toc" aria-label="文章目录">
      <p className="toc__title">本页目录</p>
      <ol className="toc__list">
        {headings.map((heading) => (
          <li key={heading.id} className={cn("toc__item", `toc__item--h${heading.level}`)}>
            <a
              href={`#${heading.id}`}
              className={cn("toc__link", activeId === heading.id && "is-active")}
              onClick={(event) => {
                event.preventDefault();
                jumpTo(heading.id);
              }}
            >
              {heading.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function MobileToc({ headings }: { headings: TocHeading[] }) {
  if (headings.length === 0) return null;
  return (
    <div className="mobile-toc">
      <Accordion type="single" collapsible>
        <AccordionItem value="toc">
          <AccordionTrigger>文章目录 · {headings.length} 节</AccordionTrigger>
          <AccordionContent>
            <ol className="toc__list">
              {headings.map((heading) => (
                <li key={heading.id} className={cn("toc__item", `toc__item--h${heading.level}`)}>
                  <a
                    href={`#${heading.id}`}
                    className="toc__link"
                    onClick={(event) => {
                      event.preventDefault();
                      jumpTo(heading.id);
                    }}
                  >
                    {heading.text}
                  </a>
                </li>
              ))}
            </ol>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  );
}
