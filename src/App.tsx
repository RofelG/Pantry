import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import {
  BatteryCharging, BookOpen, CalendarDays, CalendarRange, CircleHelp, Ellipsis, History, House, ListTodo, Package,
  ReceiptText, Refrigerator, ScanBarcode, Settings as SettingsIcon, ShoppingCart, SlidersHorizontal, Sparkles, WifiOff, type LucideIcon,
} from 'lucide-react'
import { Component, lazy, Suspense, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import { ApiError } from './lib/api.ts'
import { CACHE_AGE, client, forgetEverything, persister, resumeTicks, useConfig, useFlag, useLiveSync, useObjects } from './lib/data.ts'
import type { ShoppingItem } from './lib/types.ts'
import { Empty, ToastSlot } from './ui/base.tsx'
import Home from './pages/Home.tsx'

const Login = lazy(() => import('./pages/Login.tsx'))
const Stock = lazy(() => import('./pages/Stock.tsx'))
const Product = lazy(() => import('./pages/Product.tsx'))
const Scan = lazy(() => import('./pages/Scan.tsx'))
const Shopping = lazy(() => import('./pages/Shopping.tsx'))
const More = lazy(() => import('./pages/More.tsx'))
const Recipes = lazy(() => import('./pages/Recipes.tsx'))
const RecipeDetail = lazy(() => import('./pages/RecipeDetail.tsx'))
const MealPlan = lazy(() => import('./pages/MealPlan.tsx'))
const Chores = lazy(() => import('./pages/Chores.tsx'))
const Tasks = lazy(() => import('./pages/Tasks.tsx'))
const Batteries = lazy(() => import('./pages/Batteries.tsx'))
const Equipment = lazy(() => import('./pages/Equipment.tsx'))
const Calendar = lazy(() => import('./pages/Calendar.tsx'))
const Journal = lazy(() => import('./pages/Journal.tsx'))
const Spending = lazy(() => import('./pages/Spending.tsx'))
const Manage = lazy(() => import('./pages/Manage.tsx'))
const Settings = lazy(() => import('./pages/Settings.tsx'))
const Help = lazy(() => import('./pages/Help.tsx'))

export type Theme = 'system' | 'light' | 'dark'
export function readTheme(): Theme {
  const t = localStorage.getItem('pantry-theme')
  return t === 'light' || t === 'dark' ? t : 'system'
}
export function setTheme(theme: Theme) {
  if (theme === 'system') {
    localStorage.removeItem('pantry-theme')
    delete document.documentElement.dataset.theme
  } else {
    localStorage.setItem('pantry-theme', theme)
    document.documentElement.dataset.theme = theme
  }
  // The browser's own bars follow the chosen theme too.
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const dark = theme === 'system' ? m.media.includes('dark') : theme === 'dark'
    m.content = dark ? '#0d1224' : '#f3f5fa'
  })
}

export interface Destination { to: string; label: string; icon: LucideIcon; flag?: string }
const groups: { title: string; items: Destination[] }[] = [
  { title: 'Food', items: [
    { to: '/recipes', label: 'Recipes', icon: BookOpen, flag: 'RECIPES' },
    { to: '/mealplan', label: 'Meal plan', icon: CalendarRange, flag: 'RECIPES_MEALPLAN' },
    { to: '/journal', label: 'Journal', icon: History },
    { to: '/spending', label: 'Spending', icon: ReceiptText },
  ] },
  { title: 'Around the house', items: [
    { to: '/chores', label: 'Chores', icon: Sparkles, flag: 'CHORES' },
    { to: '/tasks', label: 'Tasks', icon: ListTodo, flag: 'TASKS' },
    { to: '/batteries', label: 'Batteries', icon: BatteryCharging, flag: 'BATTERIES' },
    { to: '/equipment', label: 'Equipment', icon: Refrigerator, flag: 'EQUIPMENT' },
    { to: '/calendar', label: 'Calendar', icon: CalendarDays, flag: 'CALENDAR' },
  ] },
  { title: 'Set up', items: [
    { to: '/manage', label: 'Manage', icon: SlidersHorizontal },
    { to: '/settings', label: 'Settings', icon: SettingsIcon },
    { to: '/help', label: 'Help', icon: CircleHelp },
  ] },
]
/** Everything that lives under "More", without the parts switched off in Grocy. */
export function useDestinations() {
  const flag = useFlag()
  return groups.map((g) => ({ ...g, items: g.items.filter((d) => !d.flag || flag(d.flag)) }))
}

function useOnline() {
  return useSyncExternalStore((change) => {
    window.addEventListener('online', change)
    window.addEventListener('offline', change)
    return () => { window.removeEventListener('online', change); window.removeEventListener('offline', change) }
  }, () => navigator.onLine)
}

