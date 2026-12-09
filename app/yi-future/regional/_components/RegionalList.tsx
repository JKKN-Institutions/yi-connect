import Link from "next/link";
import type { RmChapter } from "@/lib/yi-future/auth/rm-scope";

/** Chapter picker + pager shared by the RM teams and delegates pages. */
export function ChapterChips({
  basePath,
  chapters,
  current,
}: {
  basePath: string;
  chapters: RmChapter[];
  current: string | null;
}) {
  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-xs ${
      active
        ? "border-navy bg-navy text-white"
        : "border-navy/20 bg-white text-navy hover:border-navy/50"
    }`;
  return (
    <div className="flex flex-wrap gap-2">
      <Link href={basePath} className={chip(current === null)}>
        All my chapters
      </Link>
      {chapters.map((c) => (
        <Link
          key={c.id}
          href={`${basePath}?chapter=${c.id}`}
          className={chip(current === c.id)}
        >
          {c.name}
        </Link>
      ))}
    </div>
  );
}

export function Pager({
  basePath,
  chapter,
  page,
  total,
  pageSize,
}: {
  basePath: string;
  chapter: string | null;
  page: number;
  total: number;
  pageSize: number;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const href = (p: number) => {
    const qs = new URLSearchParams();
    if (chapter) qs.set("chapter", chapter);
    if (p > 1) qs.set("page", String(p));
    const s = qs.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  return (
    <div className="flex items-center justify-between text-sm text-navy/70">
      <span>
        {total.toLocaleString("en-IN")} in all · page {Math.min(page, pages)} of {pages}
      </span>
      <span className="flex gap-3">
        {page > 1 && (
          <Link className="underline" href={href(page - 1)}>
            Previous
          </Link>
        )}
        {page < pages && (
          <Link className="underline" href={href(page + 1)}>
            Next
          </Link>
        )}
      </span>
    </div>
  );
}
