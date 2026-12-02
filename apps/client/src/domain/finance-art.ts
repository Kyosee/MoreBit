type UiArt = 'welcome' | 'empty-ledger' | 'empty-wish' | 'empty-assets' | 'empty-plan' | 'empty-debts' | 'empty-stats'

export function uiArt(name: UiArt): string {
  return `/static/art/ui-art/${name}.webp`
}

const wishIcons: Record<string, { src: string; tone: string }> = {
  home: { src: '/static/ui/house.svg', tone: 'blue' },
  study: { src: '/static/ui/book-open.svg', tone: 'green' },
  gift: { src: '/static/ui/gift.svg', tone: 'coral' },
  emergency: { src: '/static/ui/shield-check.svg', tone: 'gold' },
}

export function wishIcon(image?: string): string {
  return wishIcons[image ?? '']?.src ?? ''
}

export function wishIconTone(image?: string): string {
  return wishIcons[image ?? '']?.tone ?? 'green'
}

export function wishArt(image?: string): string {
  return `/static/art/wishes/${['headphones', 'computer', 'travel', 'heart'].includes(image ?? '') ? image : 'heart'}.webp`
}
