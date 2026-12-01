'use client'

import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

type NavLeaf = { href: string; label: string }
type NavGroup = { label: string; children: NavLeaf[] }
type NavEntry = NavLeaf | NavGroup

const is_group = (e: NavEntry): e is NavGroup => 'children' in e

// The three head lists are one page with a different type, so they sit in a
// group: flattened into the desktop row (nothing worth a click to reveal), and a
// labelled section in the mobile menu. Requests is reached from the home page
// card; Tax from the Income & Expenses list, which is the only place its numbers
// come from; Tags from the Transactions header, since a tag is only ever a label
// over those.
const NAV_ITEMS: NavEntry[] = [
  { href: '/', label: 'Home' },
  { href: '/assets', label: 'Assets' },
  {
    label: 'Heads',
    children: [
      { href: '/heads/account', label: 'Accounts' },
      { href: '/heads/allocation', label: 'Allocations' },
      { href: '/heads/income_expense', label: 'Income & Expenses' },
    ],
  },
  { href: '/transactions', label: 'Transactions' },
]

// The desktop row shows every leaf: a group only earns its label in the mobile menu.
const DESKTOP_ITEMS: NavLeaf[] = NAV_ITEMS.flatMap(item => (is_group(item) ? item.children : [item]))

// Settings lives outside NAV_ITEMS because it is not a ledger view: on desktop it
// is a gear at the end of the row, and below lg it joins the overflow menu rather
// than sitting beside the hamburger as a second, competing control.
const SETTINGS_HREF = '/settings'

// Six flattened links: the desktop row fits from the lg breakpoint (tighter px-3
// until 2xl); whitespace-nowrap guarantees a label can never wrap and grow the
// h-16 header. Below lg the overflow menu (hamburger) takes over.
// The current page is underlined in ink, like a ruled heading — not a filled pill. In
// the mobile menu, where links stack, it is a sunken row instead.
const navLinkClasses = (active: boolean, block = false) =>
  block
    ? `block px-4 py-2 rounded-sm text-sm whitespace-nowrap transition-colors ${active ? 'bg-sunken text-ink font-medium' : 'text-ink-2 hover:text-ink hover:bg-sunken'}`
    : `px-3 2xl:px-4 py-1.5 text-sm whitespace-nowrap border-b-[1.5px] transition-colors ${
        active ? 'border-ink text-ink' : 'border-transparent text-ink-2 hover:text-ink'
      }`

function NavLink({
  href,
  label,
  active,
  block = false,
  onClick,
}: {
  href: string
  label: string
  active: boolean
  block?: boolean
  onClick?: () => void
}) {
  return (
    <Link href={href} className={`${navLinkClasses(active, block)} inline-flex items-center gap-2`} onClick={onClick}>
      {label}
    </Link>
  )
}

