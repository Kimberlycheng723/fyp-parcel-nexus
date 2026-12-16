import { Mail } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useWorkspaceTheme } from '../hooks/useWorkspaceTheme.js';
import { useCondominiumInformation } from '../context/CondominiumInformationContext.jsx';
import { InformationPageBack } from '../components/InformationPageBack.jsx';
import './information-pages.css';

const sections = ['responsibility', 'data', 'access', 'services', 'security', 'storage', 'retention', 'contact'];
const revisionDate = '2026-12-12';

const copy = {
  en: {
    title: 'Privacy Notice',
    intro: 'Learn how Parcel Nexus collects, uses, stores and protects your personal information when you use the platform and its services.',
    lastUpdated: 'Last updated:',
    date: '12 December 2026',
    back: 'Back',
    language: 'Notice language',
    contents: 'On this page',
    sections: [
      { title: 'Responsibility for personal data', blocks: [
        'Parcel Nexus is a parcel management platform designed to support the registration, management and collection of parcels.',
        'Your property management team manages personal information associated with your property, including user accounts, parcel records, collection activities and reported issues. Parcel Nexus provides the technology that supports these operations.',
        'The respective responsibilities of property management and the Parcel Nexus service provider depend on how the platform is deployed and operated.',
      ] },
      { title: 'Information we collect and use', blocks: [
        { heading: 'Account information' },
        'Your property management team creates your account using information such as your name, email address, phone number, user role and, where applicable, unit number. You may update certain account details and add a profile photo.',
        'This information is used to manage your account, verify your access, assign parcels and provide relevant platform services.',
        { heading: 'Parcel and collection information' },
        'Authorised staff record parcel information, including tracking numbers, courier details, delivery contact information, storage locations and registration photos.',
        'Collection records may include QR verification details, barcode scans, collection photos and timestamps. This information supports parcel registration, collection verification, accurate record-keeping and dispute resolution.',
        { heading: 'Issue-related information' },
        'When you report an issue, the platform may collect descriptions, messages, supporting photos, attachments and related parcel information.',
        'This information is used to investigate reported issues, communicate with the relevant parties and track resolution progress.',
        { heading: 'Security and activity information' },
        'The platform records sign-in attempts, device and session information, and relevant system activities. These records help maintain account security, investigate errors and support operational accountability.',
        { heading: 'Contact and enquiry information' },
        'When you contact Parcel Nexus by email, we may receive your name, email address and any information you choose to provide. This information is used to respond to your enquiries and provide relevant assistance.',
        { heading: 'Required and optional information' },
        'Certain information, such as your email address, account details and unit number where applicable, is necessary for account access and parcel assignment. Without the required information, management may be unable to activate your account or provide certain services.',
        'Providing a profile photo, enabling browser push notifications and using the AI Assistant are optional.',
      ] },
      { title: 'Who can access your information', blocks: [
        'Access to personal information is controlled according to user roles and responsibilities.',
        'Recipients can access parcel records, collection history, issue reports and other information made available to their accounts.',
        'Authorised staff and management can access information necessary to perform their responsibilities, including parcel records, user accounts, issue reports and audit records, depending on their assigned permissions.',
        'Internal staff notes are restricted to authorised personnel and are not visible to recipients. Certain authorised users may also export records within their permitted scope of access.',
      ] },
      { title: 'Third-party service providers', blocks: [
        'Parcel Nexus uses third-party services to support certain platform functionalities.',
        { heading: 'Email and push notification services' },
        'Email and browser push notification providers receive information necessary to deliver account-related messages, parcel notifications, collection reminders and issue updates.',
        'Email notifications may contain relevant parcel or issue information. Browser push notifications use shorter messages to limit the information displayed on your device’s lock screen.',
        { heading: 'AI Assistant' },
        'The optional AI Assistant uses Google Gemini to provide assistance with parcel-related enquiries.',
        'When you use the AI Assistant, your messages, recent conversation context and relevant results from account-specific parcel lookups may be processed by Google Gemini to generate responses.',
        'Please do not enter passwords, identification numbers, financial information or other sensitive personal information into the AI Assistant.',
        { heading: 'Hosting and infrastructure services' },
        'Depending on how the platform is deployed, Parcel Nexus may use third-party hosting, database and storage services to operate the platform and store information securely.',
        'Information processed by third-party service providers may be subject to their respective privacy practices and may be processed outside Malaysia, depending on their service infrastructure.',
      ] },
      { title: 'Data security', blocks: [
        'Parcel Nexus uses security measures designed to help protect personal information against unauthorised access, misuse and disclosure.',
        'These measures include account authentication, role-based access controls, session management, collection verification and audit logging.',
        'Users are responsible for keeping their account credentials secure and should report suspected unauthorised access to their property management team.',
        'Although security measures are implemented to protect personal information, no digital platform can guarantee absolute security.',
      ] },
      { title: 'Browser and notification choices', blocks: [
        'Parcel Nexus uses browser cookies and local browser storage to support device recognition, sign-in sessions and user preferences.',
        'You can manage active sessions through Account Settings or clear stored information through your browser settings.',
        'Optional email and browser push notifications can be managed through the Notifications section in Account Settings. You may also withdraw browser notification permissions through your device or browser settings.',
        'Essential account-related and security notifications may continue to be sent where necessary to support account access and platform security.',
      ] },
      { title: 'Data retention', blocks: [
        'Personal information and operational records are retained to support parcel management activities, resolve disputes, maintain security and meet applicable legal obligations.',
        'Signing out or deactivating an account does not automatically delete associated parcel records, collection photos, issue history or audit entries.',
        'Applicable retention periods and deletion arrangements depend on the property’s operational requirements and data retention practices.',
        'Please contact your property management team for information about the retention or deletion of specific records.',
      ] },
      { title: 'Privacy rights and requests', blocks: [
        'Subject to applicable laws, you may request access to your personal information, request corrections to inaccurate information, withdraw consent where applicable, request limitations on the processing of your information or raise concerns about how your personal information is handled.',
        'You may also enquire about the retention and deletion of your personal information.',
        'Your identity may need to be verified before certain requests can be processed.',
        { heading: 'Property-related privacy enquiries' },
        'For privacy requests relating to your account, parcel records or personal information managed by your property, please contact your respective property management team.',
        { contact: 'property' },
        { heading: 'Platform-related privacy enquiries' },
        'For privacy enquiries relating to the Parcel Nexus platform itself, please contact the system developer at:',
        { contact: 'developer' },
      ] },
    ],
  },
  ms: {
    title: 'Notis Privasi',
    intro: 'Ketahui cara Parcel Nexus mengumpul, menggunakan, menyimpan dan melindungi maklumat peribadi anda apabila anda menggunakan platform dan perkhidmatannya.',
    lastUpdated: 'Tarikh kemas kini terakhir:',
    date: '12 Disember 2026',
    back: 'Kembali',
    language: 'Bahasa notis',
    contents: 'Kandungan',
    sections: [
      { title: 'Tanggungjawab terhadap data peribadi', blocks: [
        'Parcel Nexus ialah platform pengurusan bungkusan yang direka untuk menyokong pendaftaran, pengurusan dan pengambilan bungkusan.',
        'Pihak pengurusan hartanah anda mengurus maklumat peribadi yang berkaitan dengan hartanah anda, termasuk akaun pengguna, rekod bungkusan, aktiviti pengambilan dan isu yang dilaporkan. Parcel Nexus menyediakan teknologi yang menyokong operasi ini.',
        'Tanggungjawab masing-masing bagi pihak pengurusan hartanah dan penyedia perkhidmatan Parcel Nexus bergantung pada cara platform ini dilaksanakan dan dikendalikan.',
      ] },
      { title: 'Maklumat yang kami kumpul dan gunakan', blocks: [
        { heading: 'Maklumat akaun' },
        'Pihak pengurusan hartanah anda menyediakan akaun untuk anda menggunakan maklumat seperti nama, alamat e-mel, nombor telefon, peranan pengguna dan, jika berkenaan, nombor unit. Anda boleh mengemas kini butiran akaun tertentu dan menambah foto profil.',
        'Maklumat ini digunakan untuk mengurus akaun anda, mengesahkan akses anda, memadankan bungkusan dengan penerima dan menyediakan perkhidmatan platform yang berkaitan.',
        { heading: 'Maklumat bungkusan dan pengambilan' },
        'Kakitangan yang diberi kuasa merekodkan maklumat bungkusan, termasuk nombor penjejakan, butiran kurier, maklumat hubungan penghantaran, lokasi penyimpanan dan foto semasa pendaftaran bungkusan.',
        'Rekod pengambilan boleh merangkumi butiran pengesahan QR, imbasan kod bar, foto pengambilan serta tarikh dan masa. Maklumat ini menyokong pendaftaran bungkusan, pengesahan pengambilan, penyimpanan rekod yang tepat dan penyelesaian pertikaian.',
        { heading: 'Maklumat berkaitan isu' },
        'Apabila anda melaporkan isu, platform boleh mengumpulkan keterangan, mesej, foto sokongan, lampiran dan maklumat bungkusan yang berkaitan.',
        'Maklumat ini digunakan untuk menyiasat isu yang dilaporkan, berkomunikasi dengan pihak yang berkaitan dan memantau perkembangan penyelesaian isu.',
        { heading: 'Maklumat keselamatan dan aktiviti' },
        'Platform merekodkan percubaan log masuk, maklumat peranti dan sesi, serta aktiviti sistem yang berkaitan. Rekod ini membantu mengekalkan keselamatan akaun, menyiasat kesilapan dan menyokong akauntabiliti operasi.',
        { heading: 'Maklumat hubungan dan pertanyaan' },
        'Apabila anda menghubungi Parcel Nexus melalui e-mel, kami mungkin menerima nama, alamat e-mel dan sebarang maklumat yang anda pilih untuk berikan. Maklumat ini digunakan untuk menjawab pertanyaan anda dan memberikan bantuan yang berkaitan.',
        { heading: 'Maklumat wajib dan pilihan' },
        'Maklumat tertentu, seperti alamat e-mel, butiran akaun dan nombor unit jika berkenaan, diperlukan untuk akses akaun dan pemadanan bungkusan dengan penerima. Tanpa maklumat yang diperlukan, pihak pengurusan mungkin tidak dapat mengaktifkan akaun anda atau menyediakan perkhidmatan tertentu.',
        'Memuat naik foto profil, mengaktifkan pemberitahuan push melalui pelayar dan menggunakan Pembantu AI adalah pilihan.',
      ] },
      { title: 'Siapa yang boleh mengakses maklumat anda', blocks: [
        'Akses kepada maklumat peribadi dikawal mengikut peranan dan tanggungjawab pengguna.',
        'Penerima boleh mengakses rekod bungkusan, sejarah pengambilan, laporan isu dan maklumat lain yang disediakan untuk akaun mereka.',
        'Kakitangan dan pihak pengurusan yang diberi kuasa boleh mengakses maklumat yang diperlukan untuk melaksanakan tanggungjawab mereka, termasuk rekod bungkusan, akaun pengguna, laporan isu dan rekod audit, tertakluk pada kebenaran akses yang diberikan.',
        'Nota dalaman kakitangan terhad kepada kakitangan yang diberi kuasa dan tidak dipaparkan kepada penerima. Pengguna tertentu yang diberi kuasa juga boleh mengeksport rekod dalam skop akses yang dibenarkan.',
      ] },
      { title: 'Penyedia perkhidmatan pihak ketiga', blocks: [
        'Parcel Nexus menggunakan perkhidmatan pihak ketiga untuk menyokong fungsi tertentu pada platform.',
        { heading: 'Perkhidmatan e-mel dan pemberitahuan push melalui pelayar' },
        'Penyedia e-mel dan pemberitahuan push melalui pelayar menerima maklumat yang diperlukan untuk menghantar mesej berkaitan akaun, pemberitahuan bungkusan, peringatan pengambilan dan kemas kini isu.',
        'Pemberitahuan e-mel mungkin mengandungi maklumat bungkusan atau isu yang berkaitan. Pemberitahuan push melalui pelayar menggunakan mesej yang lebih ringkas untuk mengehadkan maklumat yang dipaparkan pada skrin kunci peranti anda.',
        { heading: 'Pembantu AI' },
        'Pembantu AI ialah ciri pilihan yang menggunakan Google Gemini untuk membantu menjawab pertanyaan berkaitan bungkusan.',
        'Apabila anda menggunakan Pembantu AI, mesej anda, konteks perbualan terkini dan hasil carian bungkusan yang berkaitan dengan akaun anda mungkin diproses oleh Google Gemini untuk menjana jawapan.',
        'Jangan masukkan kata laluan, nombor pengenalan, maklumat kewangan atau maklumat peribadi sensitif yang lain ke dalam Pembantu AI.',
        { heading: 'Perkhidmatan pengehosan dan infrastruktur' },
        'Bergantung pada cara platform ini dilaksanakan, Parcel Nexus mungkin menggunakan perkhidmatan pengehosan, pangkalan data dan penyimpanan pihak ketiga untuk mengendalikan platform dan menyimpan maklumat dengan selamat.',
        'Maklumat yang diproses oleh penyedia perkhidmatan pihak ketiga mungkin tertakluk pada amalan privasi mereka dan mungkin diproses di luar Malaysia, bergantung pada infrastruktur perkhidmatan mereka.',
      ] },
      { title: 'Keselamatan data', blocks: [
        'Parcel Nexus menggunakan langkah keselamatan yang direka untuk membantu melindungi maklumat peribadi daripada akses tanpa kebenaran, penyalahgunaan dan pendedahan.',
        'Langkah ini termasuk pengesahan akaun, kawalan akses berasaskan peranan, pengurusan sesi, pengesahan pengambilan dan perekodan aktiviti audit.',
        'Pengguna bertanggungjawab untuk menjaga keselamatan maklumat log masuk mereka dan hendaklah melaporkan sebarang akses tanpa kebenaran yang disyaki kepada pihak pengurusan hartanah mereka.',
        'Walaupun langkah keselamatan dilaksanakan untuk melindungi maklumat peribadi, tiada platform digital yang dapat menjamin keselamatan mutlak.',
      ] },
      { title: 'Pilihan pelayar dan pemberitahuan', blocks: [
        'Parcel Nexus menggunakan kuki pelayar dan storan setempat dalam pelayar untuk menyokong pengenalpastian peranti, sesi log masuk dan pilihan pengguna.',
        'Anda boleh mengurus sesi aktif melalui Tetapan Akaun atau memadam maklumat yang disimpan melalui tetapan pelayar anda.',
        'Pemberitahuan e-mel dan pemberitahuan push melalui pelayar yang bersifat pilihan boleh diuruskan dalam bahagian Pemberitahuan di Tetapan Akaun. Anda juga boleh menarik balik kebenaran pemberitahuan pelayar melalui tetapan peranti atau pelayar anda.',
        'Pemberitahuan penting berkaitan akaun dan keselamatan mungkin masih dihantar apabila diperlukan untuk menyokong akses akaun dan keselamatan platform.',
      ] },
      { title: 'Tempoh penyimpanan data', blocks: [
        'Maklumat peribadi dan rekod operasi disimpan untuk menyokong aktiviti pengurusan bungkusan, menyelesaikan pertikaian, mengekalkan keselamatan dan memenuhi kewajipan undang-undang yang berkenaan.',
        'Log keluar atau menyahaktifkan akaun tidak akan memadamkan rekod bungkusan, foto pengambilan, sejarah isu atau rekod audit yang berkaitan secara automatik.',
        'Tempoh penyimpanan dan tatacara pemadaman yang berkenaan bergantung pada keperluan operasi dan amalan penyimpanan data hartanah tersebut.',
        'Hubungi pihak pengurusan hartanah anda untuk mendapatkan maklumat tentang penyimpanan atau pemadaman rekod tertentu.',
      ] },
      { title: 'Hak privasi dan permintaan berkaitan data peribadi', blocks: [
        'Tertakluk pada undang-undang yang berkenaan, anda boleh meminta akses kepada maklumat peribadi anda, meminta pembetulan maklumat yang tidak tepat, menarik balik persetujuan jika berkenaan, meminta supaya pemprosesan maklumat anda dihadkan atau menyuarakan kebimbangan tentang cara maklumat peribadi anda dikendalikan.',
        'Anda juga boleh bertanya tentang penyimpanan dan pemadaman maklumat peribadi anda.',
        'Identiti anda mungkin perlu disahkan sebelum permintaan tertentu boleh diproses.',
        { heading: 'Pertanyaan privasi berkaitan hartanah' },
        'Untuk permintaan privasi berkaitan akaun anda, rekod bungkusan atau maklumat peribadi yang diuruskan oleh pihak pengurusan hartanah anda, sila hubungi pihak pengurusan hartanah anda.',
        { contact: 'property' },
        { heading: 'Pertanyaan privasi berkaitan platform' },
        'Untuk pertanyaan privasi berkaitan platform Parcel Nexus, sila hubungi pembangun sistem di:',
        { contact: 'developer' },
      ] },
    ],
  },
};

