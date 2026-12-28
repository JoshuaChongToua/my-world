import { Suspense } from "react";
import type { Metadata } from "next";
import { MuseumExperience } from "@/components/museum/MuseumExperience";

interface MuseumPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: MuseumPageProps): Promise<Metadata> {
  const { slug } = await params;
  return {
    title: `${slug} — Musée 3D | My World`,
    description: `Exploration 3D navigable des fragments du monde ${slug}.`,
  };
}

export default async function WorldMuseumPage({ params }: MuseumPageProps) {
  const { slug } = await params;

  return (
    <Suspense
      fallback={
        <main className="flex h-screen w-screen items-center justify-center bg-[#020106]">
          <p className="font-[var(--font-space)] text-[11px] uppercase tracking-[0.28em] text-white/65">
            Ouverture de la galerie…
          </p>
        </main>
      }
    >
      <MuseumExperience worldSlug={decodeURIComponent(slug)} />
    </Suspense>
  );
}