export default function Navbar({ isLoggedIn }: { isLoggedIn: boolean }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const pathname = usePathname()

  const toggleMenu = () => setIsMenuOpen(o => !o)
  const closeMenu = () => setIsMenuOpen(false)

  useEffect(() => {
    if (!isMenuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMenuOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [isMenuOpen])

  const isActive = (path: string) => (path === '/' ? pathname === '/' : pathname.startsWith(path))

  return (
    <>
      {/* Phones get no bar when signed in: the hamburger below sits in the page's top-right
          corner, level with the page title, and scrolls away with it (the owner's call). */}
      <header className={`sticky top-0 z-50 bg-paper ${isLoggedIn ? 'hidden lg:block' : ''}`}>
        <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8" aria-label="Main navigation">
          <div className="flex items-center justify-between h-16">
            {}
            <Link href="/" className="flex items-center space-x-2 text-ink hover:text-ink-2 transition-all shrink-0 group" onClick={closeMenu}>
              {/* Sized to the image itself: a larger box centred it and set the logo in from the page edge. */}
              <div className="w-6 h-6 flex items-center justify-center overflow-hidden">
                <Image src="/logo-256.png" alt="Ledger" width={24} height={24} />
              </div>
              {/* Trimmed to cap height so items-center centres the capitals: Newsreader's line box
                centres the x-height, which left the L and d riding ~2.5px above the logo. */}
              <span className="font-serif text-[22px] font-semibold tracking-tight [text-box-edge:cap_alphabetic] [text-box-trim:trim-both]">
                Ledger
              </span>
            </Link>

            {}
            {isLoggedIn && (
              <ul className="hidden lg:flex flex-nowrap gap-1 2xl:gap-2 list-none p-0 m-0 ml-auto">
                {DESKTOP_ITEMS.map(item => (
                  <li key={item.href}>
                    <NavLink href={item.href} label={item.label} active={isActive(item.href)} />
                  </li>
                ))}
              </ul>
            )}

            {}
            {/* -mr-2.5 cancels the buttons' p-2 plus the icons' own inset, so the drawn icon (not
              its tap target) lines up with the page's right edge. */}
            <div className="flex items-center gap-2 shrink-0 ml-2 -mr-2.5">
              {isLoggedIn && (
                <Link
                  href={SETTINGS_HREF}
                  onClick={closeMenu}
                  aria-label="Settings"
                  aria-current={isActive(SETTINGS_HREF) ? 'page' : undefined}
                  className={`hidden lg:block p-2 rounded-lg transition-colors ${
                    isActive(SETTINGS_HREF) ? 'text-ink bg-sunken' : 'text-ink-2 hover:text-ink hover:bg-sunken'
                  }`}
                >
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                    />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                </Link>
              )}
            </div>
          </div>
        </nav>
      </header>

      {isLoggedIn && (
        // Zero-height strip at the top of the page, as wide as <main>. The button is positioned
        // to sit level with a page's h1 (main's pt-6 + text-3xl's 36px line), its icon on the
        // page's right edge. The open menu is a sheet over the top of the page; the button stays
        // above it as the close control.
        <div className="lg:hidden relative z-50 max-w-7xl w-full mx-auto">
          {isMenuOpen && (
            <>
              <div className="fixed inset-0 bg-black/40" aria-hidden="true" onClick={closeMenu} />
              <nav aria-label="Main navigation" className="absolute inset-x-0 top-0 bg-paper border-b border-rule px-4 sm:px-6 pb-4">
                <div className="h-[84px] flex items-center">
                  <Link href="/" className="flex items-center space-x-2 text-ink" onClick={closeMenu}>
                    <Image src="/logo-256.png" alt="" width={24} height={24} />
                    <span className="font-serif text-[22px] font-semibold tracking-tight [text-box-edge:cap_alphabetic] [text-box-trim:trim-both]">
                      Ledger
                    </span>
                  </Link>
                </div>
                <ul className="flex flex-col gap-1 list-none p-0 m-0">
                  {NAV_ITEMS.map(item =>
                    is_group(item) ? (
                      // No disclosure on mobile — the menu is already a list, so the
                      // group just becomes a labelled, indented section.
                      <li key={item.label}>
                        <div className="px-4 pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-ink-3">{item.label}</div>
                        <ul className="flex flex-col gap-1 list-none p-0 m-0 pl-3">
                          {item.children.map(c => (
                            <li key={c.href}>
                              <NavLink href={c.href} label={c.label} active={isActive(c.href)} block onClick={closeMenu} />
                            </li>
                          ))}
                        </ul>
                      </li>
                    ) : (
                      <li key={item.href}>
                        <NavLink href={item.href} label={item.label} active={isActive(item.href)} block onClick={closeMenu} />
                      </li>
                    ),
                  )}
                  <li className="mt-2 pt-2 border-t border-rule">
                    <NavLink href={SETTINGS_HREF} label="Settings" active={isActive(SETTINGS_HREF)} block onClick={closeMenu} />
                  </li>
                </ul>
              </nav>
            </>
          )}
          {/* right-1.5 / sm:right-3.5 = the page gutter minus the button's p-2 and the icon's inset. */}
          <button
            className="absolute top-[22px] right-1.5 sm:right-3.5 p-2 rounded-lg text-ink-2 hover:text-ink hover:bg-sunken transition-colors"
            onClick={toggleMenu}
            aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={isMenuOpen}
          >
            {isMenuOpen ? (
              <svg aria-hidden="true" className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg aria-hidden="true" className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>
      )}
    </>
  )
}
