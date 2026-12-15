import { ArrowRight, ChevronDown, Mail } from 'lucide-react';
import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useWorkspaceTheme } from '../hooks/useWorkspaceTheme.js';
import { useCondominiumInformation } from '../context/CondominiumInformationContext.jsx';
import { InformationPageBack } from '../components/InformationPageBack.jsx';
import './information-pages.css';
import './help-contact.css';

const supportTopics = [
  {
    id: 'account-access',
    heading: 'Account Access',
    entries: [
      ['How do I activate my account?', 'Open the activation email and follow the link to set your password and activate your account. If you cannot find the email, check your spam or junk folder. If the activation link has expired, contact your property management team to request a new one.'],
      ['How do I reset my password?', 'Enter your registered email address on the password reset page. Open the latest password reset email and follow the instructions to create a new password.', ['/forgot-password', 'Reset your password']],
      ['What if I cannot sign in?', 'Check that your email address and password are correct. If you have forgotten your password, use the password reset option. If the problem persists, contact your property management team.']
    ]
  },
  {
    id: 'parcel-collection',
    heading: 'Parcels & Collection',
    entries: [
      ['Where do I collect my parcel?', 'Open your parcel details on the Home page to view its storage location and collection deadline. Always refer to the latest parcel record for the current storage location.'],
      ['How do I collect my parcels?', 'Select the parcels you wish to collect on the Home page and generate a QR pickup pass. Present the pass to staff and follow the collection verification steps on your device. Only confirm collection after receiving the correct parcels.'],
      ['Can I collect multiple parcels at once?', 'Yes. Select multiple parcels and generate a single QR pickup pass to collect them within the same verification session.'],
      ['What if my parcel is missing or incorrectly assigned?', 'Check the tracking number and storage location. If your parcel is missing, incorrectly assigned or marked as collected without your confirmation, report an issue so staff can investigate.']
    ]
  },
  {
    id: 'issue-reports',
    heading: 'Issues & Notifications',
    entries: [
      ['How do I report an issue?', 'Go to Issues and select Report an Issue. Choose the appropriate issue category, link the relevant parcel where applicable, describe the problem and attach supporting photos if necessary.'],
      ['How do I track a reported issue?', 'Open your report from the Issues page to view its current status, read staff responses and provide additional information when required.'],
      ['How do I manage my notifications?', 'Go to Account Settings and select Notifications to manage your optional email and browser push notifications. Ensure that browser notification permissions are enabled if you wish to receive push alerts.'],
      ['Why am I not receiving notifications?', 'Check your notification preferences, email spam folder and browser notification permissions. Notifications may also be affected by your internet connection or device settings.']
    ]
  },
  {
    id: 'ai-assistant',
    heading: 'AI Assistant',
    entries: [
      ['What can the AI Assistant help me with?', 'The AI Assistant can answer questions about your parcels, collection procedures and reported issues.'],
      ['Can I rely on every AI Assistant response?', 'The AI Assistant may occasionally provide inaccurate or incomplete information. Always verify important details against your parcel records or with your property management team.']
    ]
  }
];

export function HelpContactPage() {
  const { user } = useAuth();
  useWorkspaceTheme(user?.user_id, { lightWhenSignedOut: true });
  const { information } = useCondominiumInformation();

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Help & Contact | Parcel Nexus';
    return () => { document.title = previousTitle; };
  }, []);

  return (
    <main className="information-page help-contact workspace-theme-surface" aria-labelledby="help-title">
      <div className="information-page-inner">
        <div className="information-page-toolbar">
          <InformationPageBack user={user} />
        </div>
        <header className="information-page-header">
          <h1 id="help-title">Help &amp; Contact</h1>
          <p>Find answers to common questions about your account, parcel collection, issue reporting and notifications.</p>
        </header>
        <div className="help-contact-layout">
          <aside className="help-contact-office" aria-labelledby="help-office">
            <h2 id="help-office">Contact &amp; Support</h2>
            <h3>Property Management</h3>
            <p>For assistance with account activation, parcel collection, missing parcels or reported issues, please contact your property management team.</p>
            <p>When submitting a parcel-related enquiry, include your unit number, where applicable, and the relevant tracking number or issue ID to help staff assist you.</p>
            {user && information.management_email && <a className="information-page-contact" href={`mailto:${information.management_email}`}>
              <Mail size={18} aria-hidden="true" /><span>{information.management_email}</span>
            </a>}
            <h3>Technical Support</h3>
            <p>For technical problems or enquiries relating to the Parcel Nexus platform, contact the system developer at:</p>
            <a className="information-page-contact" href="mailto:systemdeveloper.gem@gmail.com">
              <Mail size={18} aria-hidden="true" /><span>systemdeveloper.gem@gmail.com</span>
            </a>
            <p>Never share your password or QR pickup pass when requesting assistance.</p>
          </aside>
          <article aria-label="Common questions">
            {supportTopics.map(({ id, heading, entries }) => (
              <section className="help-contact-group" key={id} aria-labelledby={id}>
                <h2 id={id}>{heading}</h2>
                {entries.map(([question, answer, action]) => (
                  <details key={question} className="help-contact-question">
                    <summary>{question}<ChevronDown size={17} aria-hidden="true" /></summary>
                    <p>{answer}</p>
                    {action && <a className="help-contact-link help-contact-action" href={action[0]}>{action[1]} <ArrowRight size={16} aria-hidden="true" /></a>}
                  </details>
                ))}
              </section>
            ))}
            <section className="help-contact-group" aria-labelledby="help-privacy-terms">
              <h2 id="help-privacy-terms">Privacy &amp; Terms</h2>
              <p>Learn more about how your personal information is handled and your responsibilities when using Parcel Nexus.</p>
              <nav className="help-contact-policies" aria-label="Privacy and terms">
                <a className="help-contact-link" href="/privacy">Privacy Notice</a>
                <span aria-hidden="true">·</span>
                <a className="help-contact-link" href="/terms">Terms of Use</a>
              </nav>
            </section>
          </article>
        </div>
      </div>
    </main>
  );
}
