import { useEffect, useState, type SyntheticEvent } from "react";

import { useSignIn } from "@/api/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/**
 * Full-page sign-in. First-run account setup stays in the classic UI, so
 * while no user exists this page only points there.
 */
export function SignInPage({ setupRequired }: { setupRequired: boolean }) {
  const signIn = useSignIn();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    document.title = "Atlas — Sign in";
  }, []);

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    // The server normalizes case; spaces from pasting are not part of the address.
    signIn.mutate({ email: email.trim(), password });
  };

  // After a failed attempt both fields are suspect, and the error names why.
  const invalid = signIn.error
    ? { "aria-invalid": true, "aria-describedby": "sign-in-error" }
    : undefined;

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{setupRequired ? "Set up Atlas" : "Sign in"}</CardTitle>
          {setupRequired && (
            <CardDescription>
              First-run setup happens in the{" "}
              <a href="/" className="underline underline-offset-4">
                classic UI
              </a>
              . Come back here once the first account exists.
            </CardDescription>
          )}
        </CardHeader>
        {!setupRequired && (
          <CardContent>
            <form onSubmit={submit}>
              <FieldGroup>
                {signIn.error && <FieldError id="sign-in-error">{signIn.error.message}</FieldError>}
                <Field>
                  <FieldLabel htmlFor="email">Email</FieldLabel>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="username"
                    autoFocus
                    required
                    {...invalid}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="password">Password</FieldLabel>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    {...invalid}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </Field>
                <Button type="submit" disabled={signIn.isPending}>
                  Sign in
                </Button>
                <p className="text-sm text-muted-foreground">
                  Forgot your password? Ask an admin to reset it.
                </p>
              </FieldGroup>
            </form>
          </CardContent>
        )}
      </Card>
    </main>
  );
}
