"use client";

import { useParams, useRouter } from "next/navigation";
import { ItemDetailPanel } from "@/components/item/ItemDetailPanel";

// 条目详情路由（task 3.5）：直接访问 /items/<id> 时以整页高度渲染详情面板；
// 图墙内的查看在 WallShell 中内嵌打开（不跳路由），此页为直达/刷新兜底
export function ItemDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = Number(params.id);

  return (
    <div className="h-screen">
      <ItemDetailPanel
        itemId={id}
        onClose={() => router.push("/")}
        onNavigate={(nextId) => router.push(`/items/${nextId}`)}
      />
    </div>
  );
}
