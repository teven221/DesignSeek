"use client";

import { useParams, useRouter } from "next/navigation";
import { ItemDetailPanel } from "@/components/item/ItemDetailPanel";

// Item detail route: renders the detail panel full-height for direct visits to /items/<id>;
// in-wall viewing opens inline within WallShell (no route change), this page is the direct-visit/refresh fallback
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
