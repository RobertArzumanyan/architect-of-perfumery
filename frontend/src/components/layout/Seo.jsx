/** Document title/description per page (client-side; the server can pre-render the same tags later). */
import { useEffect } from 'react';

export default function Seo({ title, description }) {
  useEffect(() => {
    document.title = title ? `${title} · Architect of Perfumery` : 'Architect of Perfumery';
    let meta = document.querySelector('meta[name="description"]');
    if (description) {
      if (!meta) { meta = document.createElement('meta'); meta.name = 'description'; document.head.appendChild(meta); }
      meta.content = description;
    }
  }, [title, description]);
  return null;
}
