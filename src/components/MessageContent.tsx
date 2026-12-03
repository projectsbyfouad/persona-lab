import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface MessageContentProps {
  content: string;
  /** Plain text preserves line breaks; markdown renders headings, lists, emphasis, etc. */
  format?: "plain" | "markdown";
  /** Link and code colors for dark user bubbles vs light assistant/persona cards. */
  tone?: "light" | "dark";
}

/**
 * Renders chat message body text.
 *
 * Why: LLM persona and summary responses use markdown (headings, bullets, bold).
 * How: react-markdown with GFM for lists/tables; user input stays plain pre-wrapped text.
 */
export function MessageContent({
  content,
  format = "plain",
  tone = "light",
}: MessageContentProps) {
  if (format === "plain") {
    return <p className="whitespace-pre-wrap">{content}</p>;
  }

  const linkClass =
    tone === "dark"
      ? "font-medium text-orange-200 underline underline-offset-2 hover:text-white"
      : "font-medium text-orange-800 underline underline-offset-2 hover:text-orange-900 dark:text-orange-400 dark:hover:text-orange-300";

  const inlineCodeClass =
    tone === "dark"
      ? "rounded bg-white/15 px-1 py-0.5 font-mono text-[0.85em]"
      : "rounded bg-stone-200/70 px-1 py-0.5 font-mono text-[0.85em] text-stone-800 dark:bg-stone-700/70 dark:text-stone-200";

  const components: Components = {
    h1: ({ children }) => (
      <h3 className="mb-2 mt-4 text-base font-semibold first:mt-0">{children}</h3>
    ),
    h2: ({ children }) => (
      <h4 className="mb-2 mt-3 text-sm font-semibold first:mt-0">{children}</h4>
    ),
    h3: ({ children }) => (
      <h5 className="mb-1 mt-3 text-sm font-semibold first:mt-0">{children}</h5>
    ),
    h4: ({ children }) => (
      <h6 className="mb-1 mt-2 text-sm font-medium first:mt-0">{children}</h6>
    ),
    p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
    ul: ({ children }) => (
      <ul className="mb-2 list-disc space-y-1 pl-5 last:mb-0">{children}</ul>
    ),
    ol: ({ children }) => (
      <ol className="mb-2 list-decimal space-y-1 pl-5 last:mb-0">{children}</ol>
    ),
    li: ({ children }) => <li>{children}</li>,
    strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
    em: ({ children }) => <em className="italic">{children}</em>,
    blockquote: ({ children }) => (
      <blockquote
        className={`mb-2 border-l-2 pl-3 italic last:mb-0 ${
          tone === "dark" ? "border-white/30" : "border-stone-300 text-stone-600 dark:border-stone-600 dark:text-stone-400"
        }`}
      >
        {children}
      </blockquote>
    ),
    a: ({ children, href }) => (
      <a href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
        {children}
      </a>
    ),
    code: ({ children, className }) => {
      const isBlock = Boolean(className);
      if (isBlock) {
        return (
          <code
            className={`custom-scrollbar block overflow-x-auto rounded-lg p-3 font-mono text-[0.85em] ${
              tone === "dark" ? "bg-white/10" : "bg-stone-200/60 text-stone-800 dark:bg-stone-700/60 dark:text-stone-200"
            }`}
          >
            {children}
          </code>
        );
      }

      return <code className={inlineCodeClass}>{children}</code>;
    },
    pre: ({ children }) => <pre className="mb-2 last:mb-0">{children}</pre>,
    hr: () => (
      <hr className={`my-3 ${tone === "dark" ? "border-white/20" : "border-stone-200 dark:border-stone-700"}`} />
    ),
  };

  return (
    <div className="message-content">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
