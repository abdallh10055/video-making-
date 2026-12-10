import "./globals.css";

export const metadata = {
  title: "استوديو الرندر",
  description: "ارفع مشروع Remotion وشغّل الرندر عبر GitHub Actions.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
