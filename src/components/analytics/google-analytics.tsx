import Script from "next/script";

/** Google Analytics measurement ID for gamerholic.fun */
export const GA_MEASUREMENT_ID = "G-4R0F775LJL";

/**
 * Google tag (gtag.js). Loaded once in root layout.
 * Works with static ICP export via next/script.
 */
export function GoogleAnalytics() {
  const id = GA_MEASUREMENT_ID;
  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${id}`}
        strategy="afterInteractive"
      />
      <Script id="google-analytics" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${id}');
        `}
      </Script>
    </>
  );
}
