const SITE_SETTING = {
  siteTitle: "OG Gamz",
  tagline: "Play Free Browser Games",
  colors: {
    bg: "#0F1117",
    cardBg: "#171923",
    cardBgHover: "#1f2230",
    primary: "#684AFC",
    primaryHover: "#5539e6",
    accent: "#E3FFAE",
    text: "#F1F5F9",
    textMuted: "#8E95A5",
    border: "rgba(255, 255, 255, 0.08)",
  },
  sidebarNav: [
    { name: "Home", href: "/", icon: "lucide:home", key: "home" },
    { name: "New Games", href: "/?sort=new", icon: "lucide:sparkles", key: "new" },
    { name: "Trending", href: "/?sort=popular", icon: "lucide:flame", key: "popular" },
  ],
};

export default SITE_SETTING;
