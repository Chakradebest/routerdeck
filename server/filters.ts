/**
 * Filter switches, mapped onto OpenWrt's "adblock" and "banIP" packages. The lists are maintained by the named
 * open-source projects and downloaded by the router itself.
 */
export interface FilterCategory { id: string; label: string; about: string; feeds: string[]; /** File names inside the HaGeZi project, which is how the package stores them. */ hagezi?: string[]; source: string; group: 'Ads and tracking' | 'Safety' | 'Content' | 'Bypass' }

export const FILTERS: FilterCategory[] = [
  { id: 'ads', label: 'Ads', about: 'Adverts on websites and in apps', feeds: ['adguard'], source: 'AdGuard DNS filter', group: 'Ads and tracking' },
  { id: 'ads-strong', label: 'Ads, stricter', about: 'Blocks more, and now and then breaks a site', feeds: ['hagezi'], hagezi: ['wildcard/pro.mini-onlydomains.txt'], source: 'HaGeZi Pro mini', group: 'Ads and tracking' },
  { id: 'trackers', label: 'Trackers', about: 'Hidden trackers that follow you between sites', feeds: ['adguard_tracking'], source: 'AdGuard CNAME trackers', group: 'Ads and tracking' },
  { id: 'tv', label: 'Smart TV tracking', about: 'TVs that report what you watch', feeds: ['smarttv_tracking'], source: 'Perflyst', group: 'Ads and tracking' },
  { id: 'windows', label: 'Windows telemetry', about: 'Usage data sent by Windows', feeds: ['winspy'], source: 'WindowsSpyBlocker', group: 'Ads and tracking' },
  { id: 'malware', label: 'Malware and phishing sites', about: 'Known dangerous and fake sites', feeds: ['certpl', 'phishing_army', 'hagezi'], hagezi: ['wildcard/tif.mini-onlydomains.txt'], source: 'CERT Polska, Phishing Army, HaGeZi', group: 'Safety' },
  { id: 'mining', label: 'Hidden crypto mining', about: 'Sites that use your computer to mine', feeds: ['bitcoin'], source: 'NoCoin', group: 'Safety' },
  { id: 'adult', label: 'Adult sites', about: 'Pornography', feeds: ['oisd_nsfw_small'], source: 'OISD', group: 'Content' },
  { id: 'gambling', label: 'Gambling', about: 'Betting and casino sites', feeds: ['hagezi'], hagezi: ['wildcard/gambling.mini-onlydomains.txt'], source: 'HaGeZi', group: 'Content' },
  { id: 'social', label: 'Social networks', about: 'Facebook, TikTok, Instagram and others', feeds: ['hagezi'], hagezi: ['wildcard/social-onlydomains.txt'], source: 'HaGeZi', group: 'Content' },
  { id: 'doh', label: 'Encrypted DNS services', about: 'Stops browsers from going around these filters', feeds: ['doh_blocklist'], source: 'dibdot DoH list', group: 'Bypass' },
];

const FEEDS = new Set(FILTERS.flatMap((f) => f.feeds)), HAGEZI = new Set(FILTERS.flatMap((f) => f.hagezi ?? []));

/** Lists set outside RouterDeck are kept, so switching a category never removes someone's own choices. */
export function feedsFor(ids: string[], currentFeeds: string[], currentHagezi: string[]): { feeds: string[]; hagezi: string[] } {
  const on = FILTERS.filter((f) => ids.includes(f.id));
  const hagezi = [...new Set([...currentHagezi.filter((h) => !HAGEZI.has(h)), ...on.flatMap((f) => f.hagezi ?? [])])];
  const feeds = new Set([...currentFeeds.filter((x) => !FEEDS.has(x)), ...on.flatMap((f) => f.feeds)]);
  if (hagezi.length) feeds.add('hagezi'); else feeds.delete('hagezi');
  return { feeds: [...feeds], hagezi };
}
export function activeFilters(feeds: string[], hagezi: string[]): string[] {
  return FILTERS.filter((f) => f.feeds.every((x) => feeds.includes(x)) && (f.hagezi ?? []).every((h) => hagezi.includes(h))).map((f) => f.id);
}

/** Address lists for banIP: small, well-kept lists of attackers and malware servers, suited to home routers. */
export const SHIELD_FEEDS = ['spamhaus', 'dshield', 'feodo', 'urlhaus', 'threatfox', 'webclient'];
