import { ShieldCheck, LogOut, Clock, ArrowRight, MapPin, Phone, Store } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { DEFAULT_BUSINESS_SETTINGS } from '../lib/types';
import { BrandEmblem } from './BrandMark';

export function AuthScreen({ onOpenStorefront }: { onOpenStorefront: () => void }) {
  const { signInWithGoogle, signingIn, authError, firebaseUser, profile, logout, refreshProfile } = useAuth();

  // Signed in but awaiting Owner approval
  if (firebaseUser && profile && profile.status !== 'active') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120] p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-8">
          <div className="flex items-center gap-3 mb-5">
            <BrandEmblem companyName={DEFAULT_BUSINESS_SETTINGS.companyName} size="md" />
            <div>
              <div className="font-display font-semibold text-slate-900 dark:text-slate-100">
                {DEFAULT_BUSINESS_SETTINGS.companyName}
              </div>
              <div className="text-xs text-orange-600 dark:text-orange-400 font-medium tracking-wide">
                {DEFAULT_BUSINESS_SETTINGS.tagline}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 text-sm font-medium mb-2">
            <Clock className="w-4 h-4" />
            {profile.status === 'pending' ? 'Account pending owner approval' : 'Account inactive'}
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
            You are signed in as <span className="font-medium text-slate-900 dark:text-slate-100">{profile.email}</span>.
            Ask the business owner to activate your account and assign your role in Settings → Users &amp; Roles.
          </p>

          <div className="flex items-center gap-3">
            <button
              onClick={() => void refreshProfile()}
              className="flex-1 px-4 py-2.5 text-sm font-medium rounded-lg bg-orange-600 hover:bg-orange-700 text-white transition-colors cursor-pointer"
            >
              Check Access
            </button>
            <button
              onClick={() => void logout()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>

          <button
            onClick={onOpenStorefront}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-orange-300 dark:border-orange-800 text-orange-700 dark:text-orange-300 bg-orange-50/70 dark:bg-orange-950/30 hover:bg-orange-100/80 dark:hover:bg-orange-950/50 transition-colors cursor-pointer"
          >
            <Store className="w-4 h-4" />
            Browse Online Shop
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#F8FAFC] dark:bg-[#0B1120]">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:col-span-7 relative overflow-hidden bg-slate-950">
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, #EA580C 0%, transparent 45%), radial-gradient(circle at 80% 80%, #1E293B 0%, transparent 55%)',
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
        <div className="relative z-10 flex flex-col justify-between p-12 text-white w-full">
          <div className="flex items-center gap-3.5">
            <BrandEmblem companyName={DEFAULT_BUSINESS_SETTINGS.companyName} size="lg" />
            <div>
              <div className="font-display font-bold text-xl tracking-tight text-white">
                {DEFAULT_BUSINESS_SETTINGS.companyName}
              </div>
              <div className="text-xs font-semibold tracking-[0.22em] text-orange-400">
                {DEFAULT_BUSINESS_SETTINGS.tagline}
              </div>
            </div>
          </div>

          <div className="max-w-xl">
            <div className="h-1 w-14 bg-orange-500 rounded-full mb-6" />
            <h1 className="font-display text-4xl font-semibold tracking-tight leading-tight text-balance">
              Quotations, GST Billing &amp; Workshop ERP built for automotive accessories.
            </h1>
            <p className="mt-4 text-base text-slate-300 leading-relaxed">
              Manage vehicle-wise quotations and tax invoices, seat covers, floor lamination, LED lighting, audio systems, dashcams, detailing stock, supplier purchases, accounts, and staff payroll in one place.
            </p>
            <div className="mt-8 grid sm:grid-cols-2 gap-3 text-xs text-slate-300 border-t border-slate-800 pt-6">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
                <span>
                  {DEFAULT_BUSINESS_SETTINGS.address}, {DEFAULT_BUSINESS_SETTINGS.city}-{DEFAULT_BUSINESS_SETTINGS.pincode}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-orange-400 shrink-0" />
                <span className="font-mono">
                  {DEFAULT_BUSINESS_SETTINGS.contactPerson}: {DEFAULT_BUSINESS_SETTINGS.phone}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-400">
            <span>Vehicle No. Billing</span>
            <span aria-hidden="true">·</span>
            <span>CGST / SGST / IGST</span>
            <span aria-hidden="true">·</span>
            <span>English, मराठी &amp; हिन्दी</span>
          </div>
        </div>
      </div>

      {/* Right Sign-In Panel */}
      <div className="lg:col-span-5 flex flex-col justify-center items-center p-6 sm:p-12">
        <div className="w-full max-w-sm">
          <div className="flex lg:hidden items-center gap-3 mb-8">
            <BrandEmblem companyName={DEFAULT_BUSINESS_SETTINGS.companyName} size="md" />
            <div>
              <div className="font-display font-bold text-lg text-slate-900 dark:text-slate-100 leading-tight">
                {DEFAULT_BUSINESS_SETTINGS.companyName}
              </div>
              <div className="text-[11px] font-semibold tracking-widest text-orange-600 dark:text-orange-400">
                {DEFAULT_BUSINESS_SETTINGS.tagline}
              </div>
            </div>
          </div>

          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Sign in to workspace
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Authenticate securely with your verified Google account to access {DEFAULT_BUSINESS_SETTINGS.companyName} records.
          </p>

          {authError && (
            <div className="mt-5 p-3 rounded-lg border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {authError}
            </div>
          )}

          <button
            onClick={() => void signInWithGoogle()}
            disabled={signingIn}
            className="mt-6 w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-medium rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-orange-600 dark:hover:bg-orange-500 text-white transition-colors cursor-pointer disabled:opacity-60"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            {signingIn ? 'Connecting...' : 'Continue with Google'}
            {!signingIn && <ArrowRight className="w-4 h-4" />}
          </button>

          <button
            onClick={onOpenStorefront}
            className="mt-3 w-full flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium rounded-lg border border-orange-300 dark:border-orange-800 text-orange-700 dark:text-orange-300 bg-orange-50/70 dark:bg-orange-950/30 hover:bg-orange-100/80 dark:hover:bg-orange-950/50 transition-colors cursor-pointer"
          >
            <Store className="w-4 h-4" />
            Open Online Shop
          </button>

          <div className="mt-6 pt-6 border-t border-slate-200 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <span>
              Protected by role-based access control (Owner, Manager, Accountant, Staff) and immutable financial audit logs.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
