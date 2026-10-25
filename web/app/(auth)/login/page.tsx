import { strings } from "@/lib/strings";
import { LoginForm } from "./login-form";

// One job: get a valid session without ever putting the token in browser code.
// API calls: POST /api/session/login.
export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-ground px-page py-12">
      <div className="w-full max-w-sm">
        <h1 className="text-hero font-bold text-ink">{strings.login.title}</h1>
        <p className="mt-2 text-muted">{strings.login.subtitle}</p>
        <LoginForm />
      </div>
    </main>
  );
}
