import { useEffect } from 'react'

interface SeoProps {
  title: string
  description: string
  noindex?: boolean
}

export function Seo({ title, description, noindex = false }: SeoProps) {
  useEffect(() => {
    document.title = title
    document.querySelector('meta[name="description"]')?.setAttribute('content', description)
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', title)
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', description)

    let robotsMeta = document.querySelector('meta[name="robots"]')
    if (noindex) {
      if (!robotsMeta) {
        robotsMeta = document.createElement('meta')
        robotsMeta.setAttribute('name', 'robots')
        document.head.appendChild(robotsMeta)
      }
      robotsMeta.setAttribute('content', 'noindex, nofollow')
    } else if (robotsMeta) {
      robotsMeta.remove()
    }

    return () => {
      if (noindex && robotsMeta) {
        robotsMeta.remove()
      }
    }
  }, [title, description, noindex])

  return null
}
