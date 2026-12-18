import { redirect } from "next/navigation";

// 旧收藏集独立页已并入图墙单页浏览（upgrade-collections-gallery-browse task 3.4）：
// URL 语义保留，旧链接重定向到 ?collection=<id>，不 404（design D4）
export default async function CollectionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/?collection=${id}`);
}
