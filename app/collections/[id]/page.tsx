import { redirect } from "next/navigation";

// The old collection page was merged into the wall's single-page browsing:
// the URL is kept and old links redirect to ?collection=<id> instead of 404
export default async function CollectionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/?collection=${id}`);
}
