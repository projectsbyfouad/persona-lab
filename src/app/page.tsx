import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Home — Persona Lab",
  description: "Synthetic user research with AI personas",
};

const sections = [
  {
    title: "Persona library",
    href: "/personas",
    description:
      "Browse fictional users with distinct backgrounds, values, preferences, and pain points. Add new personas or refine existing ones for your studies.",
    cta: "Open persona library",
  },
  {
    title: "Research",
    href: "/research",
    description:
      "Start a study with selected personas, ask questions, chat one-on-one, and review grouped summaries of how different viewpoints respond.",
    cta: "Go to research",
  },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-16">
      <section className="rounded-[2rem] border border-stone-200 bg-white px-8 py-12 shadow-sm dark:border-stone-700 dark:bg-stone-900 md:px-12 md:py-16">
        <p className="text-sm font-medium uppercase tracking-[0.25em] text-honey-bronze dark:text-metallic-gold">
          Synthetic user research
        </p>
        <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-stone-900 dark:text-stone-100 md:text-5xl">
          Explore ideas through fictional user perspectives
        </h1>
        <p className="mt-5 max-w-2xl text-lg leading-8 text-stone-600 dark:text-stone-400">
          Persona Lab helps you stress-test ideas, products, designs, and
          messaging by collecting reactions from a library of distinct
          fictional personas. Use it as a creative thinking aid—not a
          substitute for real user research.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">Where to go</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {sections.map((section) => (
            <article
              key={section.href}
              className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm dark:border-stone-700 dark:bg-stone-900"
            >
              <h3 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
                {section.title}
              </h3>
              <p className="mt-2 text-sm leading-6 text-stone-600 dark:text-stone-400">
                {section.description}
              </p>
              <Link
                href={section.href}
                className="mt-4 inline-flex rounded-full bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-700 focus-visible:outline-offset-4 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
              >
                {section.cta}
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-10 rounded-2xl border border-stone-200 bg-stone-50 p-6 dark:border-stone-700 dark:bg-stone-800/50">
        <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
          How it fits together
        </h2>
        <ol className="mt-3 space-y-2 text-sm leading-6 text-stone-600 dark:text-stone-400">
          <li>1. Browse or add personas that represent different viewpoints.</li>
          <li>2. Start a research session and choose who should respond.</li>
          <li>3. Ask questions, chat one-on-one, or request a grouped summary.</li>
        </ol>
      </section>
    </div>
  );
}
