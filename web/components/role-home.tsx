import Link from "next/link";

type RoleHomeProps = {
  title: string;
  body: string;
  actionLabel: string;
  actionHref: string;
};

export function RoleHome({
  title,
  body,
  actionLabel,
  actionHref,
}: RoleHomeProps) {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-page-title font-bold text-ink">{title}</h1>
        <p className="mt-2 text-muted">{body}</p>
      </header>

      <Link
        href={actionHref}
        className="flex min-h-touch w-full items-center justify-center rounded-md bg-accent px-4 text-body font-bold text-white"
      >
        {actionLabel}
      </Link>
    </div>
  );
}
