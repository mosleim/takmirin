import ReactMarkdown from 'react-markdown'
import type { Components } from 'react-markdown'
import rehypeSanitize from 'rehype-sanitize'
import remarkGfm from 'remark-gfm'
import { cn } from '@/lib/cn'
import './markdown.css'

const external = (href?: string) => !!href && /^(https?:)?\/\//i.test(href)

/** Buang prop `node` (AST hast) milik react-markdown agar tidak bocor ke DOM. */
function clean<T extends { node?: unknown }>(props: T): Omit<T, 'node'> {
  const { node, ...rest } = props
  void node
  return rest
}

const components: Components = {
  // Judul halaman sudah <h1>; h1 di dalam isi diturunkan agar struktur judul tetap benar.
  h1: (p) => <h2 {...clean(p)} />,
  a: (props) => {
    const { href, children, ...p } = clean(props)
    return external(href) ? (
      <a {...p} href={href} target="_blank" rel="noopener noreferrer nofollow">
        {children}
      </a>
    ) : (
      <a {...p} href={href}>
        {children}
      </a>
    )
  },
  img: (props) => {
    const { alt, ...p } = clean(props)
    return <img {...p} alt={alt ?? ''} loading="lazy" referrerPolicy="no-referrer" />
  },
  // Tabel lebar bergulir di dalam kotaknya sendiri, bukan di halaman.
  table: (p) => (
    <div className="md-table">
      <table {...clean(p)} />
    </div>
  ),
}

/**
 * Render Markdown yang aman untuk konten tak tepercaya: HTML mentah diabaikan (tanpa rehype-raw),
 * hasilnya disanitasi `rehype-sanitize` (skema bawaan GitHub), dan URL berbahaya (`javascript:`) dibuang.
 */
export function SafeMarkdown({ source, className }: { source: string; className?: string }) {
  return (
    <div className={cn('md-content', className)}>
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={components}
      >
        {source}
      </ReactMarkdown>
    </div>
  )
}
