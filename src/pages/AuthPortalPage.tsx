import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Database,
  Lock,
  Mail,
  Phone,
  Shield,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { ConfigBanner } from '../components/ConfigBanner';
import { JevoraBrandShowcase } from '../components/JevoraBrandShowcase';
import { LandingSections } from '../components/LandingSections';
import { useAuth } from '../contexts/AuthContext';

export function AuthPortalPage() {
  const {
    isConfigured,
    phoneAuthEnabled,
    googleAuthEnabled,
    schemaReady,
    sendMobileOtp,
    verifyMobileOtp,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    authError,
  } = useAuth();

  const [mode, setMode] = useState<'otp' | 'email' | 'staff'>('otp');
  const [emailAction, setEmailAction] = useState<'signin' | 'signup'>('signin');
  const [roleChoice, setRoleChoice] = useState<'passenger' | 'captain'>('passenger');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+91');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const authCardRef = useRef<HTMLDivElement | null>(null);

  const scrollToAuthCard = (presetRole?: 'passenger' | 'captain') => {
    if (presetRole) {
      setRoleChoice(presetRole);
      if (mode === 'staff') setMode('email');
    }
    if (authCardRef.current && typeof authCardRef.current.scrollIntoView === 'function') {
      authCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMessage(null);
    try {
      await sendMobileOtp(phone.trim(), fullName.trim(), roleChoice);
      setOtpSent(true);
      setStatusMessage('OTP sent via configured SMS provider. Enter the 6-digit code to continue.');
    } catch (err) {
      setStatusMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMessage(null);
    try {
      await verifyMobileOtp(phone.trim(), otpCode.trim());
    } catch (err) {
      setStatusMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMessage(null);
    try {
      if (emailAction === 'signup') {
        const res = await signUpWithEmail(email.trim(), password, fullName.trim(), roleChoice);
        if (res.needsEmailConfirmation) {
          setStatusMessage('Account created! Check your email inbox to confirm your address before signing in.');
        }
      } else {
        await signInWithEmail(email.trim(), password);
      }
    } catch (err) {
      setStatusMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMessage(null);
    try {
      await signInWithEmail(email.trim(), password);
    } catch (err) {
      setStatusMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setStatusMessage(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = (err as Error).message;
      if (msg.toLowerCase().includes('provider') && msg.toLowerCase().includes('not enabled')) {
        setStatusMessage(
          'Google OAuth is not enabled yet in Supabase. Enable Authentication → Providers → Google in your Supabase Dashboard.'
        );
      } else {
        setStatusMessage(msg);
      }
      setBusy(false);
    }
  };

  return (
    <div id="home" className="min-h-screen bg-warm-50 text-navy-900 flex flex-col">
      <ConfigBanner />

      {isConfigured && schemaReady === false && (
        <div className="border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
          <div className="mx-auto flex max-w-7xl items-center gap-2.5">
            <Database className="h-4 w-4 shrink-0 text-amber-700" />
            <span>
              <strong>Supabase Connected — Database Schema Pending:</strong> Run{' '}
              <code className="rounded bg-amber-200/70 px-1 py-0.5 font-mono">
                supabase/apply_all_migrations.sql
              </code>{' '}
              in your Supabase SQL Editor to initialize JEVORA tables, RLS policies, and AP launch zones.
            </span>
          </div>
        </div>
      )}

      {/* Clean Editorial Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-warm-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <BrandLogo dark={false} />

          <nav className="hidden md:flex items-center gap-7 text-xs font-semibold text-navy-800">
            <a href="#home" className="border-b-2 border-lime-500 pb-0.5 text-navy-900">Home</a>
            <a href="#services" className="hover:text-navy-900 transition">Services</a>
            <a href="#safety" className="hover:text-navy-900 transition">Safety</a>
            <a href="#about" className="hover:text-navy-900 transition">About Us</a>
            <a href="#contact" className="hover:text-navy-900 transition">Contact Us</a>
          </nav>

          <button
            type="button"
            onClick={() => scrollToAuthCard()}
            className="rounded-full bg-navy-900 px-5 py-2.5 text-xs font-bold text-warm-50 shadow-sm transition hover:bg-navy-800"
          >
            Sign In / Join
          </button>
        </div>
      </header>

      {/* Split Editorial Hero + Integrated Login Card */}
      <section className="bg-navy-900 text-warm-50">
        <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:items-center">
          {/* Left Hero */}
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-lime-500/30 bg-navy-800 px-3.5 py-1.5 text-xs font-semibold text-lime-400">
              <Sparkles className="h-3.5 w-3.5" />
              Launching across Andhra Pradesh · Zero-Commission Mobility
            </div>

            <h1 className="font-display text-4xl font-bold tracking-tight text-warm-50 sm:text-5xl leading-[1.08]">
              PAY FAIR. <span className="text-lime-500">EARN FULL.</span> RIDE SMART.
            </h1>

            <p className="max-w-xl text-base text-warm-200/85 leading-relaxed">
              JEVORA connects passengers and Auto Captains across Vijayawada, Visakhapatnam, Guntur,
              Tirupati, Rajahmundry, and Kakinada with transparent road-distance fares and{' '}
              <strong className="text-warm-50">₹0 per-ride commission</strong>.
            </p>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 pt-1">
              <div className="rounded-2xl border border-white/10 bg-navy-800/70 p-3.5">
                <div className="text-2xl font-display font-bold text-lime-500">₹0</div>
                <div className="mt-1 text-xs font-semibold text-warm-50">Per-Ride Commission</div>
                <div className="mt-0.5 text-[11px] text-warm-200/70">Captains keep 100% of every agreed fare.</div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-navy-800/70 p-3.5">
                <div className="text-2xl font-display font-bold text-lime-500">100%</div>
                <div className="mt-1 text-xs font-semibold text-warm-50">Road-Route Fare</div>
                <div className="mt-0.5 text-[11px] text-warm-200/70">Server-verified breakdown before booking.</div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-navy-800/70 p-3.5">
                <div className="text-2xl font-display font-bold text-lime-500">7-Gate</div>
                <div className="mt-1 text-xs font-semibold text-warm-50">Captain Safety Check</div>
                <div className="mt-0.5 text-[11px] text-warm-200/70">Verified KYC, documents & active pass.</div>
              </div>
            </div>

            <JevoraBrandShowcase variant="hero" />
          </div>

          {/* Right Auth Card */}
          <div ref={authCardRef} className="lg:col-span-5">
            <div className="rounded-3xl border border-white/15 bg-warm-50 p-6 text-navy-900 shadow-2xl sm:p-8">
              <div className="mb-4">
                <h2 className="font-display text-xl font-bold text-navy-900">Get Started with JEVORA</h2>
                <p className="text-xs text-navy-700">Book rides or drive with ₹0 commission.</p>
              </div>

              <div className="flex rounded-xl bg-warm-100 p-1">
                <button
                  type="button"
                  onClick={() => setMode('otp')}
                  className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                    mode === 'otp' ? 'bg-navy-900 text-warm-50 shadow-sm' : 'text-navy-700'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Smartphone className="h-3.5 w-3.5" />
                    Mobile OTP
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('email')}
                  className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                    mode === 'email' ? 'bg-navy-900 text-warm-50 shadow-sm' : 'text-navy-700'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5" />
                    Email
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('staff')}
                  className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                    mode === 'staff' ? 'bg-navy-900 text-warm-50 shadow-sm' : 'text-navy-700'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5" />
                    Staff
                  </span>
                </button>
              </div>

              {mode !== 'staff' && (
                <div className="mt-5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-navy-700">
                    Continue as
                  </label>
                  <div className="mt-2 grid grid-cols-2 gap-2.5">
                    {(['passenger', 'captain'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRoleChoice(r)}
                        className={`rounded-xl border px-3.5 py-2.5 text-left text-xs font-bold transition ${
                          roleChoice === r
                            ? 'border-navy-900 bg-lime-500/25 text-navy-900'
                            : 'border-warm-200 bg-white text-navy-700 hover:bg-warm-100'
                        }`}
                      >
                        <div className="capitalize">{r === 'captain' ? 'Auto Captain' : 'Passenger'}</div>
                        <div className="mt-0.5 font-normal text-[11px] text-navy-700/80">
                          {r === 'captain' ? 'Zero-commission rides' : 'Fair transparent rides'}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {mode === 'otp' && (
                <div className="mt-5 space-y-4">
                  {phoneAuthEnabled === false && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                      <div>
                        <strong>Phone OTP Disabled on Supabase Auth:</strong> Enable Twilio / SMS provider in Supabase
                        Authentication → Providers, or use the{' '}
                        <button
                          type="button"
                          onClick={() => setMode('email')}
                          className="font-bold underline"
                        >
                          Email tab
                        </button>{' '}
                        right now.
                      </div>
                    </div>
                  )}

                  {!otpSent ? (
                    <form onSubmit={handleSendOtp} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-navy-800 mb-1">Full Name</label>
                        <input
                          type="text"
                          className="jevora-input"
                          placeholder="e.g. Sai Kiran Reddy"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-navy-800 mb-1">
                          Mobile Number (E.164 format)
                        </label>
                        <div className="relative">
                          <Phone className="absolute left-3.5 top-3 h-4 w-4 text-navy-700/50" />
                          <input
                            type="tel"
                            required
                            className="jevora-input pl-10 font-mono"
                            placeholder="+919876543210"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={busy || !isConfigured || phoneAuthEnabled === false}
                        className="jevora-btn-primary w-full"
                      >
                        <span>{busy ? 'Sending OTP...' : 'Send Verification OTP'}</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyOtp} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-navy-800 mb-1">
                          Enter 6-digit OTP sent to {phone}
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={6}
                          className="jevora-input font-mono text-center text-lg tracking-[0.3em]"
                          placeholder="123456"
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value)}
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busy || !isConfigured}
                        className="jevora-btn-primary w-full"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>{busy ? 'Verifying...' : 'Verify & Enter JEVORA'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOtpSent(false)}
                        className="jevora-btn-outline w-full text-xs"
                      >
                        Change Mobile Number
                      </button>
                    </form>
                  )}
                </div>
              )}

              {mode === 'email' && (
                <form onSubmit={handleEmailAuth} className="mt-5 space-y-4">
                  <div className="flex gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setEmailAction('signin')}
                      className={`flex-1 rounded-lg border py-1.5 font-bold ${
                        emailAction === 'signin'
                          ? 'border-navy-900 bg-navy-900 text-warm-50'
                          : 'border-warm-200 bg-white text-navy-700'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => setEmailAction('signup')}
                      className={`flex-1 rounded-lg border py-1.5 font-bold ${
                        emailAction === 'signup'
                          ? 'border-navy-900 bg-navy-900 text-warm-50'
                          : 'border-warm-200 bg-white text-navy-700'
                      }`}
                    >
                      Create Account
                    </button>
                  </div>
                  {emailAction === 'signup' && (
                    <div>
                      <label className="block text-xs font-semibold text-navy-800 mb-1">Full Name</label>
                      <input
                        type="text"
                        required
                        className="jevora-input"
                        placeholder="e.g. Sai Kiran Reddy"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-navy-800 mb-1">Email Address</label>
                    <input
                      type="email"
                      required
                      className="jevora-input"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-navy-800 mb-1">Password</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      className="jevora-input"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                  <button type="submit" disabled={busy || !isConfigured} className="jevora-btn-primary w-full">
                    <span>
                      {busy
                        ? 'Please wait...'
                        : emailAction === 'signup'
                          ? `Create ${roleChoice === 'captain' ? 'Auto Captain' : 'Passenger'} Account`
                          : 'Sign In'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              )}

              {mode === 'staff' && (
                <form onSubmit={handleStaffLogin} className="mt-6 space-y-4">
                  <div className="rounded-xl bg-navy-900/5 p-3 text-xs text-navy-800 flex items-start gap-2">
                    <Shield className="h-4 w-4 shrink-0 text-navy-900 mt-0.5" />
                    <span>
                      Admin and Customer Support roles are verified server-side via{' '}
                      <code className="font-mono">user_roles</code>.
                    </span>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-navy-800 mb-1">Staff Email</label>
                    <input
                      type="email"
                      required
                      className="jevora-input"
                      placeholder="ops@jevora.in"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-navy-800 mb-1">Password</label>
                    <input
                      type="password"
                      required
                      className="jevora-input"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                  <button type="submit" disabled={busy || !isConfigured} className="jevora-btn-navy w-full">
                    <span>{busy ? 'Signing in...' : 'Sign In to Staff Console'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              )}

              {mode !== 'staff' && (
                <div className="mt-5 space-y-3">
                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-warm-200" />
                    <span className="mx-3 shrink text-[11px] font-semibold uppercase tracking-wider text-navy-700/60">
                      or
                    </span>
                    <div className="flex-grow border-t border-warm-200" />
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleGoogleSignIn()}
                    disabled={busy || !isConfigured}
                    className="jevora-btn-outline w-full justify-center bg-white hover:bg-warm-100"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </button>

                  {googleAuthEnabled === false && (
                    <p className="text-center text-[11px] text-navy-700/75">
                      Enable Google in Supabase Authentication → Providers to activate OAuth sign-in.
                    </p>
                  )}
                </div>
              )}

              {(statusMessage || authError) && (
                <div className="mt-4 rounded-xl border border-navy-900/15 bg-white p-3 text-xs text-navy-900">
                  {statusMessage || authError}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Multi-Section JEVORA Mobility Showcase */}
      <LandingSections
        onSelectCaptainSignup={() => scrollToAuthCard('captain')}
        onScrollToAuth={() => scrollToAuthCard()}
      />
    </div>
  );
}
