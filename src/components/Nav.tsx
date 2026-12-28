import { Link, NavLink, useLocation } from 'react-router-dom'
import { isPracticePage } from '../routes/paths'

export function Nav() {
  const { pathname, hash } = useLocation()
  const inPractice = isPracticePage(pathname) || (pathname === '/' && hash === '#ovningar')

  return (
    <header className="masthead">
      <div className="site-width masthead-inner">
        <Link to="/" className="brand s84-title" data-brand="">
          <img src="/favicon.svg" width="32" height="32" alt="" />
          <span>Medborgarskap</span>
        </Link>
        <nav className="s84-nav" aria-label="Huvudmeny">
          <NavLink to="/kapitel" className="s84-nav-link">Kapitel</NavLink>
          <Link to="/#ovningar" className="s84-nav-link" aria-current={inPractice ? 'location' : undefined}>
            Övningar
          </Link>
          <NavLink to="/studieplan" className="s84-nav-link">Studieplan</NavLink>
          <NavLink to="/vanliga-fragor" className="s84-nav-link">Om provet</NavLink>
        </nav>
      </div>
    </header>
  )
}