export function PrivacyNoticePage() {
  const { user } = useAuth();
  useWorkspaceTheme(user?.user_id, { lightWhenSignedOut: true });
  const { information } = useCondominiumInformation();
  const [language, setLanguage] = useState('en');
  const notice = copy[language];
  const contacts = { property: user ? information.management_email : null, developer: 'systemdeveloper.gem@gmail.com' };

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${notice.title} | Parcel Nexus`;
    return () => { document.title = previousTitle; };
  }, [notice.title]);

  return (
    <main className="information-page privacy-notice workspace-theme-surface" lang={language} aria-labelledby="privacy-title">
      <div className="information-page-inner">
        <div className="information-page-toolbar">
          <InformationPageBack user={user} label={notice.back} />
          <div className="privacy-notice-languages" role="group" aria-label={notice.language}>
            <button type="button" lang="en" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>English</button>
            <button type="button" lang="ms" aria-pressed={language === 'ms'} onClick={() => setLanguage('ms')}>Bahasa Melayu</button>
          </div>
        </div>
        <header className="information-page-header">
          <h1 id="privacy-title">{notice.title}</h1>
          <p className="privacy-notice-revision">{notice.lastUpdated} <time dateTime={revisionDate}>{notice.date}</time></p>
          <p>{notice.intro}</p>
        </header>
        <div className="privacy-notice-layout">
          <nav className="privacy-notice-contents" aria-labelledby="privacy-contents-title">
            <h2 id="privacy-contents-title">{notice.contents}</h2>
            <ul>{sections.map((id, index) => <li key={id}><a href={`#${id}`}>{notice.sections[index].title}</a></li>)}</ul>
          </nav>
          <article aria-labelledby="privacy-title">
            {notice.sections.map(({ title, blocks }, index) => {
              const id = sections[index];
              return <section id={id} key={id} aria-labelledby={`privacy-heading-${id}`}>
                <h2 id={`privacy-heading-${id}`}>{index + 1}. {title}</h2>
                {blocks.map((block, blockIndex) => {
                  if (typeof block === 'string') return <p key={blockIndex}>{block}</p>;
                  if (block.heading) return <h3 key={blockIndex}>{block.heading}</h3>;
                  const email = contacts[block.contact];
                  return email && <a key={blockIndex} className="information-page-contact" href={`mailto:${email}`}>
                    <Mail size={18} aria-hidden="true" /><span>{email}</span>
                  </a>;
                })}
              </section>;
            })}
          </article>
        </div>
      </div>
    </main>
  );
}
