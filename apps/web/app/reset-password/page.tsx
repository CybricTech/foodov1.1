import type { Metadata } from "next";
import { ThemeRoot } from "@/components/theme/theme-provider";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata: Metadata = {
  title: "Choose a new password",
  description: "Set a new password for your Foodo merchant account.",
  alternates: { canonical: "/reset-password" },
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage() {
  return (
    <>
      <ThemeRoot />
      <ResetPasswordForm />
    </>
  );
}
