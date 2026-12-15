import { notFound } from 'next/navigation';

/** Any unknown address inside the app shows the 404 inside the shell, so navigation stays available. */
export default function MissingPage() {
  notFound();
}
