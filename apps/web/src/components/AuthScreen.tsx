"use client";

import { LoginInputSchema, RegisterInputSchema, type UserDto } from "@virallens/shared";
import { useState, type FormEvent, type JSX } from "react";
import { apiClient } from "@/services/api-client";

interface IAuthScreenProps {
  onAuthenticated: (user: UserDto) => void;
}

interface IFieldErrors {
  email?: string;
  password?: string;
}

export function AuthScreen({ onAuthenticated }: IAuthScreenProps): JSX.Element {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<IFieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const hasMinLen = password.length >= 8;
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);

  function validateForm(): boolean {
    const schema = mode === "register" ? RegisterInputSchema : LoginInputSchema;
    const result = schema.safeParse({ email, password });
    if (result.success) {
      setFieldErrors({});
      return true;
    }

    const nextErrors: IFieldErrors = {};
    for (const issue of result.error.issues) {
      const field = issue.path[0];
      if (field === "email" && !nextErrors.email) {
        nextErrors.email = issue.message;
      }
      if (field === "password" && !nextErrors.password) {
        nextErrors.password = issue.message;
      }
    }
    setFieldErrors(nextErrors);
    return false;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setServerError(null);

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const user =
        mode === "register"
          ? await apiClient.register(normalizedEmail, password)
          : await apiClient.login(normalizedEmail, password);
      onAuthenticated(user);
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Authentication failed");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen bg-slate-950 text-slate-100 lg:grid-cols-2">
      <div className="hidden flex-col justify-between border-r border-slate-800 bg-slate-900/60 p-12 lg:flex">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-700 bg-slate-800/80 px-3 py-1 text-xs font-medium text-slate-200">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            ViralLens Document Intelligence
          </div>
          <h1 className="mt-8 text-4xl font-semibold tracking-tight text-white">
            Answers you can verify, from documents you own.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-400">
            Upload contracts, technical manuals, and reports. Every answer is grounded strictly in
            your latest document versions with inline page citations.
          </p>
        </div>

        <dl className="grid grid-cols-1 gap-4 border-t border-slate-800 pt-8 text-xs">
          <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
            <dt className="font-semibold text-slate-200">Strict Tenant Isolation</dt>
            <dd className="mt-1 text-slate-400">
              PostgreSQL Row-Level Security + httpOnly session cookies isolate every file, chunk,
              and chat.
            </dd>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
            <dt className="font-semibold text-slate-200">Magic-Byte &amp; 25 MB Guards</dt>
            <dd className="mt-1 text-slate-400">
              Only verified PDF, DOCX, TXT, and Markdown files up to 25 MB are accepted.
            </dd>
          </div>
        </dl>
      </div>

      <div className="flex items-center justify-center bg-slate-50 px-6 py-12 text-slate-900">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="mb-6">
            <span className="inline-block rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold tracking-wide text-white">
              ViralLens
            </span>
            <h2 className="mt-3 text-xl font-semibold text-slate-900">
              {mode === "login" ? "Sign in to your workspace" : "Create your private workspace"}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {mode === "login"
                ? "Enter your credentials to access your indexed documents."
                : "Your documents and chat history remain private to your account."}
            </p>
          </div>

          <div className="mb-6 grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setFieldErrors({});
                setServerError(null);
              }}
              className={`rounded-md py-2 transition ${
                mode === "login"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setFieldErrors({});
                setServerError(null);
              }}
              className={`rounded-md py-2 transition ${
                mode === "register"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Create account
            </button>
          </div>

          <form
            noValidate
            onSubmit={(event) => void handleSubmit(event)}
            className="space-y-4"
          >
            <div>
              <label htmlFor="email" className="block text-xs font-medium text-slate-700">
                Email address
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  }
                }}
                placeholder="you@company.com"
                className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 focus:outline-none ${
                  fieldErrors.email
                    ? "border-red-400 focus:border-red-500"
                    : "border-slate-300 focus:border-slate-900"
                }`}
              />
              {fieldErrors.email && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="password" className="block text-xs font-medium text-slate-700">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  }
                }}
                placeholder={mode === "register" ? "At least 8 chars, letters & numbers" : "••••••••"}
                className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 focus:outline-none ${
                  fieldErrors.password
                    ? "border-red-400 focus:border-red-500"
                    : "border-slate-300 focus:border-slate-900"
                }`}
              />
              {fieldErrors.password && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.password}</p>
              )}

              {mode === "register" && (
                <ul className="mt-2 space-y-1 text-xs">
                  <li className={hasMinLen ? "text-emerald-700" : "text-slate-500"}>
                    {hasMinLen ? "✓" : "○"} Minimum 8 characters
                  </li>
                  <li className={hasLetter ? "text-emerald-700" : "text-slate-500"}>
                    {hasLetter ? "✓" : "○"} At least one letter
                  </li>
                  <li className={hasNumber ? "text-emerald-700" : "text-slate-500"}>
                    {hasNumber ? "✓" : "○"} At least one number
                  </li>
                </ul>
              )}
            </div>

            {serverError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {serverError}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting
                ? "Please wait..."
                : mode === "register"
                  ? "Create account"
                  : "Sign in"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
