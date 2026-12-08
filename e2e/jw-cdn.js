// Canned jw-cdn responses, so the JW Broadcasting tests don't depend on what
// jw.org publishes this week. Video files point at an address that never
// resolves; the tests only check which file the player was given.

const video = (guid, title) => ({
  guid,
  title,
  availableLanguages: ["E", "F"],
  images: { pnr: { lg: `https://b.jw-cdn.invalid/${guid}.jpg` } },
  files: [
    { progressiveDownloadURL: `https://media.jw-cdn.invalid/${guid}_240p.mp4` },
    { progressiveDownloadURL: `https://media.jw-cdn.invalid/${guid}_720p.mp4` },
  ],
});

const STUDIO_FEATURED = {
  category: {
    media: [video("v1", "Monthly Program"), video("v2", "<em>Morning</em> Worship")],
  },
};
// Overlaps StudioFeatured: the app must not show "v2" twice
const LATEST_VIDEOS = {
  category: { media: [video("v2", "Morning Worship"), video("v3", "News")] },
};
const LANGUAGES = {
  languages: [
    { code: "E", name: "English", vernacular: "English" },
    { code: "F", name: "French", vernacular: "Français" },
    { code: "S", name: "Spanish", vernacular: "español" },
  ],
};
const translations = (lang) => ({
  translations: {
    [lang]: {
      ttlHome: "JW Broadcasting—TV Online | Jehovah's Witnesses",
      btnStillWatchingGoBack: "Go back",
    },
  },
});

// The response for a jw-cdn mediator URL, or null if there is none
function jwCdnResponse(url) {
  const { pathname } = new URL(url);
  const path = pathname.replace("/apis/mediator/v1/", "");
  if (/^categories\/\w+\/StudioFeatured$/.test(path)) return STUDIO_FEATURED;
  if (/^categories\/\w+\/LatestVideos$/.test(path)) return LATEST_VIDEOS;
  if (/^languages\/E\/all$/.test(path)) return LANGUAGES;
  const lang = /^translations\/(\w+)$/.exec(path)?.[1];
  return lang ? translations(lang) : null;
}

module.exports = { jwCdnResponse };
