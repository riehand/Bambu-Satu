import Link from "next/link";
import Image from "next/image";
import { Brand } from "@/components/participant/icons";
import "./landing.css";

export default function LandingPage() {
  return (
    <div lang="id" className="landing min-h-screen bg-white font-sans text-gray-900 selection:bg-[#2D6A4F] selection:text-white">
      
      {/* WRAPPER UNTUK NAVBAR & HERO DENGAN BACKGROUND PALE GREEN */}
      <div className="bg-[#F4F8F5]">
        
        {/* 1. NAVBAR */}
        <a href="#landing-main" className="landing-skip">Lewati ke konten</a><nav aria-label="Navigasi utama" className="flex items-center justify-between px-8 py-6 max-w-[1400px] mx-auto">
          <Link href="/" aria-label="WellBeing Hub beranda"><Brand/></Link>
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-gray-600">
            <Link href="#how-it-works" className="hover:text-[#1B4332]">Cara kerja</Link>
            <Link href="#psychologist" className="hover:text-[#1B4332]">Cari psikolog</Link>
            <Link href="#privacy" className="hover:text-[#1B4332]">Privasi</Link>
            <Link href="#faqs" className="hover:text-[#1B4332]">Pertanyaan umum</Link>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/auth/login" className="text-sm font-medium border border-gray-300 px-5 py-2.5 rounded-full hover:bg-white text-gray-700 transition-colors">Masuk</Link>
            <Link href="/auth/register" className="text-sm font-medium bg-[#1B4332] text-white px-5 py-2.5 rounded-full hover:bg-[#2D6A4F] transition-colors">Daftar</Link>
          </div>
        </nav></div><main id="landing-main"><div className="bg-[#F4F8F5]">

        {/* 2. HERO SECTION */}
        <section className="max-w-[1400px] mx-auto px-8 pt-10 pb-24 grid lg:grid-cols-2 gap-12 items-center">
          <div className="max-w-xl">
            <p className="text-xs font-bold text-[#2D6A4F] mb-4">Kenali diri, mulai merawat kesejahteraan Anda.</p>
            <h1 className="text-5xl lg:text-[4rem] font-bold text-[#1B4332] leading-[1.1] mb-6 tracking-tight">
              Diri Anda berarti.<br/>Luangkan waktu untuk kesejahteraan Anda.
            </h1>
            <p className="text-lg text-gray-600 mb-10 leading-relaxed">
              Ruang tenang bagi mahasiswa dan dosen Telkom University untuk berefleksi, memahami kesejahteraan diri, dan menemukan dukungan.
            </p>
            <div className="flex flex-wrap gap-4 mb-8">
              <Link href="/participant/assessment" className="px-6 py-3.5 bg-[#1B4332] text-white font-medium rounded-full hover:bg-[#2D6A4F] transition-colors flex items-center gap-2">
                &rarr; Mulai asesmen
              </Link>
              <Link href="#psychologist" className="px-6 py-3.5 bg-white text-[#1B4332] font-medium rounded-full border border-gray-300 hover:bg-gray-50 transition-colors">
                Temukan dukungan
              </Link>
            </div>
            <p className="text-xs text-gray-500 flex items-center gap-2 font-medium">
              <svg className="w-4 h-4 text-[#2D6A4F]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              Hasil pribadi &middot; Sesuai ritme Anda
            </p>
          </div>
          
          <div className="relative w-full h-[500px] rounded-[2.5rem] overflow-hidden bg-gray-200">
            {/* Ganti dengan gambar aslinya */}
            <Image width={800} height={700} preload src="/images/wellbeing-space.svg" alt="Ilustrasi ruang tenang untuk refleksi" className="w-full h-full object-cover" />
            <div className="absolute bottom-6 left-6 right-6 bg-white/95 backdrop-blur rounded-2xl p-5 shadow-sm flex items-start gap-4">
              <div className="text-[#2D6A4F] mt-1"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" /></svg></div>
              <div>
                <h3 className="font-bold text-[#1B4332] text-sm mb-1">Anda tidak harus menghadapinya sendiri.</h3>
                <p className="text-xs text-gray-500">Kenali diri. Temukan dukungan saat Anda siap.</p>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* VALUE PROPS (Bottom Hero) */}
      <div className="max-w-[1400px] mx-auto px-8 py-12 grid md:grid-cols-3 gap-8 border-b border-gray-100">
        <div>
          <h3 className="font-bold text-[#1B4332] flex items-center gap-2 mb-1 text-sm">
            <svg className="w-5 h-5 text-[#2D6A4F]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            Informasi Anda, pilihan Anda
          </h3>
          <p className="text-xs text-gray-500 pl-7">Setiap jenis berbagi memerlukan persetujuan tersendiri.</p>
        </div>
        <div>
          <h3 className="font-bold text-[#1B4332] flex items-center gap-2 mb-1 text-sm">
            <svg className="w-5 h-5 text-[#2D6A4F]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
            Refleksi diri terstruktur
          </h3>
          <p className="text-xs text-gray-500 pl-7">Kuesioner DASS-21 dan WEMWBS.</p>
        </div>
        <div>
          <h3 className="font-bold text-[#1B4332] flex items-center gap-2 mb-1 text-sm">
            <svg className="w-5 h-5 text-[#2D6A4F]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" /></svg>
            Dukungan manusia
          </h3>
          <p className="text-xs text-gray-500 pl-7">Terhubung dengan psikolog melalui jadwal yang tersedia.</p>
        </div>
      </div>

      {/* 3. PLATFORM & ASSESSMENT OVERVIEW */}
      <section id="how-it-works" className="py-24 max-w-[1400px] mx-auto px-8">
        <p className="text-xs font-bold tracking-widest text-[#2D6A4F] uppercase mb-4">Saling terhubung</p>
        <h2 className="text-4xl font-bold text-[#1B4332] mb-3">Langkah kecil untuk lebih memahami diri.</h2>
        <p className="text-lg text-gray-600 mb-12">Mulai merawat kesejahteraan mental Anda dalam satu ruang yang tenang.</p>
        
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 mb-24">
          {[
            { title: "Kenali kondisi diri", desc: "Refleksikan perasaan dan kesejahteraan sehari-hari melalui dua kuesioner terstruktur.", icon: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2" },
            { title: "Lihat hasil dan riwayat", desc: "Baca laporan web pribadi dan lihat kembali riwayat asesmen Anda.", icon: "M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" },
            { title: "Temukan dukungan yang sesuai", desc: "Lihat profil psikolog dan pilih jadwal yang sesuai.", icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" },
            { title: "Ruang untuk berefleksi", desc: "Integrasi pendamping AI menunggu persetujuan institusi. Berbagi data tetap nonaktif.", icon: "M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" }
          ].map((feature, i) => (
            <div key={i} className="border border-gray-200 rounded-3xl p-8 flex flex-col hover:border-gray-300 transition-colors bg-white">
              <svg className="w-6 h-6 text-[#2D6A4F] mb-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={feature.icon} /></svg>
              <h3 className="font-bold text-lg text-[#1B4332] mb-3">{feature.title}</h3>
              <p className="text-gray-500 text-sm flex-grow mb-8">{feature.desc}</p>
              <Link href={["/participant/assessment", "/participant/history", "/participant/psychologists", "/participant/privacy#ai"][i]} className="text-[#2D6A4F] font-bold text-sm hover:underline">Lihat fitur &rarr;</Link>
            </div>
          ))}
        </div>

        <p className="text-xs font-bold tracking-widest text-[#2D6A4F] uppercase mb-4">Sesuai ritme Anda</p>
        <h2 className="text-4xl font-bold text-[#1B4332] mb-12">Dari refleksi menuju langkah berikutnya.</h2>
        
        <div className="grid md:grid-cols-3 gap-12 mb-20">
          <div>
            <div className="text-3xl font-light text-[#2D6A4F] mb-3">01</div>
            <h3 className="text-lg font-bold text-[#1B4332] mb-3">Buat akun pribadi</h3>
            <p className="text-gray-500 text-sm leading-relaxed">Gunakan identitas kampus untuk membuat akun. Pelajari data yang diperlukan dan tujuannya.</p>
          </div>
          <div>
            <div className="text-3xl font-light text-[#2D6A4F] mb-3">02</div>
            <h3 className="text-lg font-bold text-[#1B4332] mb-3">Isi asesmen dengan tenang</h3>
            <p className="text-gray-500 text-sm leading-relaxed">Jawab 35 pertanyaan tentang pengalaman Anda. Tunggu konfirmasi penyimpanan sebelum meninggalkan halaman.</p>
          </div>
          <div>
            <div className="text-3xl font-light text-[#2D6A4F] mb-3">03</div>
            <h3 className="text-lg font-bold text-[#1B4332] mb-3">Tentukan langkah berikutnya</h3>
            <p className="text-gray-500 text-sm leading-relaxed">Baca hasil melalui laporan web, lalu temukan psikolog sesuai kebutuhan Anda.</p>
          </div>
        </div>

        {/* DARK BANNER */}
        <div className="bg-[#183625] rounded-3xl p-12 lg:p-16 grid lg:grid-cols-2 gap-12 items-center text-white">
          <div>
            <h2 className="text-4xl font-bold mb-4 leading-tight">Pahami perasaan Anda tanpa memberi label pada diri.</h2>
            <p className="text-gray-300 text-sm">A questionnaire is a starting point for reflection—not a diagnosis or a label.</p>
          </div>
          <div className="space-y-8">
            <div>
              <h3 className="font-bold text-lg text-[#74C69D] mb-1">DASS-21</h3>
              <p className="text-xs text-gray-300 mb-2">21 pertanyaan &middot; Satu minggu terakhir</p>
              <p className="text-sm text-gray-200">Mengeksplorasi gejala depresi, kecemasan, dan stres.</p>
            </div>
            <div>
              <h3 className="font-bold text-lg text-[#74C69D] mb-1">WEMWBS</h3>
              <p className="text-xs text-gray-300 mb-2">14 pertanyaan &middot; Dua minggu terakhir</p>
              <p className="text-sm text-gray-200">Mengeksplorasi kesejahteraan mental positif pada skala 14 sampai 70.</p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. HUMAN CARE AND PRIVACY */}
      <section id="psychologist" className="py-24 max-w-[1400px] mx-auto px-8 border-t border-gray-100">
        <div className="grid lg:grid-cols-2 gap-16 items-center mb-24">
          <div className="rounded-[2.5rem] overflow-hidden bg-gray-200 h-[450px]">
             {/* Ganti dengan gambar aslinya */}
            <Image width={800} height={640} src="/images/listening.svg" alt="Ilustrasi percakapan yang suportif" className="w-full h-full object-cover" />
          </div>
          <div>
            <p className="text-xs font-bold tracking-widest text-[#2D6A4F] uppercase mb-4">Dukungan profesional</p>
            <h2 className="text-4xl font-bold text-[#1B4332] mb-4">Dukungan dimulai dengan mendengarkan.</h2>
            <p className="text-gray-600 mb-8 text-sm leading-relaxed">Cari psikolog whose experience fits your needs. Read their profile, explore available sessions, and decide what feels right for you.</p>
            
            <ul className="space-y-4 mb-8">
              {['Profil profesional dan bidang layanan yang jelas', 'Waktu konsultasi dan jadwal yang jelas', 'Berbagi laporan hanya dengan persetujuan Anda'].map((item, i) => (
                <li key={i} className="flex items-center gap-3 text-sm text-gray-600">
                  <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                  {item}
                </li>
              ))}
            </ul>
            <Link href="/participant/psychologists" className="inline-flex px-6 py-3 bg-[#1B4332] text-white font-medium rounded-full hover:bg-[#2D6A4F] transition-colors items-center gap-2 text-sm">
              &rarr; Cari psikolog
            </Link>
            <p className="text-[10px] text-gray-400 mt-4">Lihat profil profesional terkini di direktori.</p>
          </div>
        </div>

        {/* PRIVACY BOX */}
        <div id="privacy" className="bg-[#F4F8F5] rounded-[2.5rem] p-12 lg:p-16 grid lg:grid-cols-2 gap-12 items-start">
          <div>
            <svg className="w-8 h-8 text-[#2D6A4F] mb-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>
            <p className="text-xs font-bold tracking-widest text-[#2D6A4F] uppercase mb-4">Kepercayaan diutamakan</p>
            <h2 className="text-4xl font-bold text-[#1B4332] mb-4">Dukungan dengan kendali tetap di tangan Anda.</h2>
            <p className="text-gray-500 text-sm">Hasil Anda tetap milik Anda. Persetujuan bersifat khusus, jelas, dan dapat dicabut.</p>
          </div>
          <div className="space-y-8">
            <div>
              <h3 className="font-bold text-[#1B4332] mb-1 text-sm">Laporan pribadi</h3>
              <p className="text-sm text-gray-500">Psikolog hanya dapat melihat laporan yang secara eksplisit Anda izinkan.</p>
            </div>
            <div>
              <h3 className="font-bold text-[#1B4332] mb-1 text-sm">AI bersifat opsional</h3>
              <p className="text-sm text-gray-500">Berbagi ke AI tetap nonaktif sampai persyaratan institusi dan persetujuan terpisah terpenuhi.</p>
            </div>
            <div>
              <h3 className="font-bold text-[#1B4332] mb-1 text-sm">Kendali yang jelas</h3>
              <p className="text-sm text-gray-500">Tinjau izin laporan dan cabut akses melalui Persetujuan & privasi.</p>
            </div>
            <Link href="/privacy" className="inline-block text-[#2D6A4F] font-bold text-sm hover:underline mt-2">
              Baca kebijakan privasi &rarr;
            </Link>
          </div>
        </div>
      </section>

      {/* 5. RESOURCES AND NEXT STEPS */}
      <section className="py-24 max-w-[1400px] mx-auto px-8">
        <p className="text-xs font-bold tracking-widest text-[#2D6A4F] uppercase mb-4">Kesejahteraan sehari-hari</p>
        <h2 className="text-4xl font-bold text-[#1B4332] mb-2">Berikan ruang untuk merawat diri.</h2>
        <p className="text-gray-500 mb-12">Ide sederhana untuk beristirahat, terhubung, dan berefleksi.</p>
        
        <div className="grid md:grid-cols-3 gap-6 mb-24">
          {[
            { icon: "M14 5l7 7m0 0l-7 7m7-7H3", title: "Jeda yang menenangkan", desc: "Ambil jeda tenang di antara waktu belajar.", read: "BACA SINGKAT" },
            { icon: "M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z", title: "Luangkan waktu untuk istirahat", desc: "Bangun rutinitas istirahat yang sesuai untuk Anda.", read: "BACA SINGKAT" },
            { icon: "M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z", title: "Memulai percakapan", desc: "Cara menyampaikan bahwa Anda membutuhkan dukungan.", read: "BACA SINGKAT" }
          ].map((article, i) => (
            <div key={i} className="border border-gray-200 rounded-3xl p-8 flex flex-col hover:border-gray-300 transition-colors bg-white">
              <svg className="w-6 h-6 text-[#2D6A4F] mb-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={article.icon} /></svg>
              <p className="text-[10px] font-bold tracking-widest text-gray-400 uppercase mb-3">JEDA &middot; {article.read}</p>
              <h3 className="font-bold text-lg text-[#1B4332] mb-2">{article.title}</h3>
              <p className="text-gray-500 text-sm flex-grow mb-8">{article.desc}</p>
              <Link href={`/help#${["pause", "rest", "conversation"][i]}`} className="text-[#2D6A4F] font-bold text-sm hover:underline">Baca selengkapnya &rarr;</Link>
            </div>
          ))}
        </div>

        {/* FAQs */}
        <div id="faqs" className="grid lg:grid-cols-12 gap-12 pt-12">
          <div className="lg:col-span-4">
            <p className="text-xs font-bold tracking-widest text-[#2D6A4F] uppercase mb-4">Kenali layanan kami</p>
            <h2 className="text-4xl font-bold text-[#1B4332] mb-4">Ada yang ingin Anda ketahui?</h2>
            <p className="text-gray-500 text-sm mb-8">Berikut informasi yang dapat membantu sebelum Anda memulai.</p>
            <Link href="/help" className="text-[#2D6A4F] font-bold text-sm hover:underline">Buka pusat bantuan &rarr;</Link>
          </div>
          
          <div className="lg:col-span-8 space-y-6">
            <div className="border-b border-gray-200 pb-6">
              <h3 className="font-bold text-[#1B4332] flex justify-between items-center mb-4">
                Apakah asesmen merupakan diagnosis? <span className="text-gray-400">&minus;</span>
              </h3>
              <p className="text-gray-500 text-sm">Tidak. Hasil menggambarkan jawaban Anda dan dapat mendukung refleksi atau percakapan dengan profesional. Hasil bukan diagnosis.</p>
            </div>
            {[['Siapa yang dapat melihat hasil saya?', 'Hasil Anda pribadi. Psikolog hanya dapat mengakses laporan dengan izin khusus Anda. Izin dapat dicabut melalui Persetujuan & privasi.'], ['Apakah saya harus menggunakan pendamping AI?', 'Tidak. Berbagi data AI tetap nonaktif. Integrasi ini menunggu persetujuan institusi.'], ['Bisakah saya menjeda asesmen?', 'Bisa. Tunggu konfirmasi tersimpan, lalu gunakan Simpan & lanjutkan nanti. Anda dapat kembali melalui akun yang sama.'], ['Bagaimana jika saya membutuhkan bantuan mendesak?', 'Ini bukan layanan darurat. Jika ada bahaya langsung, hubungi layanan darurat setempat atau IGD terdekat.']].map(([faq, answer], i) => (
              <details key={i} className="border-b border-gray-200 pb-6">
                <summary className="font-bold text-[#1B4332] cursor-pointer">{faq}</summary><p className="text-gray-500 text-sm mt-4">{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 6. BOTTOM CTA & FOOTER */}
      <section className="bg-[#F4F8F5] py-24 text-center px-8">
        <h2 className="text-4xl lg:text-5xl font-bold text-[#1B4332] mb-6 max-w-3xl mx-auto leading-tight">
          Waktu untuk diri sendiri<br/>dapat menjadi awal yang berarti.
        </h2>
        <p className="text-gray-500 mb-10 text-sm">Mulai dengan refleksi pribadi. Tentukan langkah berikutnya saat Anda siap.</p>
        <Link href="/participant/assessment" className="inline-flex px-8 py-3.5 bg-[#1B4332] text-white font-medium rounded-full hover:bg-[#2D6A4F] transition-colors items-center gap-2">
          &rarr; Mulai asesmen
        </Link>
      </section>

      </main><footer className="bg-white pt-16 pb-12 px-8 max-w-[1400px] mx-auto border-t border-gray-100">
        <div className="grid md:grid-cols-12 gap-12 mb-16">
          <div className="md:col-span-8">
            <div className="flex items-center gap-2 text-xl font-bold text-[#1B4332] mb-4">
              <svg className="w-6 h-6 text-[#2D6A4F]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              WellBeing Hub
            </div>
            <p className="text-xs text-gray-400 max-w-xs leading-relaxed">Ruang kesejahteraan pribadi untuk mahasiswa dan dosen Telkom University.</p>
          </div>
          
          <div className="md:col-span-2">
            <h3 className="font-bold text-[#1B4332] mb-4 text-xs">Jelajahi</h3>
            <ul className="space-y-3 text-xs text-gray-400">
              <li><Link href="/participant/assessment" className="hover:text-[#1B4332]">Asesmen</Link></li>
              <li><Link href="/participant/psychologists" className="hover:text-[#1B4332]">Psikolog</Link></li>
              <li><Link href="/help" className="hover:text-[#1B4332]">Panduan</Link></li>
            </ul>
          </div>
          
          <div className="md:col-span-2">
            <h3 className="font-bold text-[#1B4332] mb-4 text-xs">Privasi & bantuan</h3>
            <ul className="space-y-3 text-xs text-gray-400">
              <li><Link href="/privacy" className="hover:text-[#1B4332]">Kebijakan privasi</Link></li>
              <li><Link href="/help#terms" className="hover:text-[#1B4332]">Ketentuan penggunaan</Link></li>
              <li><Link href="/help" className="hover:text-[#1B4332]">Pusat bantuan</Link></li>
            </ul>
          </div>
        </div>

        <div className="text-[10px] text-gray-400 text-center md:text-left">
          &copy; 2026 WellBeing Hub &middot; Bukan layanan darurat. Untuk kebutuhan mendesak, hubungi layanan darurat setempat atau IGD terdekat.
        </div>
      </footer>

    </div>
  );
}
