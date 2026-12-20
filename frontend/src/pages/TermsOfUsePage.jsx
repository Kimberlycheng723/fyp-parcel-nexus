import { Mail } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useWorkspaceTheme } from '../hooks/useWorkspaceTheme.js';
import { useCondominiumInformation } from '../context/CondominiumInformationContext.jsx';
import { InformationPageBack } from '../components/layout/InformationPageBack.jsx';
import '../styles/information-pages.css';

const sections = ['about', 'account', 'parcels', 'issues', 'notifications', 'misuse', 'availability', 'restrictions', 'changes', 'contact'];
const revisionDate = '2026-12-12';

const copy = {
  en: {
    title: 'Terms of Use',
    intro: 'These terms outline the rules and responsibilities for accessing and using Parcel Nexus. By activating your account or using the platform, you agree to these Terms of Use.',
    lastUpdated: 'Last updated:',
    date: '12 December 2026',
    back: 'Back',
    language: 'Terms language',
    contents: 'On this page',
    sections: [
      { title: 'About Parcel Nexus', blocks: [
        'Parcel Nexus is a parcel management platform designed to simplify parcel registration, notifications, collection verification and operational management.',
        'The platform supports the parcel management operations of participating properties. It does not replace the operational procedures, collection rules or instructions established by your property management team.',
        'Users are expected to follow both these Terms of Use and the applicable rules of their respective property.',
      ] },
      { title: 'Your account', blocks: [
        'You are responsible for keeping your account information accurate and up to date, maintaining the confidentiality of your password and using your account responsibly. Do not share your password or provide unauthorised access to your account.',
        'Where an account is assigned to a household or unit, the account holder is responsible for activities carried out through that account.',
        'Sign out after using shared or public devices and avoid enabling the “Keep me signed in” option on such devices.',
        'If you suspect unauthorised access to your account, notify your property management team as soon as possible.',
        'Staff and management users must only access information and perform actions necessary for their authorised responsibilities.',
      ] },
      { title: 'Parcels and collection', blocks: [
        'You may only collect parcels assigned to your account or parcels you are otherwise authorised to collect under your property’s collection procedures.',
        'Follow the required collection verification procedures and only confirm a collection after receiving the corresponding parcels.',
        'QR pickup passes must be used responsibly and must not be shared with unauthorised individuals.',
        'If a parcel is incorrectly assigned to your account, or a collection is recorded that you did not make, report the matter through the platform or contact your property management team.',
        'Do not collect, retain or interfere with parcels belonging to others without authorisation.',
      ] },
      { title: 'Issues and Parcy', blocks: [
        'Issue reports, messages, photos and attachments must be relevant to parcel management matters. Users are expected to communicate respectfully and provide accurate information.',
        'Do not submit false reports or upload unrelated, offensive, misleading or inappropriate content.',
        'Parcy, the optional parcel chatbot, provides general assistance with parcel-related enquiries. Its responses may be inaccurate, incomplete or outdated.',
        'Important information should be verified against your parcel records or confirmed with your property management team.',
        'Do not enter passwords, identification numbers, financial information or other sensitive personal information into Parcy.',
      ] },
      { title: 'Notifications', blocks: [
        'Parcel Nexus provides automated notifications through email, in-app messages and browser push notifications.',
        'Notifications may be delayed, missed or unavailable due to network conditions, device settings or third-party service interruptions.',
        'Users should check their parcel records directly through the platform for the latest available information.',
      ] },
      { title: 'Acceptable use', blocks: [
        'Users must use Parcel Nexus responsibly and only for its intended purposes.',
        'You must not:',
        { list: ['Access accounts, records or information without authorisation.', 'Attempt to bypass security or collection verification procedures.', 'Collect parcels without proper authorisation.', 'Submit false, misleading or fraudulent information.', 'Harass, threaten or abuse other users.', 'Upload harmful, offensive or unlawful content.', 'Copy, disclose or misuse personal information without authorisation.', 'Interfere with the operation, security or availability of the platform.'] },
        'System activities may be recorded and reviewed for security, operational and accountability purposes.',
      ] },
      { title: 'System availability', blocks: [
        'Parcel Nexus aims to provide a reliable parcel management experience. However, access to the platform may occasionally be interrupted due to maintenance, technical issues, network conditions or third-party service interruptions.',
        'Parcel Nexus supports parcel management operations but does not physically transport, store or deliver parcels.',
        'Physical parcel handling, storage and collection arrangements remain the responsibility of the relevant property management team, staff or delivery service providers, as applicable.',
        'Users should contact their property management team for assistance when platform interruptions affect parcel collection.',
      ] },
      { title: 'Account restrictions and termination', blocks: [
        'Your property management team may restrict, suspend or deactivate your account where necessary, including when:',
        { list: ['These Terms of Use or applicable property rules are violated.', 'Unauthorised or suspicious account activities are identified.', 'The account is no longer required.', 'Access is no longer authorised by the property management team.'] },
        'Account deactivation does not automatically delete associated parcel records, issue history or audit entries.',
        { privacy: ['Please refer to the ', 'Privacy Notice', ' for information about personal data and record retention.'] },
      ] },
      { title: 'Changes to these terms', blocks: [
        'These Terms of Use may be updated to reflect changes to platform functionality, operational requirements or applicable laws.',
        'The last updated date will be revised when changes are made. Users may be notified of significant changes where appropriate.',
        'Continued use of Parcel Nexus following applicable notice of updated terms constitutes acceptance of those terms, subject to applicable laws.',
      ] },
      { title: 'Contact information', blocks: [
        { heading: 'Property-related enquiries' },
        'For questions regarding your account, parcel collection, property rules or operational procedures, please contact your respective property management team.',
        { contact: 'property' },
        { heading: 'Platform-related enquiries' },
        'For questions regarding Parcel Nexus, technical assistance or these Terms of Use, please contact the system developer at:',
        { contact: 'developer' },
      ] },
    ],
  },
  ms: {
    title: 'Terma Penggunaan',
    intro: 'Terma ini menggariskan peraturan dan tanggungjawab dalam mengakses dan menggunakan Parcel Nexus. Dengan mengaktifkan akaun anda atau menggunakan platform ini, anda bersetuju dengan Terma Penggunaan ini.',
    lastUpdated: 'Tarikh kemas kini terakhir:',
    date: '12 Disember 2026',
    back: 'Kembali',
    language: 'Bahasa terma',
    contents: 'Kandungan',
    sections: [
      { title: 'Mengenai Parcel Nexus', blocks: [
        'Parcel Nexus ialah platform pengurusan bungkusan yang direka untuk memudahkan pendaftaran bungkusan, pemberitahuan, pengesahan pengambilan dan pengurusan operasi.',
        'Platform ini menyokong operasi pengurusan bungkusan bagi hartanah yang menggunakan Parcel Nexus. Platform ini tidak menggantikan prosedur operasi, peraturan pengambilan atau arahan yang ditetapkan oleh pihak pengurusan hartanah anda.',
        'Pengguna hendaklah mematuhi Terma Penggunaan ini dan peraturan yang terpakai di hartanah masing-masing.',
      ] },
      { title: 'Akaun anda', blocks: [
        'Anda bertanggungjawab memastikan maklumat akaun anda tepat dan terkini, menjaga kerahsiaan kata laluan serta menggunakan akaun anda secara bertanggungjawab. Jangan berkongsi kata laluan atau memberikan akses kepada akaun anda tanpa kebenaran.',
        'Jika akaun diberikan kepada sesebuah isi rumah atau unit, pemegang akaun bertanggungjawab atas aktiviti yang dilakukan melalui akaun tersebut.',
        'Log keluar selepas menggunakan peranti yang dikongsi atau peranti awam dan elakkan mengaktifkan pilihan “Kekal log masuk” pada peranti tersebut.',
        'Jika anda mengesyaki akses tanpa kebenaran kepada akaun anda, maklumkan kepada pihak pengurusan hartanah anda secepat mungkin.',
        'Kakitangan dan pihak pengurusan hanya boleh mengakses maklumat dan melakukan tindakan yang diperlukan untuk menjalankan tanggungjawab yang dibenarkan.',
      ] },
      { title: 'Bungkusan dan pengambilan', blocks: [
        'Anda hanya boleh mengambil bungkusan yang dipadankan dengan akaun anda atau bungkusan lain yang anda dibenarkan ambil mengikut prosedur pengambilan hartanah anda.',
        'Patuhi prosedur pengesahan pengambilan yang ditetapkan dan sahkan pengambilan hanya selepas menerima bungkusan berkenaan.',
        'Pas pengambilan kod QR hendaklah digunakan secara bertanggungjawab dan tidak boleh dikongsi dengan individu yang tidak diberi kuasa.',
        'Jika bungkusan tersilap dipadankan dengan akaun anda atau pengambilan yang tidak anda lakukan direkodkan, laporkan perkara itu melalui platform atau hubungi pihak pengurusan hartanah anda.',
        'Jangan mengambil, menyimpan atau mengganggu bungkusan milik orang lain tanpa kebenaran.',
      ] },
      { title: 'Isu dan Pembantu AI', blocks: [
        'Laporan isu, mesej, foto dan lampiran mestilah berkaitan dengan pengurusan bungkusan. Pengguna hendaklah berkomunikasi dengan sopan dan memberikan maklumat yang tepat.',
        'Jangan hantar laporan palsu atau muat naik kandungan yang tidak berkaitan, menyinggung perasaan, mengelirukan atau tidak sesuai.',
        'Pembantu AI ialah ciri pilihan yang memberikan bantuan umum untuk pertanyaan berkaitan bungkusan. Jawapannya mungkin tidak tepat, tidak lengkap atau tidak terkini.',
        'Maklumat penting hendaklah disemak dengan merujuk rekod bungkusan anda atau disahkan dengan pihak pengurusan hartanah anda.',
        'Jangan masukkan kata laluan, nombor pengenalan, maklumat kewangan atau maklumat peribadi sensitif lain ke dalam Pembantu AI.',
      ] },
      { title: 'Pemberitahuan', blocks: [
        'Parcel Nexus menghantar pemberitahuan automatik melalui e-mel, pemberitahuan dalam aplikasi dan pemberitahuan push melalui pelayar.',
        'Pemberitahuan mungkin lewat, terlepas atau tidak tersedia disebabkan oleh keadaan rangkaian, tetapan peranti atau gangguan perkhidmatan pihak ketiga.',
        'Pengguna hendaklah menyemak rekod bungkusan secara langsung melalui platform untuk mendapatkan maklumat terkini yang tersedia.',
      ] },
      { title: 'Penggunaan yang dibenarkan', blocks: [
        'Pengguna mesti menggunakan Parcel Nexus secara bertanggungjawab dan hanya untuk tujuan yang dimaksudkan.',
        'Anda tidak dibenarkan:',
        { list: ['Mengakses akaun, rekod atau maklumat tanpa kebenaran.', 'Cuba memintas prosedur keselamatan atau pengesahan pengambilan.', 'Mengambil bungkusan tanpa kebenaran yang sewajarnya.', 'Mengemukakan maklumat palsu, mengelirukan atau berunsur penipuan.', 'Mengganggu, mengugut atau melakukan tindakan kasar terhadap pengguna lain.', 'Memuat naik kandungan yang berbahaya, menyinggung perasaan atau menyalahi undang-undang.', 'Menyalin, mendedahkan atau menyalahgunakan maklumat peribadi tanpa kebenaran.', 'Mengganggu operasi, keselamatan atau ketersediaan platform.'] },
        'Aktiviti sistem boleh direkod dan disemak untuk tujuan keselamatan, operasi dan akauntabiliti.',
      ] },
      { title: 'Ketersediaan sistem', blocks: [
        'Parcel Nexus berusaha menyediakan perkhidmatan pengurusan bungkusan yang boleh dipercayai. Walau bagaimanapun, akses kepada platform kadangkala mungkin terganggu disebabkan oleh penyelenggaraan, masalah teknikal, keadaan rangkaian atau gangguan perkhidmatan pihak ketiga.',
        'Parcel Nexus menyokong operasi pengurusan bungkusan tetapi tidak mengangkut, menyimpan atau menghantar bungkusan secara fizikal.',
        'Pengendalian fizikal, penyimpanan dan urusan pengambilan bungkusan kekal di bawah tanggungjawab pihak pengurusan hartanah, kakitangan atau penyedia perkhidmatan penghantaran yang berkenaan.',
        'Pengguna hendaklah menghubungi pihak pengurusan hartanah mereka untuk mendapatkan bantuan jika gangguan platform menjejaskan pengambilan bungkusan.',
      ] },
      { title: 'Sekatan dan penamatan akaun', blocks: [
        'Pihak pengurusan hartanah anda boleh mengehadkan, menggantung atau menyahaktifkan akaun anda apabila perlu, termasuk apabila:',
        { list: ['Terma Penggunaan ini atau peraturan hartanah yang berkenaan dilanggar.', 'Aktiviti akaun tanpa kebenaran atau yang mencurigakan dikenal pasti.', 'Akaun tidak lagi diperlukan.', 'Akses tidak lagi dibenarkan oleh pihak pengurusan hartanah.'] },
        'Penyahaktifan akaun tidak memadamkan rekod bungkusan, sejarah isu atau rekod audit yang berkaitan secara automatik.',
        { privacy: ['Sila rujuk ', 'Notis Privasi', ' untuk maklumat mengenai data peribadi dan penyimpanan rekod.'] },
      ] },
      { title: 'Perubahan pada terma ini', blocks: [
        'Terma Penggunaan ini boleh dikemas kini untuk mencerminkan perubahan pada fungsi platform, keperluan operasi atau undang-undang yang berkenaan.',
        'Tarikh kemas kini terakhir akan diubah apabila perubahan dibuat. Pengguna mungkin dimaklumkan tentang perubahan penting apabila sesuai.',
        'Penggunaan Parcel Nexus secara berterusan selepas notis yang berkenaan tentang terma yang dikemas kini merupakan penerimaan terma tersebut, tertakluk pada undang-undang yang berkenaan.',
      ] },
      { title: 'Maklumat hubungan', blocks: [
        { heading: 'Pertanyaan berkaitan hartanah' },
        'Untuk soalan mengenai akaun anda, pengambilan bungkusan, peraturan hartanah atau prosedur operasi, sila hubungi pihak pengurusan hartanah anda.',
        { contact: 'property' },
        { heading: 'Pertanyaan berkaitan platform' },
        'Untuk soalan mengenai Parcel Nexus, bantuan teknikal atau Terma Penggunaan ini, sila hubungi pembangun sistem di:',
        { contact: 'developer' },
      ] },
    ],
  },
};

