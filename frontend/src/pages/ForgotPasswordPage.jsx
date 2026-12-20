import { useRef, useState } from "react";
import { ResetEmailSentArt } from "../components/auth/ResetEmailSentArt.jsx";

import { AuthFieldError } from "../components/common/AuthFieldError.jsx";
import { AuthSuccessDialog } from "../components/auth/AuthSuccessDialog.jsx";
import { useResendCooldown } from "../hooks/useResendCooldown.js";
import { sendPasswordResetLink } from "../services/api.js";
import { navigate } from "../utils/navigation.js";
import { getEmailFieldError } from "../utils/authValidation.js";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [successOpen, setSuccessOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSentEmail, setHasSentEmail] = useState(false);
  const submitting = useRef(false);
  const { secondsRemaining, isCoolingDown, startCooldown } = useResendCooldown(60);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting.current || isCoolingDown) return;
    setError("");

    const validation = getEmailFieldError(email, event.currentTarget.querySelector("#forgot-email").validity.typeMismatch);
    setEmailError(validation);
    if (validation) {
      event.currentTarget.querySelector("#forgot-email").focus();
      return;
    }

    submitting.current = true;
    try {
      setIsLoading(true);
      await sendPasswordResetLink(email);
      setHasSentEmail(true);
      setSuccessOpen(true);
      startCooldown();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      submitting.current = false;
      setIsLoading(false);
    }
  }

  return (
    <>
      <h2 id="reset-password-title">Reset Your Password</h2>
      <p className="pr-intro">Enter your registered email address and we’ll send you a password reset link.</p>
      <form className="auth-recovery-form" onSubmit={handleSubmit} noValidate>
        <div className="pr-field">
          <label htmlFor="forgot-email">Email address</label>
            <input
              id="forgot-email"
              type="email"
              value={email}
              onChange={(event) => {setEmail(event.target.value);setEmailError("");}}
              placeholder="Enter your email address"
              autoComplete="email"
              required
              disabled={isLoading}
              aria-invalid={Boolean(emailError)}
              aria-describedby={emailError ? "forgot-email-error" : undefined}
            />
          <AuthFieldError id="forgot-email-error" message={emailError} />
        </div>

        {error && <p className="auth-form-error" role="alert">{error}</p>}

        <button className="pr-primary" type="submit" disabled={isLoading || isCoolingDown} aria-busy={isLoading}>
          {isCoolingDown ? (
            `Resend email in ${secondsRemaining}s`
          ) : (
            hasSentEmail ? "Resend Email" : "Send Reset Link"
          )}
        </button>

        <p className="login-reset-return">
          Remember your password?{" "}
          <button className="pr-text-button" type="button" onClick={() => navigate("/login")}>
            Sign In
          </button>
        </p>
      </form>
      <AuthSuccessDialog open={successOpen} title="Check Your Email"
        message="If your email address is registered and active, you’ll receive a password reset link shortly."
        continueLabel="Back to sign in" secondaryLabel="Close"
        className="auth-reset-email-success" artwork={<ResetEmailSentArt />}
        onContinue={() => navigate("/login")} onDismiss={() => setSuccessOpen(false)} />
    </>
  );
}
