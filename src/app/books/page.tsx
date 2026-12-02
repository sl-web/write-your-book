import { Shelf } from "@/components/Shelf";
import { listBooks } from "@/lib/repo";
import { TEMPLATES } from "@/lib/templates";

export const dynamic = "force-dynamic";

export default function BooksPage() {
  const books = listBooks();
  const templates = TEMPLATES.map((t) => ({
    id: t.id,
    name: t.name,
    desc: t.desc,
    count: t.chapters.length,
  }));
  return <Shelf books={books} templates={templates} />;
}
