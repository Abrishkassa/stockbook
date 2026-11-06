import { strings } from "@/lib/strings";
import { LoginForm } from "./login-form";

// One job: get a valid session without ever putting the token in browser code.
// API calls: POST /api/session/login.
export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-page px-page py-6">
      <div className="w-full max-w-sm">
        <section className="overflow-hidden rounded-card border border-line bg-card">
          <div className="bg-primary p-4 text-white">
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="grid size-10 place-items-center rounded-control bg-primary-tint text-body font-bold text-primary"
              >
                S
              </span>
              <div className="min-w-0">
                <p className="text-small font-semibold text-primary-tint">
                  {strings.appName}
                </p>
                <h1 className="text-page-title font-bold text-white">
                  {strings.login.heading}
                </h1>
              </div>
            </div>
            <p className="mt-2 text-small text-primary-tint">
              {strings.login.subtitle}
            </p>
          </div>

          <div className="p-4">
            <LoginForm />
          </div>
        </section>
      </div>
    </main>
  );
}