function ShoppingBadge() {
  const count = useObjects<ShoppingItem>('shopping_list').data?.filter((x) => !Number(x.done)).length
  // Keyed by count, so the badge pops each time the number changes.
  return count ? <span key={count} className="badge pop" aria-label={`${count} to buy`}>{count > 99 ? '99+' : count}</span> : null
}

function Nav() {
  const flag = useFlag()
  const extra = useDestinations()
  const { pathname } = useLocation()
  const inMore = extra.some((g) => g.items.some((d) => pathname.startsWith(d.to)))
  const link = (to: string, label: string, Icon: LucideIcon, className = '', badge?: ReactNode) =>
    <NavLink to={to} end={to === '/'} className={({ isActive }) => `nav-link ${className} ${isActive ? 'active' : ''}`}>
      <span className="nav-icon"><Icon />{badge}</span><span>{label}</span>
    </NavLink>
  return <nav className="nav" aria-label="Main">
    <Link to="/" className="nav-brand">Pantry</Link>
    {link('/', 'Home', House)}
    {link('/stock', 'Stock', Package)}
    {link('/scan', 'Scan', ScanBarcode, 'nav-scan')}
    {flag('SHOPPINGLIST') && link('/shopping', 'Shopping', ShoppingCart, '', <ShoppingBadge />)}
    {link('/more', 'More', Ellipsis, inMore ? 'nav-more active' : 'nav-more')}
    <div className="nav-extra">
      {extra.map((g) => <div key={g.title}>
        <p>{g.title}</p>
        {g.items.map((d) => <NavLink key={d.to} to={d.to} className="nav-link"><span className="nav-icon"><d.icon /></span><span>{d.label}</span></NavLink>)}
      </div>)}
    </div>
  </nav>
}

const Skeleton = () => <main className="page"><div className="skeleton" aria-label="Loading"><i /><i /><i /><i /></div></main>

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return <main className="page"><Empty action={<button className="btn primary" onClick={() => location.reload()}>Reload</button>}>
      This screen could not be shown. Check your connection and reload.
    </Empty></main>
  }
}

function Shell() {
  useLiveSync()
  const online = useOnline()
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return <div className="app">
    {!online && <p className="offline" role="status"><WifiOff size={16} /> Offline. Showing what was saved.</p>}
    <Nav />
    <Boundary key={pathname}>
      <Suspense fallback={<Skeleton />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/stock" element={<Stock />} />
          <Route path="/stock/:id" element={<Product />} />
          <Route path="/scan" element={<Scan />} />
          <Route path="/shopping" element={<Shopping />} />
          <Route path="/more" element={<More />} />
          <Route path="/recipes" element={<Recipes />} />
          <Route path="/recipes/:id" element={<RecipeDetail />} />
          <Route path="/mealplan" element={<MealPlan />} />
          <Route path="/chores" element={<Chores />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/batteries" element={<Batteries />} />
          <Route path="/equipment" element={<Equipment />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/journal" element={<Journal />} />
          <Route path="/spending" element={<Spending />} />
          <Route path="/manage" element={<Manage />} />
          <Route path="/manage/:kind" element={<Manage />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/help" element={<Help />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Boundary>
  </div>
}

function Session() {
  const { data, error, refetch, isFetching } = useConfig()
  if (error instanceof ApiError && error.status === 401) return <Skeleton />
  if (data) return <Shell />
  if (!isFetching && (error || !navigator.onLine)) return <main className="page"><Empty action={<button className="btn primary" onClick={() => refetch()}>Try again</button>}>
    {error?.message ?? 'You are offline, or the server cannot be reached.'}
  </Empty></main>
  return <Skeleton />
}

function Gate() {
  const [signedOut, setSignedOut] = useState(false)
  useEffect(() => {
    const out = () => setSignedOut(true)
    window.addEventListener('signed-out', out)
    return () => window.removeEventListener('signed-out', out)
  }, [])
  // Runs after the signed-in screens are gone, so nothing refills the cache.
  useEffect(() => { if (signedOut) void forgetEverything() }, [signedOut])
  if (!signedOut) return <Session />
  return <Suspense fallback={<Skeleton />}>
    <Login onDone={() => { client.removeQueries({ queryKey: ['config'] }); setSignedOut(false) }} />
  </Suspense>
}

export function App() {
  return <PersistQueryClientProvider client={client} persistOptions={{ persister, maxAge: CACHE_AGE }} onSuccess={resumeTicks}>
    <BrowserRouter>
      <Gate />
      <ToastSlot />
    </BrowserRouter>
  </PersistQueryClientProvider>
}
