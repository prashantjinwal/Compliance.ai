import { LoginForm } from "@/components/auth/login-form";

type LoginPageProps = {
  searchParams?: {
    callbackUrl?: string | string[];
  };
};

function getSearchParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  const callbackUrl = getSearchParam(searchParams?.callbackUrl) ?? "/dashboard";

  return (
    <LoginForm
      callbackUrl={callbackUrl}
      googleEnabled={Boolean(
        (process.env.GOOGLE_CLIENT_ID || process.env.AUTH_GOOGLE_ID) &&
          (process.env.GOOGLE_CLIENT_SECRET || process.env.AUTH_GOOGLE_SECRET)
      )}
      magicLinkEnabled={Boolean(
        (process.env.RESEND_API_KEY || process.env.AUTH_RESEND_KEY) &&
          process.env.EMAIL_FROM
      )}
    />
  );
}
