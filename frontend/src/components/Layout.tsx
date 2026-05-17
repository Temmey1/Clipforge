import { Outlet, NavLink } from 'react-router-dom'
import { Scissors, Film, Sliders, History, Zap } from 'lucide-react'
import clsx from 'clsx'

const navItems = [
  { to: '/', label: 'Clipper', icon: Scissors, end: true },
  { to: '/clips', label: 'My Clips', icon: Film },
  { to: '/editor', label: 'Editor', icon: Sliders },
  { to: '/history', label: 'History', icon: History },
]

export default function Layout() {
  return (
    <div className="flex h-screen bg-forge-bg overflow-hidden">
      {/* Sidebar */}
      <aside className="w-64 flex-shrink-0 flex flex-col bg-forge-surface border-r border-forge-border">
        {/* Logo */}
        <div className="flex items-center gap-3 px-6 py-5 border-b border-forge-border">
          <div className="w-9 h-9 rounded-xl bg-violet-600 flex items-center justify-center glow-accent">
            <Zap size={18} className="text-white" />
          </div>
          <div>
            <h1 className="font-display font-bold text-forge-text text-lg leading-none">ClipForge</h1>
            <p className="text-forge-muted text-xs mt-0.5">AI Video Studio</p>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium font-display transition-all duration-200',
                  isActive
                    ? 'bg-violet-600/20 text-violet-400 border border-violet-600/30'
                    : 'text-forge-muted hover:text-forge-text hover:bg-forge-subtle'
                )
              }
            >
              <Icon size={17} />
              {label}
            </NavLink>
          ))}
        </nav>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-forge-border">
          <p className="text-forge-muted text-xs">
            Powered by{' '}
            <span className="text-violet-400 font-medium">Claude AI</span> +{' '}
            <span className="text-cyan-400 font-medium">Whisper</span>
          </p>
          <p className="text-forge-muted/50 text-xs mt-0.5">Free tier · Local processing</p>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  )
}
