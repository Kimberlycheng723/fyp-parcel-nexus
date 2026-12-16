import { Building2, Check, Clock3, Lock, Mail, Pencil, Save, UserRound, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { ProtectedLayout } from "../components/ProtectedLayout.jsx";
import { LoadingSkeleton } from '../components/Spinner.jsx';
import { ModalBackdrop } from '../components/ModalBackdrop.jsx';
import { ProfilePhoto } from '../components/ProfilePhoto.jsx';
import { ProfilePhoneField } from '../components/ProfilePhoneField.jsx';
import { EmailVerificationDialog } from '../components/EmailVerificationDialog.jsx';
import { AuthFieldError } from '../components/AuthFieldError.jsx';
import { useSaveFeedback } from '../hooks/useSaveFeedback.js';
import { splitProfilePhone, profilePhoneNumber, formatProfilePhone } from '../utils/profilePhone.js';
import { isValidAccountEmail } from '../utils/authValidation.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useResendCooldown } from "../hooks/useResendCooldown.js";
import {
  disableBrowserPushForCurrentBrowser,
  enableBrowserPushForCurrentBrowser,
} from "../services/browserPush.js";
import {
  apiRequest,
  getNotificationPreferences,
  requestProfileEmailChange,
  sendPasswordResetLink,
  updateNotificationPreferences
} from "../services/api.js";

const NOTIFICATION_TYPE_DETAILS = {
  PARCEL_COLLECTED: { label: 'Parcel Collections', description: 'Notices when parcels are collected for your unit.' },
  COLLECTION_REVERSED: { label: 'Collection Corrections', description: 'Notices when a parcel is returned to your collection list.' },
  PARCEL_REMOVED: { label: 'Parcel Removals', description: 'Notices when a parcel is removed from your unit’s records.' },
  PASSWORD_CHANGED: { label: 'Password Changes', description: 'Notices when your account password changes.' },
  PASSWORD_RESET_COMPLETED: { label: 'Password Resets', description: 'Notices after a password reset is completed.', requiredEmail: true },
  ACCOUNT_EMAIL_CHANGED: { label: 'Email Changes', description: 'Notices when your sign-in email changes.', requiredEmail: true },
  NEW_DEVICE_SIGN_IN: {
    label: 'New Device Sign-ins',
    description: 'Alerts when a new or unrecognised browser signs in. In-app alerts are always on.'
  },
  PARCEL_ARRIVAL: {
    label: "Parcel Arrival",
    description: "Notifications when a parcel is registered for your unit."
  },
  PARCEL_OVERDUE: {
    label: "Overdue Reminder",
    description: "Notifications when a parcel passes its collection deadline."
  },
  PARCEL_UNIT_CHANGED: {
    label: 'Parcel Unit Changes',
    description: 'Notifications when staff correct a parcel assigned to your unit.'
  },
  PARCEL_ROOM_CHANGED: {
    label: 'Parcel Room Changes',
    description: 'Notifications when staff change the storage room for your parcel.'
  },
  DISPUTE_UPDATED: {
    label: "Issue Updates",
    description: "Notifications about changes to your issues."
  }
};

function emptyProfileForm(profile, pendingEmail = '') {
  const phone = splitProfilePhone(profile?.phone_number);
  return {
    email: pendingEmail || profile?.email || "",
    phone_number: profile?.phone_number || "",
    phone_country: phone.country,
    phone_national: phone.national,
    full_name: [profile?.first_name, profile?.last_name].filter(Boolean).join(' ')
  };
}

function unitLabel(profile) {
  return profile?.unit?.full_unit_code || profile?.unit?.unit_number || "Not assigned";
}

function roleLabel(role) {
  return (role || "ACCOUNT").replace("_", " ");
}

function ProfileLayout({ embedded, profile, children }) {
  return embedded ? children : <ProtectedLayout profile={profile}>{children}</ProtectedLayout>;
}

export function ProfilePage({ embedded = false, active = true, onCancel, onBusyChange }) {
  const { refreshUser } = useAuth();
  const Content = embedded ? 'div' : 'main';
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(emptyProfileForm());
  const [isEditing, setIsEditing] = useState(embedded);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState('');
  const [sentEmail, setSentEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const saveFeedback = useSaveFeedback();
  const submitting = useRef(false);
  const emailReturnFocus = useRef(null);
  const emailCooldown = useResendCooldown(60);
  const [error, setError] = useState("");
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [hasPasswordEmailSent, setHasPasswordEmailSent] = useState(false);
  const passwordEmailCooldown = useResendCooldown(60);

  const isResident = profile?.role === "RESIDENT";
  const separateSettings = embedded || ['RESIDENT', 'GUARD'].includes(profile?.role);
  const isSuperAdmin = profile?.role === "SUPER_ADMIN";
  const isNamedRole = profile && profile.role !== "RESIDENT";
  const baseline = emptyProfileForm(profile, sentEmail);
  const profileDirty = Boolean(profile && isEditing && (['email', 'full_name',
    ...(separateSettings ? ['phone_country', 'phone_national'] : ['phone_number'])].some(key => form[key] !== baseline[key])));
  const phone = separateSettings ? profilePhoneNumber(form.phone_country, form.phone_national) : form.phone_number.trim();
  const validation = {};
  if (!form.email.trim()) validation.email = 'Email is required.';
  else if (!isValidAccountEmail(form.email.trim())) validation.email = 'Enter a valid email address.';
  if (!phone) validation.phone_number = phone === '' ? 'Phone number is required.' : 'Enter a valid phone number for the selected country.';
  else if (!separateSettings && !/^\+?[0-9 ()-]{7,25}$/.test(phone)) validation.phone_number = 'Enter a valid phone number.';
  if (isNamedRole && !form.full_name.trim()) validation.full_name = 'Full name is required.';
  const hasPhone = (separateSettings ? form.phone_national : form.phone_number).trim();
  const canSaveProfile = !isSaving && !photoBusy && Boolean(hasPhone && form.email.trim()) && !validation.full_name;

  async function loadProfile() {
    setIsLoading(true);
    setError("");

    try {
      const data = await apiRequest("/profile");
      // A pending change (requested here or by management) stays visible after a refresh.
      const pending = data.profile.pending_email_change;
      const pendingEmail = pending && !pending.expired ? pending.email.toLowerCase() : '';
      setProfile(data.profile);
      setSentEmail(pendingEmail);
      setForm(emptyProfileForm(data.profile, pendingEmail));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadProfile();
  }, []);
  useEffect(() => {
    onBusyChange?.(isSaving || photoBusy);
    return () => onBusyChange?.(false);
  }, [isSaving, photoBusy, onBusyChange]);
  useEffect(() => {
    if (embedded && !active && profile) {
      setForm(emptyProfileForm(profile, sentEmail));
      setError('');
      setEmailError('');
      setFieldErrors({}); saveFeedback.clearSaved();
    }
  }, [active, embedded, profile, sentEmail, saveFeedback.clearSaved]);
  useEffect(() => {
    if (!active || !sentEmail || form.email.trim().toLowerCase() !== sentEmail || profile?.email.toLowerCase() === sentEmail) return;
    let cancelled = false, checking = false;
    async function checkVerification() {
      if (document.visibilityState === 'hidden' || checking || submitting.current) return;
      checking = true;
      try {
        const data = await apiRequest('/profile');
        if (!cancelled && data.profile.email.toLowerCase() === sentEmail) {
          setProfile(data.profile); setEmailError('');
          setFieldErrors(current => ({ ...current, email: '' }));
        }
      } catch {
        // Save reports request failures; returning to this tab should not show a new error.
      } finally { checking = false; }
    }
    window.addEventListener('focus', checkVerification);
    document.addEventListener('visibilitychange', checkVerification);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', checkVerification);
      document.removeEventListener('visibilitychange', checkVerification);
    };
  }, [active, sentEmail, form.email, profile?.email]);

  function updateField(field, value) {
    saveFeedback.clearSaved(); setError('');
    setFieldErrors(current => ({ ...current, [field]: '' }));
    if (field === 'email') setEmailError('');
    setForm((current) => ({
      ...current,
      [field]: value
    }));
  }

  function updatePhone(country, national) {
    saveFeedback.clearSaved(); setError('');
    setFieldErrors(current => ({ ...current, phone_number: '' }));
    setForm(current => ({ ...current, phone_country: country, phone_national: national }));
  }

  function focusField(field) {
    const form = document.getElementById('profile-contact-form');
    const input = form?.querySelector(`[data-profile-field="${field}"]`)
      || (field === 'phone_number' ? form?.querySelector('input[type="tel"]') : null);
    input?.focus();
  }

  async function handleSave(event) {
    event.preventDefault();
    if (submitting.current || photoBusy) return;
    setError("");
    setEmailError('');
    saveFeedback.clearSaved();
    setFieldErrors(validation);
    if (Object.keys(validation).length) {
      focusField(['full_name', 'email', 'phone_number'].find(field => validation[field]));
      return;
    }

    emailReturnFocus.current = event.nativeEvent.submitter || document.activeElement;
    submitting.current = true;
    try {
      setIsSaving(true);
      const requestedEmail = form.email.trim().toLowerCase();
      const data = await apiRequest("/profile", {
        method: "PUT",
        body: {
          phone_number: phone,
          ...(!isResident ? { full_name: form.full_name } : {})
        }
      });

      setProfile(data.profile);
      await refreshUser();
      setForm({ ...emptyProfileForm(data.profile), ...(separateSettings ? { email: form.email } : {}) });
      if (requestedEmail !== data.profile.email.trim().toLowerCase()) {
        if (requestedEmail === sentEmail && emailCooldown.isCoolingDown) {
          setVerificationEmail(requestedEmail);
        } else {
          try {
            const result = await requestProfileEmailChange(requestedEmail);
            if (!result.unchanged) {
              setSentEmail(requestedEmail); setVerificationEmail(requestedEmail); emailCooldown.startCooldown();
            } else {
              const latest = await apiRequest('/profile');
              setProfile(latest.profile);
              await refreshUser();
            }
          } catch (requestError) {
            setEmailError(`Your other profile details were saved. ${requestError.message || 'Verification email could not be sent. Please try again.'}`);
            requestAnimationFrame(() => focusField('email'));
            return;
          }
        }
      }
      setIsEditing(embedded);
      saveFeedback.markSaved();
    } catch (requestError) {
      if (requestError.fieldErrors && Object.keys(requestError.fieldErrors).length) {
        setFieldErrors(requestError.fieldErrors);
        requestAnimationFrame(() => focusField(['full_name', 'email', 'phone_number'].find(field => requestError.fieldErrors[field])));
      } else setError(requestError.message);
    } finally {
      submitting.current = false;
      setIsSaving(false);
    }
  }

  if (!isLoading && !profile) return <ProfileLayout embedded={embedded}><p role="alert" className="account-error">{error || 'Profile could not be loaded.'}</p><button type="button" className="dispute-secondary-button" onClick={loadProfile}>Try Again</button></ProfileLayout>;
  if (isLoading) {
    return (
      <ProfileLayout embedded={embedded} profile={profile}>
        <Content className="profile-loading">
          <LoadingSkeleton label="Loading profile" />
        </Content>
      </ProfileLayout>
    );
  }

  return (
    <ProfileLayout embedded={embedded} profile={profile}>
      <Content data-unsaved-changes={profileDirty} data-unsaved-busy={isSaving || photoBusy} className={`profile-page animate-rise${separateSettings ? ' account-profile-page account-profile-redesign' : ''}`}>
        <div className={separateSettings ? 'account-profile-editor' : undefined}>
        {separateSettings && <ProfilePhoto profile={profile} onUpdated={setProfile} onBusyChange={setPhotoBusy} panel />}
        <section className={`settings-card${separateSettings ? ' is-profile-summary' : ''}`}>
          <div className="card-heading">
            <div>
              <h2>{isResident && !embedded ? "Account Information" : "Personal Information"}</h2>
              {!separateSettings && <p>Your contact details. Used for parcel notifications and issue follow-ups.</p>}
            </div>
            {!separateSettings && <button className="secondary-button" type="button" disabled={isSaving} onClick={() => { setForm(emptyProfileForm(profile)); setError(''); setIsEditing((value) => !value); }}>
              {isEditing ? <X size={17} /> : <Pencil size={17} />}
              {isEditing ? "Cancel" : "Edit"}
            </button>}
          </div>

          <form id="profile-contact-form" onSubmit={handleSave} noValidate>
            {separateSettings ? <ProfileDetails profile={profile} editing={isEditing} form={form} disabled={isSaving} onFieldChange={updateField}
              emailError={emailError || fieldErrors.email} fieldErrors={fieldErrors} sentEmail={sentEmail}
              onPhoneChange={updatePhone} /> : <div className="profile-grid">
              {!isResident && (
                  <ProfileInput
                    label="Full Name"
                    field="full_name" error={fieldErrors.full_name}
                    icon={separateSettings ? UserRound : null}
                    value={form.full_name}
                    readOnly={!isEditing}
                    onChange={(value) => updateField("full_name", value)}
                  />
              )}

              <ProfileInput
                label="Email"
                field="email" error={emailError || fieldErrors.email}
                icon={separateSettings ? Mail : null}
                value={form.email}
                readOnly={!isEditing}
                onChange={(value) => updateField("email", value)}
              />
              {separateSettings ? <ProfilePhoneField country={form.phone_country} number={form.phone_national} readOnly={!isEditing || isSaving}
                onChange={(country, national) => setForm(current => ({ ...current, phone_country: country, phone_national: national }))} /> : <ProfileInput
                label="Phone Number"
                field="phone_number" error={fieldErrors.phone_number}
                value={form.phone_number}
                readOnly={!isEditing}
                onChange={(value) => updateField("phone_number", value)}
              />}

              {isResident && (
                <ReadOnlyField
                  label="Unit"
                  decorated={separateSettings}
                  value={unitLabel(profile)}
                  note="Unit is set by management. Contact the office to request a change."
                  wide
                />
              )}

              {profile?.role === "SUPER_ADMIN" && (
                <ReadOnlyField label="Role" value={roleLabel(profile.role)} wide />
              )}
            </div>}

            <AuthFieldError id="profile-save-error" message={error} />

            {!separateSettings && <div className="profile-actions">
              <button className="link-button danger-action" type="button" onClick={() => setIsPasswordModalOpen(true)}>
                <Lock size={15} /> Change Password
              </button>

              {isEditing && (
                <button data-unsaved-save className="save-button" type="submit" aria-busy={isSaving} disabled={!canSaveProfile}>
                  {saveFeedback.saved ? <><Check size={16} aria-hidden="true" /> Saved</> : <><Save size={16} /> Save Changes</>}
                </button>
              )}
            </div>}
          </form>
        </section>
        </div>

        {separateSettings && <div className="profile-external-actions">
          {isEditing && <button data-unsaved-save className="save-button settings-profile-save" type="submit" form="profile-contact-form" aria-busy={isSaving} disabled={!canSaveProfile} aria-live="polite" data-saved={saveFeedback.saved}>
            {saveFeedback.saved ? <><Check size={16} aria-hidden="true" /> Saved</> : 'Save Changes'}
          </button>}
          <button className="secondary-button profile-cancel-button" type="button" disabled={isSaving} onClick={() => { setForm(emptyProfileForm(profile, sentEmail)); setError(''); setEmailError(''); setFieldErrors({}); saveFeedback.clearSaved(); if (embedded) onCancel?.(); else setIsEditing(value => !value); }}>
            {!embedded && (isEditing ? <X size={17} /> : <Pencil size={17} />)}{isEditing ? 'Cancel' : 'Edit'}
          </button>
        </div>}

        {!separateSettings && <NotificationPreferences role={profile?.role} />}
      </Content>

      {verificationEmail && <EmailVerificationDialog email={verificationEmail} returnFocus={emailReturnFocus.current} onClose={() => setVerificationEmail('')} />}

      {isPasswordModalOpen && (
        <ChangePasswordModal
          email={profile?.email}
          hasSentEmail={hasPasswordEmailSent}
          onEmailSent={() => setHasPasswordEmailSent(true)}
          cooldown={passwordEmailCooldown}
          onClose={() => setIsPasswordModalOpen(false)}
        />
      )}
    </ProfileLayout>
  );
}

function ProfileDetails({ profile, editing, form, disabled, onFieldChange, onPhoneChange, emailError, fieldErrors = {}, sentEmail }) {
  const id = useId();
  const email = form.email.trim().toLowerCase();
  const emailState = email === profile.email.toLowerCase() ? 'verified' : email && email === sentEmail ? 'pending' : 'new';
  const emailStatus = emailState === 'verified' ? 'Verified' : emailState === 'pending' ? 'Pending verification' : 'New email';
  const EmailStatusIcon = emailState === 'verified' ? Check : emailState === 'pending' ? Clock3 : Mail;
  const rows = [
    ...(profile.role === 'RESIDENT' ? [] : [{ field: 'full_name', label: 'Full Name', value: [profile.first_name, profile.last_name].filter(Boolean).join(' ') }]),
    { field: 'email', label: 'Email', value: profile.email },
    { field: 'phone_number', label: 'Phone Number', value: formatProfilePhone(profile.phone_number) },
    ...(profile.role === 'RESIDENT' ? [{ field: 'unit', label: 'Unit Number', value: unitLabel(profile), locked: true }] : []),
  ];
  return <dl className={`profile-detail-list${editing ? ' is-editing' : ''}`}>{rows.map(({ field, label, value, locked }) => <div className="profile-detail-row" key={field}>
    <dt>{editing && !locked ? <label htmlFor={`${id}-${field}`}>{label}</label> : <span>{label}</span>}</dt>
    <dd>{editing && !locked ? field === 'phone_number'
      ? <ProfilePhoneField inputId={`${id}-${field}`} showLabel={false} country={form.phone_country} number={form.phone_national} readOnly={disabled} onChange={onPhoneChange} error={fieldErrors.phone_number} />
      : field === 'email' ? <div className="profile-email-editor"><div className="profile-email-input-row">
          <input className="profile-detail-input" id={`${id}-${field}`} type="email" autoComplete="email" maxLength={254}
            data-profile-field="email"
            disabled={disabled} value={form.email} aria-invalid={Boolean(emailError)} aria-describedby={[emailError && `${id}-email-error`, emailState === 'pending' && `${id}-email-pending`].filter(Boolean).join(' ') || undefined}
            onChange={event => onFieldChange('email', event.target.value)} />
          <span className={`profile-email-status is-${emailState}`} role="status" aria-label={`Email: ${emailStatus}`} title={emailStatus}><EmailStatusIcon size={15} aria-hidden="true" /><span>{emailStatus}</span></span>
        </div><AuthFieldError id={`${id}-email-error`} message={emailError} />
        {emailState === 'pending' && <p className="profile-email-pending-note" id={`${id}-email-pending`}>You’ll continue receiving notifications at <strong>{profile.email}</strong> until your new email is verified.</p>}</div>
      : <div className="profile-field-editor"><input className="profile-detail-input" id={`${id}-${field}`} type="text" autoComplete="name" maxLength={160}
          data-profile-field={field} aria-invalid={Boolean(fieldErrors[field])} aria-describedby={fieldErrors[field] ? `${id}-${field}-error` : undefined}
          disabled={disabled} value={form[field]} onChange={event => onFieldChange(field, event.target.value)} />
          <AuthFieldError id={`${id}-${field}-error`} message={fieldErrors[field]} /></div>
      : value || 'Not provided'}{locked && <span className="profile-unit-lock" role="img" aria-label="Unit is set by management" title="Unit is set by management. Contact the office to request a change."><Lock size={15} aria-hidden="true" /></span>}</dd>
  </div>)}</dl>;
}

function ProfileInput({ label, field, value, readOnly, onChange, icon: Icon, error = '' }) {
  const id = useId();
  return (
    <label className="profile-field">
      <span>{label}</span>
      <div className={Icon ? 'profile-input-shell' : undefined}>
      {Icon && <Icon size={17} aria-hidden="true" />}
      <input
        type={label === 'Email' ? 'email' : label === 'Phone Number' ? 'tel' : 'text'}
        maxLength={label === 'Email' ? 254 : label === 'Phone Number' ? 25 : 160}
        autoComplete={label === 'Email' ? 'email' : label === 'Phone Number' ? 'tel' : 'name'}
        value={value}
        id={id} data-profile-field={field} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined}
        readOnly={readOnly}
        className={readOnly ? "locked-input" : ""}
        onChange={(event) => onChange(event.target.value)}
      />
      </div>
      <AuthFieldError id={`${id}-error`} message={error} />
    </label>
  );
}

