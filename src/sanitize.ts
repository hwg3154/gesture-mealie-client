import DOMPurify from "dompurify";

const ALLOWED_TAGS = ["p", "br", "strong", "em", "b", "i", "ul", "ol", "li", "a", "img", "blockquote", "h1", "h2", "h3", "span"];

function isSafeMediaSrc(src: string): boolean {
  return src.startsWith("/api/media/") && !src.startsWith("//") && !src.toLowerCase().includes("javascript:");
}

function isHttpHref(href: string): boolean {
  if (href.startsWith("//") || href.trim() !== href) return false;
  try {
    const url = new URL(href, "https://cook.harrisongrant.org");
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function sanitizeStepHtml(dirty: string): string {
  const clean = DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ["href", "src", "alt", "title"],
    ALLOW_DATA_ATTR: false,
    FORBID_ATTR: ["style", "srcset"],
  });
  const doc = new DOMParser().parseFromString(`<div id="step-html">${clean}</div>`, "text/html");
  const root = doc.getElementById("step-html");
  if (!root) return "";
  for (const img of [...root.querySelectorAll("img")]) {
    const src = img.getAttribute("src") ?? "";
    img.removeAttribute("srcset");
    if (!isSafeMediaSrc(src)) img.remove();
  }
  for (const link of [...root.querySelectorAll("a")]) {
    const href = link.getAttribute("href") ?? "";
    if (!isHttpHref(href)) {
      link.removeAttribute("href");
    } else {
      link.setAttribute("href", href);
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
    }
  }
  return root.innerHTML;
}
