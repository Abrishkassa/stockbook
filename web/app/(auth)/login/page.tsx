import { I18nProvider } from "@/lib/i18n/client";
import { getRequestI18n } from "@/lib/i18n/server";
import { LanguageSwitch } from "@/components/language-switch";
import { LoginForm } from "./login-form";

// One job: get a valid session without ever putting the token in browser code.
// API calls: POST /api/session/login.
export default async function LoginPage() {
  const { strings, locale } = await getRequestI18n();
  return (
    <I18nProvider locale={locale} strings={strings}>
      <main className="flex min-h-dvh items-center justify-center bg-page px-page py-8 md:py-12">
        <div className="w-full md:max-w-md">
          <div className="mb-3 flex justify-end">
            <LanguageSwitch />
          </div>
          <div className="overflow-hidden rounded-card border border-line bg-card">
            <div className="bg-primary p-6 text-white md:p-8">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="grid min-h-12 min-w-12 place-items-center rounded-control bg-primary-tint px-2 text-page-title font-bold text-primary"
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
    </I18nProvider>
  );
}
