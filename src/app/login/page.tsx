import { redirect } from "next/navigation";
import { getAuthConfig, getAuthMode, getHortusConfig } from "@/lib/auth/config";
import { getCurrentUser } from "@/lib/auth/current-user";
import { isLoginErrorCode, loginErrorMessage } from "@/lib/auth/login-errors";
import { BrandPanel } from "./brand-panel";
import { LoginForm } from "./login-form";

interface LoginPageProps {
  searchParams: Promise<{ error?: string; next?: string; logged_out?: string; retry?: string }>;
}

function safeNext(value: string | undefined): string {
  return value?.startsWith("/") && !value.startsWith("//") ? value : "/workflows";
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const mode = getAuthMode();
  const params = await searchParams;
  const next = safeNext(params.next);

  if (mode !== "disabled") {
    const currentUser = await getCurrentUser().catch(() => null);
    if (currentUser) redirect(next);
  }

  let providerHost = "your identity provider";
  const retryAfter = Number(params.retry);
  let error = params.error
    ? loginErrorMessage(isLoginErrorCode(params.error) ? params.error : "auth", {
        retryAfter,
      })
    : null;

  if (mode === "oidc") {
    try {
      providerHost = new URL(getAuthConfig().issuer).host;
    } catch {
      error = loginErrorMessage("config");
    }
  } else if (mode === "hortus") {
    try {
      getHortusConfig();
    } catch {
      error = loginErrorMessage("config");
    }
  } else {
    error = null;
  }

  return (
    <main className="grid min-h-screen bg-background lg:grid-cols-[1.05fr_1fr]">
      <BrandPanel />
      <div className="flex items-center justify-center px-5 py-12 sm:px-8">
        <LoginForm
          mode={mode}
          next={next}
          providerHost={providerHost}
          error={error}
          notice={params.logged_out ? "You have been signed out." : null}
        />
      </div>
    </main>
  );
}
