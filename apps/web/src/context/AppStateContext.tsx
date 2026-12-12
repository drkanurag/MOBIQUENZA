import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { CatalogStatistics, Phone } from "@mobiquenza/contracts";
import { ApiError, getBrands, getFavorites, getSession, getStatistics, logoutAccount, updateFavorite } from "../api.js";
import type { Session } from "../api.js";
import type { Lang } from "../utils/format.js";

export type CompareMeta = Pick<
  Phone,
  "slug" | "brand" | "model" | "color" | "photoUrl" | "rearPhotoUrl" | "priceInr" | "priceInformation" | "releaseYear"
>;

type AppStateValue = {
  theme: "light" | "dark";
  toggleTheme: () => void;
  lang: Lang;
  toggleLang: () => void;
  session: Session | null;
  setSession: (s: Session | null) => void;
  signOut: () => Promise<void>;
  authOpen: boolean;
  setAuthOpen: (open: boolean) => void;
  favorites: string[];
  toggleFavorite: (slug: string) => Promise<void>;
  compareItems: CompareMeta[];
  toggleCompare: (phone: CompareMeta) => void;
  addToCompare: (phone: CompareMeta) => void;
  clearCompare: () => void;
  recentlyViewed: CompareMeta[];
  recordRecentlyViewed: (phone: CompareMeta) => void;
  brands: string[];
  statistics: CatalogStatistics | null;
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  aiOpen: boolean;
  setAiOpen: (open: boolean) => void;
  toast: string;
  showToast: (msg: string) => void;
};

const AppStateContext = createContext<AppStateValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = window.localStorage.getItem("mobiquenza-theme");
    if (saved === "light" || saved === "dark") return saved;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  const [lang, setLang] = useState<Lang>(() =>
    window.localStorage.getItem("mobiquenza-lang") === "hi" ? "hi" : "en",
  );
  const [session, setSession] = useState<Session | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [compareItems, setCompareItems] = useState<CompareMeta[]>(() => {
    try {
      const raw = window.localStorage.getItem("mobiquenza-compare");
      const parsed = raw ? (JSON.parse(raw) as CompareMeta[]) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 4) : [];
    } catch {
      return [];
    }
  });
  const [recentlyViewed, setRecentlyViewed] = useState<CompareMeta[]>(() => {
    try {
      const raw = window.localStorage.getItem("mobiquenza-recent");
      const parsed = raw ? (JSON.parse(raw) as CompareMeta[]) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
    } catch {
      return [];
    }
  });
  const [brands, setBrands] = useState<string[]>([]);
  const [statistics, setStatistics] = useState<CatalogStatistics | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [toast, setToast] = useState("");

  function showToast(msg: string) {
    setToast(msg);
  }

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("mobiquenza-theme", theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    window.localStorage.setItem("mobiquenza-lang", lang);
  }, [lang]);

  useEffect(() => {
    try {
      window.localStorage.removeItem("mobiquenza-session");
    } catch {
      // ignore
    }
    getSession()
      .then((res) => setSession(res))
      .catch(() => setSession(null));
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem("mobiquenza-compare", JSON.stringify(compareItems));
    } catch {
      // ignore
    }
  }, [compareItems]);

  useEffect(() => {
    try {
      window.localStorage.setItem("mobiquenza-recent", JSON.stringify(recentlyViewed));
    } catch {
      // ignore
    }
  }, [recentlyViewed]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    Promise.all([getBrands(), getStatistics()])
      .then(([b, s]) => {
        setBrands(b.items);
        setStatistics(s);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!session) {
      setFavorites([]);
      return;
    }
    getFavorites()
      .then((res) => setFavorites(res.items))
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) setSession(null);
      });
  }, [session]);

  async function signOut() {
    if (session) {
      await logoutAccount().catch(() => undefined);
    }
    setSession(null);
    queryClient.clear();
    showToast("Signed out.");
  }

  async function toggleFavorite(slug: string) {
    if (!session) {
      setAuthOpen(true);
      return;
    }
    const save = !favorites.includes(slug);
    try {
      await updateFavorite(slug, save);
      setFavorites((curr) => (save ? [...curr, slug] : curr.filter((s) => s !== slug)));
      showToast(save ? "Saved to favorites" : "Removed from favorites");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setSession(null);
        setAuthOpen(true);
      } else {
        showToast("Could not update favorites.");
      }
    }
  }

  function toggleCompare(phone: CompareMeta) {
    setCompareItems((curr) => {
      if (curr.some((p) => p.slug === phone.slug)) {
        showToast(`Removed ${phone.model} from comparison`);
        return curr.filter((p) => p.slug !== phone.slug);
      }
      if (curr.length >= 4) {
        showToast("Comparison limit is 4 phones. Remove one first.");
        return curr;
      }
      showToast(`Added ${phone.model} to comparison`);
      return [...curr, phone];
    });
  }

  function addToCompare(phone: CompareMeta) {
    setCompareItems((curr) => {
      if (curr.some((p) => p.slug === phone.slug) || curr.length >= 4) return curr;
      return [...curr, phone];
    });
  }

  function recordRecentlyViewed(phone: CompareMeta) {
    setRecentlyViewed((curr) => [phone, ...curr.filter((p) => p.slug !== phone.slug)].slice(0, 8));
  }

  return (
    <AppStateContext.Provider
      value={{
        theme,
        toggleTheme: () => {
          const next = theme === "dark" ? "light" : "dark";
          const docWithTransition = document as Document & {
            startViewTransition?: (cb: () => void) => void;
          };
          if (
            typeof docWithTransition.startViewTransition === "function" &&
            !window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ) {
            docWithTransition.startViewTransition(() => setTheme(next));
          } else {
            setTheme(next);
          }
        },
        lang,
        toggleLang: () => setLang((c) => (c === "en" ? "hi" : "en")),
        session,
        setSession,
        signOut,
        authOpen,
        setAuthOpen,
        favorites,
        toggleFavorite,
        compareItems,
        toggleCompare,
        addToCompare,
        clearCompare: () => setCompareItems([]),
        recentlyViewed,
        recordRecentlyViewed,
        brands,
        statistics,
        commandOpen,
        setCommandOpen,
        aiOpen,
        setAiOpen,
        toast,
        showToast,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState(): AppStateValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error("useAppState must be used inside AppStateProvider");
  return ctx;
}
