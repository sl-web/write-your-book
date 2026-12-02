import { notFound } from "next/navigation";
import { Workbench } from "@/components/Workbench";
import { bookStats, chaptersOf, getBook, writingDays } from "@/lib/repo";

export const dynamic = "force-dynamic";

export default async function BookPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params;
  const book = getBook(bookId);
  if (!book) notFound();

  return (
    <Workbench
      book={book}
      chapters={chaptersOf(bookId)}
      stats={bookStats(bookId)}
      days={writingDays(bookId)}
    />
  );
}
