const CRYPTO_LOGOS = [
  {
    name: "Tether",
    className: "h-10 w-10 text-white/85",
    path: "M18.7538 10.5176c0 .6251-2.2379 1.1483-5.2381 1.2812l.0028.0007c-.0848.0064-.5233.0325-1.5012.0325-.7778 0-1.33-.0233-1.5237-.0325-3.0059-.1322-5.2495-.6555-5.2495-1.2819s2.2436-1.149 5.2495-1.2834v2.0442c.1965.0142.7594.0474 1.5372.0474.9334 0 1.4008-.0389 1.4849-.0466V9.2356c2.9994.1337 5.2381.657 5.2381 1.282zm5.19.5466L12.1248 22.389a.1803.1803 0 0 1-.2496 0L.0562 11.0635a.1781.1781 0 0 1-.0382-.2079l4.3762-9.1921a.1767.1767 0 0 1 .1626-.1026h14.8878a.1768.1768 0 0 1 .1612.1032l4.3762 9.1922a.1782.1782 0 0 1-.0382.2079zm-4.478-.4038c0-.8068-2.5515-1.4799-5.9473-1.6369V7.195h4.186V4.4055H6.3076V7.195h4.1852v1.8286c-3.4018.1562-5.9601.83-5.9601 1.6376 0 .8075 2.5583 1.4806 5.9601 1.6376v5.8618h3.025v-5.8639c3.394-.1563 5.948-.8295 5.948-1.6363z",
  },
  {
    name: "Ethereum",
    className: "h-10 w-10 text-white/55",
    path: "M11.944 17.97 4.58 13.62 11.943 24l7.37-10.38-7.372 4.35h.003zM12.056 0 4.69 12.223l7.365 4.354 7.365-4.35L12.056 0z",
  },
  {
    name: "Bitcoin",
    className: "h-10 w-10 text-white/75",
    path: "M23.638 14.904c-1.602 6.425-8.113 10.334-14.542 8.732C2.67 22.034-1.24 15.522.362 9.096 1.964 2.67 8.475-1.24 14.902.362c6.43 1.602 10.338 8.115 8.736 14.542zM17.4 10.24c.239-1.59-.974-2.445-2.632-3.015l.538-2.156-1.313-.327-.524 2.099c-.345-.086-.7-.167-1.052-.247l.528-2.113-1.312-.327-.538 2.155c-.286-.065-.566-.129-.838-.197l.001-.006-1.81-.452-.35 1.402s.974.223.953.237c.532.133.628.485.612.764l-.613 2.456c.037.009.084.023.137.044l-.139-.035-.859 3.442c-.065.162-.23.405-.602.313.013.019-.954-.238-.954-.238l-.652 1.502 1.708.426c.318.08.63.163.936.241l-.544 2.18 1.31.327.539-2.158c.359.097.707.187 1.048.272l-.537 2.148 1.313.327.544-2.176c2.238.423 3.92.252 4.629-1.771.572-1.629-.028-2.568-1.209-3.181.86-.198 1.508-.76 1.68-1.925zm-3.008 4.205c-.407 1.636-3.157.752-4.05.53l.721-2.892c.893.223 3.753.656 3.329 2.362zm.407-4.229c-.371 1.488-2.66.732-3.404.546l.654-2.623c.744.186 3.137.533 2.75 2.077z",
  },
  {
    name: "Coinbase",
    className: "h-10 w-10 text-white/90",
    path: "M21.526 6.5A11 11 0 1 0 21.526 17.5L16.33 14.5A5 5 0 1 1 16.33 9.5Z",
  },
  {
    name: "Base",
    className: "h-9 w-9 text-white",
    path: "M3 3h18v18H3z",
  },
  {
    name: "WalletConnect",
    className: "h-10 w-12 text-white/65",
    path: "M5.588 7.315c3.54-3.46 9.284-3.46 12.824 0l.426.416a.435.435 0 0 1 0 .627l-1.458 1.425a.228.228 0 0 1-.321 0l-.587-.574c-2.47-2.414-6.474-2.414-8.944 0l-.629.615a.228.228 0 0 1-.321 0L5.12 8.399a.435.435 0 0 1 0-.627zm15.84 2.946 1.298 1.268a.435.435 0 0 1 0 .627l-5.852 5.72a.457.457 0 0 1-.642 0l-4.151-4.057a.114.114 0 0 0-.16 0L7.77 17.876a.457.457 0 0 1-.642 0l-5.852-5.72a.435.435 0 0 1 0-.627l1.298-1.268a.457.457 0 0 1 .642 0l4.151 4.057a.114.114 0 0 0 .16 0l4.151-4.057a.457.457 0 0 1 .642 0l4.151 4.057a.114.114 0 0 0 .16 0l4.151-4.057a.457.457 0 0 1 .642 0z",
  },
] as const;

function CryptoLogoList({ duplicate = false }: { duplicate?: boolean }) {
  return (
    <ul
      className={`landing-technology-group ${duplicate ? "landing-technology-duplicate" : ""}`}
      aria-label={duplicate ? undefined : "Crypto ecosystem"}
      aria-hidden={duplicate ? "true" : undefined}
    >
      {CRYPTO_LOGOS.map((logo) => (
        <li
          key={logo.name}
          className="grid h-20 w-28 shrink-0 place-items-center text-white transition-opacity duration-300 hover:opacity-100 sm:w-36"
        >
          <svg
            viewBox="0 0 24 24"
            className={`${logo.className} transition-colors duration-300 hover:text-white`}
            fill="currentColor"
            role="img"
            aria-label={logo.name}
            focusable="false"
          >
            <path d={logo.path} />
          </svg>
        </li>
      ))}
    </ul>
  );
}

export function TechnologyMarquee() {
  return (
    <section className="relative isolate overflow-hidden border-y border-white/[0.06] bg-black py-6 text-white sm:py-8">
      <div
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-black to-transparent sm:w-28"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-black to-transparent sm:w-28"
        aria-hidden="true"
      />
      <div className="landing-technology-viewport">
        <div className="landing-technology-track">
          <CryptoLogoList />
          <CryptoLogoList duplicate />
        </div>
      </div>
    </section>
  );
}
