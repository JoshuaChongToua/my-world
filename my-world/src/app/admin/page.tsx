import type { Metadata } from "next";
import { AdminPortal } from "@/components/admin/AdminPortal";

export const metadata: Metadata = {
  title: "Admin | My World",
  description: "Back-office sécurisé pour la gestion des Worlds et Fragments.",
};

export default function AdminPage() {
  return <AdminPortal />;
}
