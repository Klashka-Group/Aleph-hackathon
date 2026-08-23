import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";

/**
 * Compact markdown rendering for chat bubbles — the model's replies often
 * use **bold**, lists, and inline code. Overrides strip default browser
 * margins so it still reads naturally inside a small bubble instead of like
 * a full article. Safe to feed partial/still-streaming markdown: an
 * unclosed `**` just renders as literal text until the closing marker
 * arrives on a later chunk.
 */

const components: Components = {
  p: ({ children }) => <p className="[&:not(:last-child)]:mb-2">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  // Fenced blocks (```json ... ```) get a "language-*" class from rehype;
  // inline `code` doesn't — render each as a different shape (block vs. chip).
  code: ({ className, children }) => {
    if (typeof className === "string" && className.startsWith("language-")) {
      return <code className="font-mono text-xs">{children}</code>;
    }
    return (
      <code className="rounded bg-black/10 px-1 py-0.5 font-mono text-[0.85em] dark:bg-white/10">{children}</code>
    );
  },
  pre: ({ children }) => (
    <pre className="mb-2 overflow-x-auto rounded-md bg-black/10 p-2 last:mb-0 dark:bg-white/10">{children}</pre>
  ),
  ul: ({ children }) => <ul className="mb-2 list-disc space-y-0.5 pl-4 last:mb-0">{children}</ul>,
  ol: ({ children }) => <ol className="mb-2 list-decimal space-y-0.5 pl-4 last:mb-0">{children}</ol>,
  li: ({ children }) => <li>{children}</li>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
      {children}
    </a>
  ),
};

export function MarkdownText({ text }: { text: string }) {
  return (
    <div className="[&>*:last-child]:mb-0">
      <ReactMarkdown components={components}>{text}</ReactMarkdown>
    </div>
  );
}
