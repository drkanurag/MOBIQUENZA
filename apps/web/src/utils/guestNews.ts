const SAVED_NEWS_KEY = "mobiquenza-guest-news";

export function getGuestNewsBookmarks(): string[] {
  try {
    const data = JSON.parse(window.localStorage.getItem(SAVED_NEWS_KEY) ?? "[]");
    return Array.isArray(data)
      ? data.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

export function toggleGuestNewsBookmark(slug: string): string[] {
  const saved = new Set(getGuestNewsBookmarks());
  if (saved.has(slug)) saved.delete(slug);
  else saved.add(slug);
  const updated = [...saved];
  window.localStorage.setItem(SAVED_NEWS_KEY, JSON.stringify(updated));
  return updated;
}
