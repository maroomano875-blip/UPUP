import type { Metadata } from "next";
import "./globals.css";
import { dirOf, t } from "../lib/i18n";
import { getLang } from "../lib/i18n/server";
import { I18nProvider } from "../ui/components/I18nProvider";
import ThemeToggle from "../ui/components/ThemeToggle";
import AuthBadge from "../ui/components/AuthBadge";
import { ToastProvider } from "../ui/components/ToastProvider";
import TrialNotices from "../ui/components/TrialNotices";
import SubscriptionNotices from "../ui/components/SubscriptionNotices";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return { title: t(lang, 'app.title'), description: t(lang, 'app.desc') };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} dir={dirOf(lang)} suppressHydrationWarning>
      <head>
        {/* يطبّق الوضع المحفوظ قبل أول رسم لمنع الوميض */}
        <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('upap_theme')==='light')document.documentElement.dataset.theme='light'}catch(e){}" }} />
      </head>
      <body>
        <div className="fx-bg" aria-hidden><i /><i /><i /><b key={0} style={{ left: "7%", animationDuration: "9s", animationDelay: "-0s", ["--sx" as string]: "30px" }} /><b key={1} style={{ left: "60%", animationDuration: "14s", animationDelay: "-3s", ["--sx" as string]: "-30px" }} /><b key={2} style={{ left: "17%", animationDuration: "10s", animationDelay: "-6s", ["--sx" as string]: "30px" }} /><b key={3} style={{ left: "70%", animationDuration: "15s", animationDelay: "-9s", ["--sx" as string]: "-30px" }} /><b key={4} style={{ left: "27%", animationDuration: "11s", animationDelay: "-1s", ["--sx" as string]: "30px" }} /><b key={5} style={{ left: "80%", animationDuration: "16s", animationDelay: "-4s", ["--sx" as string]: "-30px" }} /><b key={6} style={{ left: "37%", animationDuration: "12s", animationDelay: "-7s", ["--sx" as string]: "30px" }} /><b key={7} style={{ left: "90%", animationDuration: "17s", animationDelay: "-10s", ["--sx" as string]: "-30px" }} /><b key={8} style={{ left: "47%", animationDuration: "13s", animationDelay: "-2s", ["--sx" as string]: "30px" }} /><b key={9} style={{ left: "4%", animationDuration: "9s", animationDelay: "-5s", ["--sx" as string]: "-30px" }} /><b key={10} style={{ left: "57%", animationDuration: "14s", animationDelay: "-8s", ["--sx" as string]: "30px" }} /><b key={11} style={{ left: "14%", animationDuration: "10s", animationDelay: "-0s", ["--sx" as string]: "-30px" }} /><b key={12} style={{ left: "67%", animationDuration: "15s", animationDelay: "-3s", ["--sx" as string]: "30px" }} /><b key={13} style={{ left: "24%", animationDuration: "11s", animationDelay: "-6s", ["--sx" as string]: "-30px" }} /></div>
        <I18nProvider lang={lang}>
          <ToastProvider>
            {children}
            <ThemeToggle />
            <AuthBadge />
            <TrialNotices />
            <SubscriptionNotices />
          </ToastProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
