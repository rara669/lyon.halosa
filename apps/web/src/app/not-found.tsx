import type { Metadata } from "next";
import { Fallback } from "@/components/Fallback";

export const metadata: Metadata = { title: "Page introuvable" };

export default function NotFound() {
  return (
    <Fallback
      title="Voie inconnue"
      caption="Page demandée"
      lede={
        <p>
          Aucun départ depuis cette adresse : la page a changé de nom ou n&apos;a jamais existé.
          Les données, elles, continuent d&apos;arriver.
        </p>
      }
      row={{
        key: "404",
        time: null,
        label: "Page demandée",
        value: "404",
        detail: "Adresse absente du plan du site",
        state: { tone: "off", label: "Introuvable" },
      }}
    />
  );
}
