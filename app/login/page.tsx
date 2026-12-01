'use client';

import React, { useState, useEffect, FormEvent, ChangeEvent } from 'react';
import Link from 'next/link';
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient';
import { getCrmRosterEntry } from '@/lib/auth/crm-role-map';

export default function LoginPage() {
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [successMessage, setSuccessMessage] = useState<string>('');
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [loginAttempts, setLoginAttempts] = useState<number>(0);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [isPermanentlyBlocked, setIsPermanentlyBlocked] = useState<boolean>(false);
  const [countdown, setCountdown] = useState<number>(0);
  const [greeting, setGreeting] = useState<string>('Good Morning');
  const [existingSessionEmail, setExistingSessionEmail] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string>('');
  const [passwordError, setPasswordError] = useState<string>('');

  // Automatically clear invalid refresh tokens or inactive sessions on load
  useEffect(() => {
    if (!hasSupabaseConfig) return;
    let active = true;
    void (async () => {
      const searchParams = new URLSearchParams(window.location.search);
      const isInactiveRedirect = searchParams.get('inactive') === '1';
      if (isInactiveRedirect) {
        await supabase.auth.signOut({ scope: 'local' });
        try {
          localStorage.removeItem('andima_user');
        } catch {
          // Ignore storage error
        }
        if (active) {
          setExistingSessionEmail(null);
          setErrorMessage('Your account is currently inactive. Please contact your Sales Executive or Manager.');
        }
        return;
      }

      const { data: { user }, error } = await supabase.auth.getUser();
      if (!active) return;

      if (error) {
        const invalidRefreshToken = error.code === 'refresh_token_not_found' ||
          /invalid refresh token|refresh token not found/i.test(error.message);
        if (invalidRefreshToken) {
          await supabase.auth.signOut({ scope: 'local' });
          if (active) setErrorMessage('Your previous login session expired. Please sign in again.');
        }
        return;
      }

      if (user) {
        try {
          const res = await fetch('/api/v1/account-status/me', { cache: 'no-store' });
          if (res.ok) {
            const statusJson = await res.json();
            if (statusJson?.is_active === false) {
              await supabase.auth.signOut({ scope: 'local' });
              try {
                localStorage.removeItem('andima_user');
              } catch {
                // Ignore storage error
              }
              if (active) {
                setExistingSessionEmail(null);
                setErrorMessage('Your account is currently inactive. Please contact your Sales Executive or Manager.');
              }
              return;
            }
          }
        } catch {
          // Ignore status probe error
        }
        if (active) setExistingSessionEmail(user.email ?? null);
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const hour = new Date().getHours();
    if (hour >= 3 && hour < 12) setGreeting('Good Morning');
    else if (hour >= 12 && hour < 17) setGreeting('Good Afternoon');
    else setGreeting('Good Evening');
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    if (isLocked && countdown > 0) {
      timer = setInterval(() => setCountdown((prev) => prev - 1), 1000);
    } else if (countdown === 0 && isLocked && !isPermanentlyBlocked) {
      setIsLocked(false);
      setErrorMessage('');
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isLocked, countdown, isPermanentlyBlocked]);

  const validateEmailFormat = (emailVal: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(emailVal);
  };

  const handleFailedAttempt = (customMessage: string) => {
    const newAttempts = loginAttempts + 1;
    setLoginAttempts(newAttempts);

    if (newAttempts >= 5) {
      setIsLocked(true);
      setIsPermanentlyBlocked(true);
      setErrorMessage('Your account has been blocked. Please contact the IT administrator.');
    } else if (newAttempts === 4) {
      setErrorMessage(
        `${customMessage} Warning: 1 more failed attempt will block your account!`
      );
    } else if (newAttempts === 3) {
      setIsLocked(true);
      setCountdown(30);
      setErrorMessage(
        'Too many failed login attempts (3/5). Please wait 30 seconds before trying again.'
      );
    } else {
      setErrorMessage(`${customMessage} (Remaining attempts: ${5 - newAttempts})`);
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    setEmailError('');
    setPasswordError('');

    if (isLocked || isPermanentlyBlocked) return;

    if (!hasSupabaseConfig) {
      setErrorMessage('Supabase is not configured. Add the Supabase URL and public key to the environment, then restart the application.');
      return;
    }

    let hasError = false;
    if (!email.trim()) {
      setEmailError('Email is required');
      hasError = true;
    } else if (!validateEmailFormat(email)) {
      setEmailError('Invalid email format (example: name@andima.co.id)');
      hasError = true;
    }

    if (!password.trim()) {
      setPasswordError('Password is required');
      hasError = true;
    }

    if (hasError) return;

    setIsSigningIn(true);

    try {
      // Drop the previous browser session before switching accounts.
      if (existingSessionEmail && existingSessionEmail.toLowerCase() !== email.trim().toLowerCase()) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      }

      // Login via Supabase Auth
      const { data: authData, error } = await supabase.auth.signInWithPassword({
        email: email.toLowerCase().trim(),
        password,
      });

      if (error) {
        const normalizedMessage = error.message.toLowerCase();
        if (normalizedMessage.includes('invalid login credentials')) {
          handleFailedAttempt('Email or password is incorrect.');
        } else if (
          normalizedMessage.includes('banned') ||
          normalizedMessage.includes('inactive') ||
          normalizedMessage.includes('disabled')
        ) {
          setErrorMessage('Your account is currently inactive. Please contact your Sales Executive or Manager.');
        } else if (normalizedMessage.includes('email not confirmed')) {
          setErrorMessage('Your email has not been confirmed. Confirm it using the link sent to your inbox.');
        } else {
          setErrorMessage(`Unable to sign in to Supabase: ${error.message}`);
        }
        return;
      }

      // Reset login attempts on success
      setLoginAttempts(0);

      // Fetch profil dari b2_register + posisi
      let displayName = authData?.user?.user_metadata?.full_name || email.split('@')[0];
      let displayRole = 'CRM Staff';
      let positionName = '';
      let targetDashboard = '/dashboard';

      let profileIsActive = true;
      try {
        let profile: any = null;
        if (authData?.user?.id) {
          const { data: profileById } = await supabase
            .from('b2_register')
            .select('id, full_name, employment_status, position_id, departement_id, email, is_active')
            .eq('id', authData.user.id)
            .maybeSingle();
          profile = profileById;
        }

        const normalizedEmail = email.toLowerCase().trim();
        if (!profile && normalizedEmail) {
          const { data: profileByEmail } = await supabase
            .from('b2_register')
            .select('id, full_name, employment_status, position_id, departement_id, email, is_active')
            .ilike('email', normalizedEmail)
            .maybeSingle();
          profile = profileByEmail;
        }

        if (profile && profile.is_active === false) {
          profileIsActive = false;
        }

        if (profile) {
          if (profile.full_name) {
            displayName = profile.full_name;
          }

          // Fetch nama posisi dari d3_positions
          if (profile.position_id) {
            const { data: posData } = await supabase
              .from('d3_positions')
              .select('code, title')
              .eq('id', profile.position_id)
              .maybeSingle();

            if (posData) {
              positionName = posData.title || '';
              const code = String(posData.code || '').toLowerCase();
              const title = String(posData.title || '').toLowerCase();
              if (
                code === 'com-cs-mgr' ||
                title.includes('manager of customer success') ||
                title.includes('customer success manager') ||
                title.includes('cs manager')
              ) {
                displayRole = 'Manager of Customer Success';
                targetDashboard = '/dashboard/manager-customer-success';
              } else if (
                code === 'com-sls' ||
                code.startsWith('sls') ||
                title.includes('sales executive') ||
                title.includes('sales')
              ) {
                displayRole = 'Sales Executive';
                targetDashboard = '/dashboard/sales-executive';
              } else if (
                code === 'com-fa' ||
                title.includes('field agent') ||
                title.includes('agent lapangan')
              ) {
                displayRole = 'Field Agent';
                targetDashboard = '/dashboard/field-agent';
              } else {
                displayRole = positionName || displayRole;
              }
            }
          }
        }
      } catch (fetchErr) {
        console.warn('Profile fetch warning:', fetchErr);
      }

      // Override with authoritative CRM spreadsheet roster when matched
      const rosterEntry = getCrmRosterEntry(authData?.user?.email || email);
      if (rosterEntry) {
        displayName = rosterEntry.name;
        displayRole = rosterEntry.positionTitle;
        targetDashboard =
          rosterEntry.role === 'manager_customer_success'
            ? '/dashboard/manager-customer-success'
            : rosterEntry.role === 'field_agent'
              ? '/dashboard/field-agent'
              : '/dashboard/sales-executive';
      }

      let isAccountActive = profileIsActive;
      try {
        const statusRes = await fetch('/api/v1/account-status/me', { cache: 'no-store' });
        if (statusRes.ok) {
          const statusJson = await statusRes.json();
          if (typeof statusJson?.is_active === 'boolean') {
            isAccountActive = statusJson.is_active;
          }
        }
      } catch {
        // Fallback to profileIsActive and server-side layout guards
      }

      if (!isAccountActive) {
        await supabase.auth.signOut({ scope: 'local' });
        try {
          localStorage.removeItem('andima_user');
        } catch {
          // Ignore storage error
        }
        setErrorMessage('Your account is currently inactive. Please contact your Sales Executive or Manager.');
        setIsSigningIn(false);
        return;
      }

      // Simpan data user ke localStorage
      try {
        localStorage.setItem('andima_user', JSON.stringify({
          id: authData?.user?.id,
          name: displayName,
          role: displayRole,
          email: email.toLowerCase().trim(),
        }));
      } catch (err) {
        console.error(err);
      }

      setSuccessMessage(`Login successful. Welcome, ${displayName}. Redirecting to the dashboard...`);
      window.setTimeout(() => {
        window.location.href = targetDashboard;
      }, 1000);

    } catch {
      setErrorMessage('Unable to reach the login server. Please try again.');
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <main className="relative min-h-screen w-full overflow-x-hidden bg-[#07111F] text-[#0D1B2A] selection:bg-[#3B6FF5] selection:text-white font-sans">
      {/* 1. BACKGROUND GAMBAR LOGISTIK FULL SCREEN */}
      <div className="absolute inset-0 z-0">
        <img
          src="https://images.unsplash.com/photo-1578575437130-527eed3abbec?q=80&w=1600&auto=format&fit=crop"
          alt="Cargo Ship Logistics"
          className="w-full h-full object-cover object-right opacity-60"
        />
        {/* Soft Blending Gradient Overlay */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0D1B2A] via-[#0D1B2A]/85 via-40% to-transparent pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07111F] via-transparent to-transparent pointer-events-none" />
      </div>

      {/* Ambient Light Glows */}
      <div className="absolute -top-20 -left-20 w-96 h-96 bg-[#18C7C0]/30 rounded-full blur-3xl pointer-events-none z-0" />
      <div className="absolute -bottom-20 left-1/3 w-96 h-96 bg-[#3B6FF5]/30 rounded-full blur-3xl pointer-events-none z-0" />

      {/* 2. BRAND TEXT & LOGO */}
      <div className="hidden md:flex absolute top-1/2 -translate-y-1/2 right-8 lg:right-16 xl:right-24 z-20 pointer-events-none flex-col items-end text-right max-w-lg">
        <div className="mb-4">
          <img
            src="https://hebbkx1anhila5yf.public.blob.vercel-storage.com/Logo-ANDIMA-wzx4gpZx20EFE5IYcH3jqabixELIo3.png"
            alt="Logo ANDIMA"
            width="400"
            height="246"
            className="h-20 w-auto object-contain drop-shadow-[0_4px_20px_rgba(0,0,0,0.6)]"
          />
        </div>
        <h1 className="font-heading text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-wider text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.9)] leading-tight">
          PT. ANDIMA<br />
          <span className="font-heading text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-wider text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.9)] leading-tight">TRANSPORTINDO</span>
        </h1>
      </div>

      {/* 3. FORM LOGIN CONTAINER */}
      <div className="relative z-10 min-h-screen w-full flex items-center justify-start px-6 py-8 sm:px-12 lg:px-20">
        <div className="w-full max-w-xl">

          {/* FRAME LIQUID GLASS (GLASSMORPHISM ADVANCED) */}
          <div className="p-8 sm:p-11 rounded-3xl bg-gradient-to-b from-white/85 via-white/70 to-white/60 backdrop-blur-2xl border border-white/80 shadow-[0_20px_50px_rgba(7,17,31,0.5),inset_0_2px_4px_rgba(255,255,255,0.9)] relative overflow-hidden">

            {/* Top Liquid Highlight Specular Glow */}
            <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-3/4 h-32 bg-gradient-to-b from-white/80 to-transparent blur-md pointer-events-none rounded-full" />

            {/* Greeting */}
            <div className="mb-7 text-left relative z-10">
              <h2 className="font-heading text-xl sm:text-2xl font-bold text-[#0D1B2A] tracking-tight">
                {greeting},
              </h2>
              <p className="font-sans text-sm text-[#334155] mt-1.5 font-medium">
                Please sign in with your registered account to access the dashboard.
              </p>
            </div>

            {/* Form Fields */}
            <form onSubmit={handleSubmit} className="space-y-6 font-sans relative z-10" noValidate>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#0F172A] mb-2.5">
                  Email
                </label>
                <input
                  type="email"
                  maxLength={100}
                  placeholder="username@andima.co.id"
                  value={email}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError('');
                  }}
                  disabled={isLocked || isPermanentlyBlocked}
                  className={`w-full px-4.5 py-3.5 rounded-xl bg-white/70 backdrop-blur-md text-[#0D1B2A] placeholder-[#64748B] text-sm focus:outline-none transition-all disabled:opacity-50 border shadow-[inset_0_2px_4px_rgba(0,0,0,0.04)] focus:bg-white font-medium ${
                    emailError
                      ? '!border-rose-400 focus:!border-rose-500 focus:!ring-2 focus:!ring-rose-200'
                      : 'border-white/90 focus:border-[#3B6FF5] focus:ring-2 focus:ring-[#3B6FF5]/30'
                  }`}
                />
                {emailError && (
                  <p className="mt-1.5 text-xs font-medium text-rose-600">{emailError}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#0F172A] mb-2.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    maxLength={128}
                    placeholder="••••••••••••"
                    value={password}
                    onChange={(e: ChangeEvent<HTMLInputElement>) => {
                      setPassword(e.target.value);
                      if (passwordError) setPasswordError('');
                    }}
                    disabled={isLocked || isPermanentlyBlocked}
                    className={`w-full pl-4.5 pr-12 py-3.5 rounded-xl bg-white/70 backdrop-blur-md text-[#0D1B2A] placeholder-[#64748B] text-sm focus:outline-none transition-all disabled:opacity-50 border shadow-[inset_0_2px_4px_rgba(0,0,0,0.04)] focus:bg-white font-medium ${
                      passwordError
                        ? '!border-rose-400 focus:!border-rose-500 focus:!ring-2 focus:!ring-rose-200'
                        : 'border-white/90 focus:border-[#3B6FF5] focus:ring-2 focus:ring-[#3B6FF5]/30'
                    }`}
                  />

                  <button
                    type="button"
                    onMouseDown={() => setShowPassword(true)}
                    onMouseUp={() => setShowPassword(false)}
                    onMouseLeave={() => setShowPassword(false)}
                    onTouchStart={() => setShowPassword(true)}
                    onTouchEnd={() => setShowPassword(false)}
                    disabled={isLocked || isPermanentlyBlocked}
                    tabIndex={-1}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#3B6FF5] p-1 transition-colors disabled:opacity-50"
                  >
                    {showPassword ? (
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    ) : (
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858-5.908A8.982 8.982 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21M3 3l18 18" />
                      </svg>
                    )}
                  </button>
                </div>
                {passwordError && (
                  <p className="mt-1.5 text-xs font-medium text-rose-600">{passwordError}</p>
                )}
              </div>

              {errorMessage && (
                <div className="p-4 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-[#DC2626] text-xs sm:text-sm flex items-center gap-2.5 font-semibold backdrop-blur-md">
                  <svg className="w-5 h-5 shrink-0 fill-current" viewBox="0 0 20 20">
                    <path d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" />
                  </svg>
                  <span>{errorMessage}</span>
                </div>
              )}

              {successMessage && (
                <div className="p-4 rounded-xl bg-[#059669]/10 border border-[#059669]/30 text-[#059669] text-xs sm:text-sm flex items-center gap-2.5 font-semibold backdrop-blur-md">
                  <svg className="w-5 h-5 shrink-0 fill-current" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                  </svg>
                  <span>{successMessage}</span>
                </div>
              )}

              {/* Tombol Login */}
              <button
                type="submit"
                disabled={isLocked || isPermanentlyBlocked || isSigningIn}
                className="w-full py-4 px-5 text-white font-extrabold rounded-xl text-sm tracking-wider uppercase transition-all mt-2 disabled:opacity-50 bg-[#3B6FF5] hover:bg-[#2B5CE5] shadow-[0_8px_25px_rgba(59,111,245,0.4)] active:scale-[0.99] cursor-pointer disabled:cursor-not-allowed font-sans"
              >
                {isPermanentlyBlocked
                  ? 'ACCOUNT BLOCKED'
                  : isLocked
                    ? `Please wait ${countdown}s`
                    : isSigningIn ? 'SIGNING IN…' : 'LOGIN'}
              </button>
            </form>

            <p className="relative z-10 mt-4 text-center text-sm text-[#334155]">
              Don&apos;t have an account?{' '}
              <Link href="/register" className="font-bold text-[#3B6FF5] hover:underline">Register here</Link>
            </p>
          </div>

        </div>
      </div>
    </main>
  );
}
