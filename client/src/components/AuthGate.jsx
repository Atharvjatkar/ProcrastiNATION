import { useState } from 'react';
import { ArrowRight, Sparkles, UserCheck } from 'lucide-react';
import { BrandMark } from './BrandMark.jsx';

export function AuthGate({ onAuthSuccess, onGuestStart }) {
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
    <div className="min-h-screen bg-void bg-subtle-grid flex items-center justify-center p-4">
      <div className="w-full max-w-md card-surface p-6 sm:p-8 space-y-6 shadow-glow-purple">
        <div className="flex flex-col items-center text-center space-y-3">
          <BrandMark />
          <p className="text-xs text-slate-400 max-w-xs">
            Your AI anti-procrastination execution agent. Tasks, voice plans,
            study notes &amp; focus sprints saved persistently.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 rounded-xl bg-void p-1 border border-white/10">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              mode === 'login'
                ? 'bg-purple-electric text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              mode === 'register'
                ? 'bg-purple-electric text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Create Account
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-pink-pulse/10 border border-pink-pulse/35 px-3.5 py-2.5 text-xs text-pink-pulse">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
              Username
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. atharva_25"
              className="w-full rounded-xl bg-void border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-lime-neon focus:outline-none"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="How the agent should address you"
                className="w-full rounded-xl bg-void border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-lime-neon focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
              Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 6 characters"
              className="w-full rounded-xl bg-void border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-lime-neon focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-lime-neon hover:bg-lime-soft text-void font-display font-bold text-sm py-3 shadow-glow-lime transition disabled:opacity-50"
          >
            <UserCheck className="h-4 w-4" />
            <span>
              {loading
                ? 'Authenticating...'
                : mode === 'login'
                ? 'Enter Workspace'
                : 'Create & Start Doing'}
            </span>
          </button>
        </form>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-white/10" />
          <span className="mx-3 font-mono text-[10px] uppercase text-slate-500">
            or instant start
          </span>
          <div className="flex-grow border-t border-white/10" />
        </div>

        <button
          type="button"
          onClick={handleGuest}
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-panel hover:bg-elevated border border-white/15 text-slate-200 text-xs font-semibold py-2.5 transition disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5 text-blue-cyber" />
          <span>Continue with Instant Guest Session</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
