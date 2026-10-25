import { strings } from "@/lib/strings";
import { LoginForm } from "./login-form";

// One job: get a valid session without ever putting the token in browser code.
// API calls: POST /api/session/login.
export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-page px-page py-8 md:py-12">
      <div className="w-full md:max-w-md">
        <div className="overflow-hidden rounded-card border border-line bg-card">
          <div className="bg-primary p-6 text-white md:p-8">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="grid h-12 w-12 place-items-center rounded-control bg-primary-tint text-page-title font-bold text-primary"
              >
                S
              </span>
              <div>
                <p className="text-small font-semibold text-primary-tint">
                  {strings.appName}
                </p>
                <h1 className="text-page-title font-bold text-white">
                  {strings.login.heading}
                </h1>
              </div>
            </div>
            <p className="mt-4 text-primary-tint">{strings.login.subtitle}</p>
          </div>

          <div className="p-6 md:p-8">
            <LoginForm />
          </div>
        </div>
      </div>
    </main>
  );
}
