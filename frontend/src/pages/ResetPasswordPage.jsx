import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { AuthLayout } from "../components/auth/AuthLayout.jsx";
import { PasswordField } from "../components/auth/PasswordField.jsx";
import { AuthSuccessDialog } from "../components/auth/AuthSuccessDialog.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { apiRequest, confirmProfileEmailChange } from "../services/api.js";
import { getQueryParam, navigate } from "../utils/navigation.js";
import { getPasswordFieldErrors } from "../utils/authValidation.js";
import { ACCOUNT_POLICY_VERSIONS } from "../../../backend/shared/accountPolicies.mjs";

export function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccessful, setIsSuccessful] = useState(false);
  const [linkUnusable, setLinkUnusable] = useState(false);
  const { clearSession } = useAuth();
  const token = getQueryParam("token");
  const submitting = useRef(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting.current || isSuccessful) return;
    setError("");
    const validation = getPasswordFieldErrors(password, confirmPassword);
    setFieldErrors(validation);
    if (Object.keys(validation).length) {
      event.currentTarget.querySelector(validation.password ? "#new-password" : "#confirm-password").focus();
      return;
    }

    if (!token) {
      setError("Please open the reset link sent to your registered email address.");
      return;
    }

    submitting.current = true;
    try {
      setIsLoading(true);
      await apiRequest("/auth/reset-password", {
        method: "POST",
        body: { token, newPassword: password }
      });
      clearSession();
      setIsSuccessful(true);
      setPassword("");
      setConfirmPassword("");
    } catch (requestError) {
      if (requestError.errors?.length) setFieldErrors({ password: requestError.errors.join(" ") });
      else if (/reset token/i.test(requestError.message)) { setLinkUnusable(true); setError("This reset link has expired or was already used."); }
      else setError(requestError.message);
    } finally {
      submitting.current = false;
      setIsLoading(false);
    }
  }

  return (
    <AuthLayout titleId="reset-page-title" skipTarget="#new-password">
      <form className="auth-password-form" onSubmit={handleSubmit} noValidate>
        <h2 id="reset-page-title" tabIndex={-1}>Reset Your Password</h2>
        <p className="pr-intro">Enter a new password for your account.</p>

        <PasswordField variant="login" showStrength autoComplete="new-password" disabled={isLoading || isSuccessful || linkUnusable}
          id="new-password" label="New password" placeholder="New password" value={password} error={fieldErrors.password}
          onChange={(value) => {setPassword(value);setFieldErrors((previous) => ({...previous, password: ""}));}} />
        <PasswordField
          id="confirm-password"
          label="Confirm password"
          placeholder="Confirm password"
          value={confirmPassword}
          onChange={(value) => {setConfirmPassword(value);setFieldErrors((previous) => ({...previous, confirm: ""}));}}
          error={fieldErrors.confirm}
          variant="login"
          autoComplete="new-password"
          disabled={isLoading || isSuccessful || linkUnusable}
        />

        {error && <p className="auth-form-error" role="alert">{error}</p>}

        {linkUnusable ? <button className="pr-primary" type="button" onClick={() => navigate("/forgot-password")}>
          Request a New Link
        </button> : <button className="pr-primary" type="submit" disabled={isLoading || isSuccessful} aria-busy={isLoading}>
          Reset Password
        </button>}
      </form>
      <AuthSuccessDialog open={isSuccessful} title="Password Reset Successful!"
        className="auth-success-blue-art"
        message="Your password has been updated. Sign in with your new password."
        onContinue={() => navigate("/login")} />
    </AuthLayout>
  );
}

