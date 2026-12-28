import type { Metadata } from "next";
import { Suspense } from "react";
import { ThemeRoot } from "@/components/theme/theme-provider";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = {
  title: "Forgot password",
  description: "Reset the password for your Foodo merchant account. We’ll email you a secure link.",
  alternates: { canonical: "/forgot-password" },
  robots: { index: false, follow: true },
};

export default function ForgotPasswordPage() {
  return (
    <>
      <ThemeRoot />
      {/* useSearchParams (for ?error=link_expired) needs a Suspense boundary to
          keep the page statically renderable. */}
      <Suspense>
        <ForgotPasswordForm />
      </Suspense>
    </>
  );
}