export function TermsOfUsePage() {
  const { user } = useAuth();
  useWorkspaceTheme(user?.user_id, { lightWhenSignedOut: true });
  const { information } = useCondominiumInformation();
  const [language, setLanguage] = useState('en');
  const terms = copy[language];
  const contacts = { property: user ? information.management_email : null, developer: 'systemdeveloper.gem@gmail.com' };

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${terms.title} | Parcel Nexus`;
    return () => { document.title = previousTitle; };
  }, [terms.title]);

  return (
    <main className="information-page privacy-notice workspace-theme-surface" lang={language} aria-labelledby="terms-title">
      <div className="information-page-inner">
        <div className="information-page-toolbar">
          <InformationPageBack user={user} label={terms.back} />
          <div className="privacy-notice-languages" role="group" aria-label={terms.language}>
            <button type="button" lang="en" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>English</button>
            <button type="button" lang="ms" aria-pressed={language === 'ms'} onClick={() => setLanguage('ms')}>Bahasa Melayu</button>
          </div>
        </div>
        <header className="information-page-header">
          <h1 id="terms-title">{terms.title}</h1>
          <p className="privacy-notice-revision">{terms.lastUpdated} <time dateTime={revisionDate}>{terms.date}</time></p>
          <p>{terms.intro}</p>
        </header>
        <div className="privacy-notice-layout">
          <nav className="privacy-notice-contents" aria-labelledby="terms-contents-title">
            <h2 id="terms-contents-title">{terms.contents}</h2>
            <ul>{sections.map((id, index) => <li key={id}><a href={`#${id}`}>{terms.sections[index].title}</a></li>)}</ul>
          </nav>
          <article aria-labelledby="terms-title">
            {terms.sections.map(({ title, blocks }, index) => {
              const id = sections[index];
              return <section id={id} key={id} aria-labelledby={`terms-heading-${id}`}>
                <h2 id={`terms-heading-${id}`}>{index + 1}. {title}</h2>
                {blocks.map((block, blockIndex) => {
                  if (typeof block === 'string') return <p key={blockIndex}>{block}</p>;
                  if (block.heading) return <h3 key={blockIndex}>{block.heading}</h3>;
                  if (block.list) return <ul className="information-page-list" key={blockIndex}>
                    {block.list.map(item => <li key={item}>{item}</li>)}
                  </ul>;
                  if (block.privacy) return <p key={blockIndex}>{block.privacy[0]}<a className="information-page-inline-link" href="/privacy">{block.privacy[1]}</a>{block.privacy[2]}</p>;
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
