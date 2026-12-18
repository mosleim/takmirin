import { useEffect } from 'react'

function setMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  const created = !el
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  const prev = el.getAttribute('content')
  el.setAttribute('content', content)
  return () => {
    if (created) el?.remove()
    else if (prev !== null) el?.setAttribute('content', prev)
  }
}

/** `<title>`, meta deskripsi, dan Open Graph dasar per halaman publik; dipulihkan saat halaman ditinggalkan. */
export function usePageMeta(title: string | undefined, description?: string) {
  useEffect(() => {
    if (!title) return
    const prevTitle = document.title
    document.title = title
    const undo = [
      setMeta('property', 'og:title', title),
      setMeta('property', 'og:type', 'website'),
      ...(description
        ? [setMeta('name', 'description', description), setMeta('property', 'og:description', description)]
        : []),
    ]
    return () => {
      document.title = prevTitle
      undo.forEach((fn) => fn())
    }
  }, [title, description])
}

/** Ringkasan teks polos (maks. `max` karakter) dari Markdown, untuk meta deskripsi. */
export function summarize(markdown: string, max = 160): string {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[#>*_`~|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain
}