function ReadOnlyField({ label, value, note, wide, decorated = false }) {
  return (
    <div className={`profile-field readonly-field ${wide ? "wide" : ""}`}>
      <span>{label}</span>
      {decorated ? <div className="profile-readonly-shell"><Building2 size={17} aria-hidden="true" /><input aria-label={label} value={value} readOnly /><Lock size={15} aria-hidden="true" /></div> : <input aria-label={label} value={value} readOnly />}
      {note && <small><Lock size={13} /> {note}</small>}
    </div>
  );
}

export function NotificationPreferences({ role }) {
  const saveFeedback = useSaveFeedback();
  const [preferences, setPreferences] = useState([]);
  const [savedPreferences, setSavedPreferences] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [pendingPushType, setPendingPushType] = useState("");
  const [pushDeviceReady, setPushDeviceReady] = useState(false);
  const [preferenceError, setPreferenceError] = useState("");

  async function loadPreferences() {
    setIsLoading(true);
    setPreferenceError("");

    try {
      const data = await getNotificationPreferences();
      const rows = data.preferences || [];
      setPreferences(rows);
      setSavedPreferences(rows);
    } catch (requestError) {
      setPreferenceError(requestError.message || "Unable to load notification preferences.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadPreferences();
  }, [role]);

  const changedPreferences = preferences.filter((preference) => {
    const saved = savedPreferences.find(
      (item) => item.notification_type === preference.notification_type
    );

    return saved && (
      saved.email_enabled !== preference.email_enabled
      || saved.browser_push_enabled !== preference.browser_push_enabled
    );
  });
  const hasChanges = changedPreferences.length > 0;

  function toggleEmail(notificationType) {
    saveFeedback.clearSaved();
    setPreferences((current) =>
      current.map((preference) =>
        preference.notification_type === notificationType
          ? { ...preference, email_enabled: !preference.email_enabled }
          : preference
      )
    );
    setPreferenceError("");
  }

  async function toggleBrowserPush(notificationType) {
    saveFeedback.clearSaved();
    const currentPreference = preferences.find(
      (preference) => preference.notification_type === notificationType
    );

    if (!currentPreference || pendingPushType) {
      return;
    }

    setPreferenceError("");

    if (currentPreference.browser_push_enabled) {
      setPreferences((current) =>
        current.map((preference) =>
          preference.notification_type === notificationType
            ? { ...preference, browser_push_enabled: false }
            : preference
        )
      );
      return;
    }

    try {
      setPendingPushType(notificationType);
      await enableBrowserPushForCurrentBrowser();
      setPushDeviceReady(true);
      setPreferences((current) =>
        current.map((preference) =>
          preference.notification_type === notificationType
            ? { ...preference, browser_push_enabled: true }
            : preference
        )
      );
    } catch (requestError) {
      setPreferenceError(requestError.message || "Unable to enable Browser Push.");
    } finally {
      setPendingPushType("");
    }
  }

  async function setUpPushOnDevice() {
    setPendingPushType('DEVICE');
    setPreferenceError('');
    try {
      await enableBrowserPushForCurrentBrowser();
      setPushDeviceReady(true);
    } catch (error) {
      setPreferenceError(error.message || 'Unable to set up Browser Push on this device.');
    } finally {
      setPendingPushType('');
    }
  }

  async function savePreferences() {
    if (!hasChanges || isSaving) {
      return;
    }

    setIsSaving(true);
    saveFeedback.clearSaved();
    setPreferenceError("");

    try {
      const data = await updateNotificationPreferences(
        changedPreferences.map((preference) => ({
          notification_type: preference.notification_type,
          email_enabled: preference.email_enabled,
          browser_push_enabled: preference.browser_push_enabled
        }))
      );
      const rows = data.preferences || [];
      setPreferences(rows);
      setSavedPreferences(rows);
      saveFeedback.markSaved();

      if (rows.every((preference) => !preference.browser_push_enabled)) {
        setPushDeviceReady(false);
        void disableBrowserPushForCurrentBrowser().catch(() => {});
      }
    } catch (requestError) {
      setPreferenceError(requestError.message || "Unable to save notification preferences.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="settings-card" data-unsaved-changes={hasChanges} data-unsaved-busy={isSaving || Boolean(pendingPushType)}>
      <div className="card-heading">
        <div>
          <h2>Notifications</h2>
          <p>Choose how each notification type reaches you.</p>
        </div>
      </div>

      {isLoading ? (
        <div className="preference-loading">
          <LoadingSkeleton label="Loading notification preferences" variant="rows" />
        </div>
      ) : preferences.length === 0 ? (
        <div className="preference-loading">No notification preferences are available.</div>
      ) : (
        <div className="typed-preference-list">
          {preferences.map((preference) => {
            const details = NOTIFICATION_TYPE_DETAILS[preference.notification_type] || {
              label: preference.notification_type,
              description: "Notification delivery settings."
            };

            return (
              <article className="typed-preference-row" key={preference.notification_type}>
                <div className="typed-preference-heading">
                  <div>
                    <h3>{details.label}</h3>
                    <p>{details.description}</p>
                  </div>
                </div>

                <div className="preference-channel-grid">
                  <PreferenceChannel
                    label="In-App"
                    enabled
                    required
                  />
                  <PreferenceChannel
                    label="Email"
                    enabled={Boolean(preference.email_enabled)}
                    required={details.requiredEmail}
                    onToggle={() => toggleEmail(preference.notification_type)}
                  />
                  <PreferenceChannel
                    label="Browser Push"
                    enabled={Boolean(preference.browser_push_enabled)}
                    disabled={Boolean(pendingPushType)}
                    onToggle={() => toggleBrowserPush(preference.notification_type)}
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}

      {savedPreferences.some(preference => preference.browser_push_enabled) && <button type="button" className="dispute-secondary-button push-device-setup"
        disabled={isSaving || Boolean(pendingPushType)} onClick={setUpPushOnDevice} aria-busy={pendingPushType === 'DEVICE'}>
        {pendingPushType === 'DEVICE' ? 'Setting up Browser Push...' : 'Set Up Browser Push on This Device'}
      </button>}
      <p className="push-device-status" role="status">{pushDeviceReady ? 'Browser Push is set up on this device.' : ''}</p>
      <div className="preference-card-action">
        <AuthFieldError id="notification-save-error" message={preferenceError} />
        {hasChanges && <button type="button" className="secondary-button" disabled={isSaving || Boolean(pendingPushType)}
          onClick={() => { setPreferences(savedPreferences); setPreferenceError(''); saveFeedback.clearSaved(); }}>Discard Changes</button>}
        <button
          data-unsaved-save
          className="save-preferences-button"
          data-saved={saveFeedback.saved} aria-live="polite"
          type="button"
          aria-busy={isSaving} disabled={!hasChanges || isSaving || isLoading}
          onClick={savePreferences}
        >
          {saveFeedback.saved ? <><Check size={16} aria-hidden="true" /> Saved</> : "Save Preferences"}
        </button>
      </div>
    </section>
  );
}

function PreferenceChannel({
  label,
  enabled = false,
  required = false,
  disabled = false,
  onToggle
}) {

  return (
    <div className={`preference-channel ${required ? "required" : ""}`}>
      <span>{label}</span>
      {required && <small>Required</small>}
      <button
        className={`toggle ${enabled ? "on" : ""} ${required ? "required" : ""}`}
        type="button"
        disabled={required || disabled}
        aria-pressed={enabled}
        aria-label={required ? `${label} notifications are required` : `Toggle ${label} notifications`}
        onClick={onToggle}
      />
    </div>
  );
}

export function ChangePasswordModal({ email, hasSentEmail, onEmailSent, cooldown, onClose }) {
  const root = useRef(null), closeRef = useRef(onClose), busyRef = useRef(false);
  closeRef.current = onClose;
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { secondsRemaining, isCoolingDown, startCooldown } = cooldown;
  busyRef.current = isLoading;
  useEffect(() => {
    const previous = document.activeElement;
    root.current?.querySelector('button')?.focus();
    return () => { if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);

  async function handleSendEmail() {
    setError("");

    if (!email) {
      setError("Registered email is not available for this account.");
      return;
    }

    try {
      setIsLoading(true);
      await sendPasswordResetLink(email);
      onEmailSent();
      startCooldown();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <ModalBackdrop className="modal-backdrop workspace-theme-surface" onClose={onClose} disabled={isLoading} mobileForm>
      <section ref={root} className="password-modal animate-modal" role="dialog" aria-modal="true" aria-labelledby="change-password-title" onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!busyRef.current) closeRef.current(); }
        if (event.key === 'Tab') {
          const items = [...root.current.querySelectorAll('button:not(:disabled)')], first = items[0], last = items.at(-1);
          if (!first) { event.preventDefault(); return; }
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
      }}>
        <div className="modal-heading">
          <div>
            <h2 id="change-password-title">Change Password</h2>
            <p>A password reset link will be sent to your registered email address.</p>
          </div>
          <button className="icon-button" type="button" aria-label="Close password dialog" disabled={isLoading} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="password-email-panel">
          <div className="mobile-form-fields password-email-copy">
          {email && <span>Registered email: {email}</span>}
          <AuthFieldError id="password-email-error" message={error} />
          </div>
          <div className="password-email-actions">
            <button className="secondary-button" type="button" onClick={onClose} disabled={isLoading}>
              Cancel
            </button>
            <button
              className="save-button"
              type="button"
              onClick={handleSendEmail}
              disabled={isLoading || isCoolingDown} aria-busy={isLoading}
            >
              {isCoolingDown ? (
                `Resend email in ${secondsRemaining}s`
              ) : hasSentEmail ? (
                "Resend Email"
              ) : (
                "Send Email"
              )}
            </button>
          </div>
        </div>
      </section>
    </ModalBackdrop>
  );
}
