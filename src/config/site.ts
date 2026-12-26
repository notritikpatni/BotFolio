export type NavLink = {
  href: string;
  label: string;
};

export type SocialProfile = {
  label: string;
  href: string;
  icon: string;
  iconSource: "iconsvg.xyz";
  description?: string;
};

/* Primary nav (brand links Home). */
export const NAV_LINKS: NavLink[] = [
  { href: "/coding", label: "Coding" },
  { href: "/blog", label: "Notes" },
  { href: "/photography", label: "Gallery" },
  { href: "/library", label: "Library" },
  { href: "/resume", label: "Resume" },
  { href: "/about", label: "About" },
];

/* Secondary routes in the tablet/desktop footer index. */
export const FOOTER_INDEX_LINKS: NavLink[] = [
  { href: "/archive", label: "Archive" },
  { href: "/tags", label: "Topics" },
  { href: "/uses", label: "Uses" },
  { href: "/now", label: "Now" },
  { href: "/ai", label: "AI" },
  { href: "/contact", label: "Contact" },
  { href: "/socials", label: "Socials" },
  { href: "/colophon", label: "Colophon" },
  { href: "/rss.xml", label: "RSS" },
];

/* Mobile drawer "More pages" order matches approved Flow 0 mobile menu. */
export const MOBILE_MORE_LINKS: NavLink[] = [
  { href: "/archive", label: "Archive" },
  { href: "/tags", label: "Topics" },
  { href: "/uses", label: "Uses" },
  { href: "/now", label: "Now" },
  { href: "/ai", label: "AI" },
  { href: "/colophon", label: "Colophon" },
  { href: "/contact", label: "Contact" },
  { href: "/socials", label: "Socials" },
  { href: "/rss.xml", label: "RSS" },
];

/* Short mobile footer colophon row (all 9 live in the mobile drawer). */
export const MOBILE_FOOTER_LINKS: NavLink[] = [
  { href: "/archive", label: "Archive" },
  { href: "/rss.xml", label: "RSS" },
  { href: "/colophon", label: "Colophon" },
];

export const SITE_CONFIG = {
  personName: "Ritik Patni",
  jobTitle: "Senior Frontend Engineer",
  defaultDescription:
    "Ritik Patni - frontend developer and wildlife/macro photographer.",
  rssTitle: "Ritik Patni RSS Feed",
  socials: [
    {
      label: "hi@ritikpatni.me",
      href: "mailto:hi@ritikpatni.me",
      icon: "email",
      iconSource: "iconsvg.xyz",
    },
    {
      label: "GitHub",
      href: "https://github.com/RitikPatni",
      icon: "github",
      iconSource: "iconsvg.xyz",
      description: "Code and experiments.",
    },
    {
      label: "LinkedIn",
      href: "https://www.linkedin.com/in/ritikpatni/",
      icon: "linkedin",
      iconSource: "iconsvg.xyz",
      description: "Work and professional conversations.",
    },
    {
      label: "Instagram",
      href: "https://www.instagram.com/ritikpatni_/",
      icon: "instagram",
      iconSource: "iconsvg.xyz",
      description: "Wildlife and macro photographs.",
    },
    {
      label: "CSSBattle",
      href: "https://cssbattle.dev/player/yJin3lFzHMfkagr5R9DXYf336Jr1",
      icon: "code",
      iconSource: "iconsvg.xyz",
      description: "CSS puzzles, solved for fun.",
    },
    {
      label: "Goodreads",
      href: "https://www.goodreads.com/user/show/87703289-ritik-patni",
      icon: "goodreads",
      iconSource: "iconsvg.xyz",
      description: "What I am reading.",
    },
  ] as SocialProfile[],
};
