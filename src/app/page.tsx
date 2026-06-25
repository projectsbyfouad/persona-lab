import Link from "next/link";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-16">
      <section className="rounded-[2rem] border border-stone-200 bg-white px-8 py-12 shadow-sm md:px-12 md:py-16">
        <p className="text-sm font-medium uppercase tracking-[0.25em] text-amber-700">
          Synthetic user research
        </p>
        <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-stone-900 md:text-5xl">
          Explore ideas through dozens of AI personas
        </h1>
        <p className="mt-5 max-w-2xl text-lg leading-8 text-stone-600">
          Persona Lab stores structured fictional users in PostgreSQL, simulates
          their reactions with OpenAI, and supports both manual chats and grouped
          synthesis reports within the same research session.
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/research"
            className="rounded-full bg-stone-900 px-5 py-3 text-sm font-medium text-white transition hover:bg-stone-700 focus-visible:outline-offset-4"
          >
            Start research
          </Link>
          <Link
            href="/personas"
            className="rounded-full border border-stone-300 px-5 py-3 text-sm font-medium text-stone-800 transition hover:border-stone-400 hover:bg-stone-50 hover:text-stone-900 focus-visible:outline-offset-4"
          >
            Browse personas
          </Link>
        </div>
      </section>

      <section className="mt-10 grid gap-4 md:grid-cols-3">
        {[
          {
            title: "Structured personas",
            body: "Age, gender, values, preferences, and more — queryable and comparable across experiments.",
          },
          {
            title: "OpenAI simulation",
            body: "Chat with personas one-on-one, or ask all of them the same question for a grouped synthesis report.",
          },
          {
            title: "Railway deployment",
            body: "Next.js on Railway with managed Postgres and environment-based configuration.",
          },
        ].map((item) => (
          <article
            key={item.title}
            className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
          >
            <h2 className="text-lg font-semibold text-stone-900">{item.title}</h2>
            <p className="mt-2 text-sm leading-6 text-stone-600">{item.body}</p>
          </article>
        ))}
      </section>
    </div>
  );
}