export function ActivateAccountPage() {
  const [agreedToPolicies, setAgreedToPolicies] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccessful, setIsSuccessful] = useState(false);
  const token = getQueryParam("token");
  const submitting = useRef(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting.current || isSuccessful || !agreedToPolicies) return;
    setError("");
    const validation = getPasswordFieldErrors(password, confirmPassword);
    setFieldErrors(validation);
    if (Object.keys(validation).length) {
      event.currentTarget.querySelector(validation.password ? "#activation-password" : "#activation-confirm-password").focus();
      return;
    }

    if (!token) {
      return;
    }

    submitting.current = true;
    try {
      setIsLoading(true);
      await apiRequest("/auth/activate", {
        method: "POST",
        body: { token, newPassword: password, policyAcceptance: { accepted: true, ...ACCOUNT_POLICY_VERSIONS } }
      });
      setIsSuccessful(true);
      setPassword("");
      setConfirmPassword("");
    } catch (requestError) {
      if (requestError.errors?.length) setFieldErrors({ password: requestError.errors.join(" ") });
      else if (/activation token/i.test(requestError.message)) { setError("This activation link has expired or was already used. Contact your property management team for a new link."); }
      else setError(requestError.message);
    } finally {
      submitting.current = false;
      setIsLoading(false);
    }
  }
  const shownError = error || (!token ? "This activation link is incomplete. Open the link from your activation email, or contact your property management team for a new link." : "");

  return (
    <AuthLayout titleId="activate-page-title" skipTarget="#activation-password" showPolicyLinks={false}>
      <form className="auth-password-form" onSubmit={handleSubmit} noValidate>
        <h2 id="activate-page-title" tabIndex={-1}>Set Your Password</h2>
        <p className="pr-intro">For your security, please set a new password before continuing to your account.</p>

        <PasswordField variant="login" showStrength autoComplete="new-password" disabled={isLoading || isSuccessful}
          id="activation-password" label="New password" placeholder="New password" value={password} error={fieldErrors.password}
          onChange={(value) => {setPassword(value);setFieldErrors((previous) => ({...previous, password: ""}));}} />
        <PasswordField
          id="activation-confirm-password"
          label="Confirm password"
          placeholder="Confirm password"
          value={confirmPassword}
          onChange={(value) => {setConfirmPassword(value);setFieldErrors((previous) => ({...previous, confirm: ""}));}}
          error={fieldErrors.confirm}
          variant="login"
          autoComplete="new-password"
          disabled={isLoading || isSuccessful}
        />

        <div className="auth-policy-agreement">
          <input id="activation-policy-agreement" type="checkbox" checked={agreedToPolicies}
            disabled={isLoading || isSuccessful} onChange={event => setAgreedToPolicies(event.target.checked)} required />
          <label htmlFor="activation-policy-agreement">
            I have read the <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Notice</a> and agree to the{" "}
            <a href="/terms" target="_blank" rel="noopener noreferrer">Terms of Use</a>.
          </label>
        </div>
        {shownError && <p className="auth-form-error" role="alert">{shownError}</p>}

        <button className="pr-primary" type="submit" aria-busy={isLoading} disabled={isLoading || isSuccessful || !agreedToPolicies}>
          {"Set Password"}
        </button>
      </form>
      <AuthSuccessDialog open={isSuccessful} title="Account Activated!"
        message="Your account is ready. Sign in to access the Parcel Nexus."
        onContinue={() => navigate("/login?from=activation")} />
    </AuthLayout>
  );
}

export function VerifyEmailChangePage() {
  const [status, setStatus] = useState("verifying");
  const [error, setError] = useState("");
  const { clearSession } = useAuth();
  const token = getQueryParam("token");
  const verification = useRef(null);
  const clearSessionRef = useRef(clearSession);

  useEffect(() => {
    clearSessionRef.current = clearSession;
  }, [clearSession]);

  useEffect(() => {
    if (!token) {
      verification.current = null;
      setStatus("failed");
      setError("Please open the verification link sent to your new email address.");
      return;
    }

    let active = true;
    setStatus("verifying");
    setError("");
    // Reuse the request when Strict Mode reruns this effect: confirming consumes the token.
    if (verification.current?.token !== token) {
      verification.current = { token, request: confirmProfileEmailChange(token) };
    }
    verification.current.request.then(() => {
      if (!active) return;
      clearSessionRef.current();
      setStatus("successful");
    }, requestError => {
      if (!active) return;
      setStatus("failed");
      setError(requestError.message);
    });
    return () => { active = false; };
  }, [token]);

  return (
    <AuthLayout titleId="verify-email-title">
      <section className="login-account-result" aria-live="polite">
          <h2 id="verify-email-title" className={status === "verifying" ? "sr-only" : undefined} tabIndex={-1}>{status === "failed" ? "Unable to verify your email" : "Verify your email"}</h2>
          {status === "failed" && <p className="pr-intro">We couldn’t verify your email address.</p>}
        {status === "failed" && <p className="auth-form-error" role="alert">{error || "Email verification link is invalid or expired."}</p>}
        {status === "verifying" ? <p className="pr-intro" role="status">Verifying your email…</p> : null}
        {status === "failed" && (
          <button className="pr-primary" type="button" onClick={() => navigate("/login")}>
            Back to sign in <ArrowRight size={18} aria-hidden="true" />
          </button>
        )}
      </section>
      <AuthSuccessDialog open={status === "successful"} title="Email Verified"
        message="Your email address has been updated. Sign in again with your new email."
        className="auth-success-blue-art" continueLabel="Back to sign in"
        onContinue={() => navigate("/login")} />
    </AuthLayout>
  );
}
