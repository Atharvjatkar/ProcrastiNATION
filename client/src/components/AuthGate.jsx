import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { HorizonCanvas } from './HorizonCanvas.jsx';

export function AuthGate({ onAuthSuccess, onGuestStart, onBack }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await onAuthSuccess(mode, {
        username,
        display_name: displayName || username,
        password
      });
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleGuest = async () => {
    setError('');
    setLoading(true);
    try {
      await onGuestStart();
    } catch (err) {
      setError(err.message || 'Could not start guest workspace');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full bg-[#0B0A09] text-[#F5EFE6] flex items-center justify-center p-4 sm:p-6 overflow-x-hidden">
      {/* Morning sky and sea backdrop */}
      <HorizonCanvas minutesLeft={null} />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0B0A09]/35 via-[#0B0A09]/45 to-[#0B0A09]/85"
      />

      <main className="relative z-10 w-full max-w-md bg-[#13110F]/95 border border-[#F5EFE6]/20 p-6 sm:p-8 space-y-6">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="text-xs text-[#B6ACA0] hover:text-[#F5EFE6] transition"
          >
            &larr; Back
          </button>
        )}

        {/* Only the logo and subline */}
        <div className="text-center space-y-1.5">
          <div className="font-sans text-2xl sm:text-3xl tracking-tight">
            <span className="text-[#C8BEB2] font-normal">Procrasti</span>
            <span className="font-bold tracking-wide text-[#F5EFE6]">NATION</span>
          </div>
          <p className="font-sans text-sm text-[#DFD7CA]">
            Stop scrolling. Start doing.
          </p>
        </div>

        {/* Primary Action: Try it now (instant guest session) */}
        <button
          type="button"
          onClick={handleGuest}
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 rounded-sm bg-[#D9822B] hover:bg-[#E5923C] text-[#110F0D] font-semibold text-sm py-3 px-4 transition disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F5EFE6]"
        >
          <span>{loading ? 'Starting workspace...' : 'Try it now'}</span>
          <ArrowRight className="h-4 w-4" />
        </button>

        <div className="relative flex items-center py-0.5">
          <div className="flex-grow border-t border-[#F5EFE6]/15" />
          <span className="mx-3 font-mono text-[10px] uppercase tracking-wider text-[#877D71]">
            or account
          </span>
          <div className="flex-grow border-t border-[#F5EFE6]/15" />
        </div>

        {/* Secondary Action: Sign in / Create account */}
        <div className="space-y-4">
          <div
            role="group"
            aria-label="Account mode"
            className="grid grid-cols-2 rounded-sm bg-[#0B0A09] p-1 border border-[#F5EFE6]/15"
          >
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`rounded-sm py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9822B] ${
                mode === 'login'
                  ? 'bg-[#231F1B] text-[#F5EFE6]'
                  : 'text-[#877D71] hover:text-[#F5EFE6]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`rounded-sm py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9822B] ${
                mode === 'register'
                  ? 'bg-[#231F1B] text-[#F5EFE6]'
                  : 'text-[#877D71] hover:text-[#F5EFE6]'
              }`}
            >
              Create account
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-sm bg-[#3A1611] border border-[#E8846B]/50 px-3.5 py-2 text-xs text-[#F5CFC6]"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="auth-username"
                className="block text-[11px] font-mono uppercase text-[#B6ACA0] mb-1"
              >
                Username
              </label>
              <input
                id="auth-username"
                type="text"
                required
                minLength={3}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. atharva_25"
                className="w-full rounded-sm bg-[#0B0A09] border border-[#F5EFE6]/20 px-3.5 py-2.5 text-sm text-[#F5EFE6] placeholder:text-[#6D655B] focus:border-[#D9822B] focus:outline-none"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-displayname"
                  className="block text-[11px] font-mono uppercase text-[#B6ACA0] mb-1"
                >
                  Display Name
                </label>
                <input
                  id="auth-displayname"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-sm bg-[#0B0A09] border border-[#F5EFE6]/20 px-3.5 py-2.5 text-sm text-[#F5EFE6] placeholder:text-[#6D655B] focus:border-[#D9822B] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-password"
                className="block text-[11px] font-mono uppercase text-[#B6ACA0] mb-1"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 6 characters"
                className="w-full rounded-sm bg-[#0B0A09] border border-[#F5EFE6]/20 px-3.5 py-2.5 text-sm text-[#F5EFE6] placeholder:text-[#6D655B] focus:border-[#D9822B] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-sm border border-[#F5EFE6]/25 hover:border-[#D9822B] bg-[#1A1714] hover:bg-[#231F1B] text-[#F5EFE6] font-medium text-xs py-2.5 transition disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9822B]"
            >
              {loading
                ? 'Authenticating...'
                : mode === 'login'
                ? 'Sign in'
                : 'Create account'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
