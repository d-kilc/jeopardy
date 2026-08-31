import { Link, NavLink, Outlet } from 'react-router';

import { useAuth } from '@/auth/AuthProvider';

const navLink = ({ isActive }: { isActive: boolean }) =>
  `text-sm font-bold tracking-wide uppercase transition-opacity hover:opacity-100 ${
    isActive ? 'text-gold' : 'opacity-70'
  }`;

function AccountNav() {
  const { user, signOut } = useAuth();
  // `undefined` means we haven't finished reading stored tokens; rendering
  // "Sign in" during that moment makes a signed-in user flicker to signed-out.
  if (user === undefined) return null;
  if (user === null) {
    return (
      <NavLink to="/join" className={navLink}>
        Sign in
      </NavLink>
    );
  }
  return (
    <button
      type="button"
      onClick={signOut}
      className="text-sm font-bold tracking-wide uppercase opacity-70 transition-opacity hover:opacity-100"
      title={user.email ?? undefined}
    >
      Sign out
    </button>
  );
}

export default function Layout() {
  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <header className="mb-2 flex flex-wrap items-baseline justify-between gap-4">
        <Link to="/" className="no-underline">
          <h1 className="my-2 text-2xl font-black tracking-wider text-gold uppercase text-shadow-board sm:text-4xl">
            Jeopardy!
          </h1>
        </Link>
        <nav className="flex items-baseline gap-4 sm:gap-6">
          <NavLink to="/play" className={navLink}>
            Play
          </NavLink>
          <NavLink to="/episodes" className={navLink}>
            Episodes
          </NavLink>
          <NavLink to="/stats" className={navLink}>
            Stats
          </NavLink>
          <NavLink to="/settings" className={navLink}>
            Settings
          </NavLink>
          <AccountNav />
        </nav>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  );
}
