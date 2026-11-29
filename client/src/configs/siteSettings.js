const SITE_SETTING = {
  siteTitle: "OG Games",
  tagline: "Play Free Web Games",
  colors: {
    bg: "#0F1117",
    cardBg: "#171923",
    cardBgHover: "#1f2230",
    primary: "#684AFC",       // Vibrant Purple/Indigo
    primaryHover: "#5539e6",
    accent: "#E3FFAE",        // Neon Lime / Active Highlight
    text: "#F1F5F9",
    textMuted: "#8E95A5",
    border: "rgba(255, 255, 255, 0.08)",
  },
  sidebarNav: [
    { name: "Home", href: "/", icon: "lucide:home", active: true },
    { name: "Recently Played", href: "/recent", icon: "lucide:clock" },
    { name: "New Games", href: "/new", icon: "lucide:sparkles" },
    { name: "Trending", href: "/trending", icon: "lucide:flame" },
    { name: "Random Game", href: "/random", icon: "lucide:shuffle" },
    { name: "Favorites", href: "/saved", icon: "lucide:bookmark" },
    { name: "2 Player", href: "/multiplayer", icon: "lucide:users" },
    { name: "Leaderboard", href: "/leaderboard", icon: "lucide:trophy" },
  ],
  sidebarCategories: [
    { name: "Action", href: "/category/action", icon: "lucide:zap" },
    { name: "Adventure", href: "/category/adventure", icon: "lucide:compass" },
    { name: "Arcade", href: "/category/arcade", icon: "lucide:gamepad-2" },
    { name: "Strategy", href: "/category/strategy", icon: "lucide:crown" },
    { name: "Cards & Puzzle", href: "/category/puzzle", icon: "lucide:layers" },
  ]
};

export default SITE_SETTING;
