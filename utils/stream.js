// Reading JW Stream's answers, kept free of DOM access so it can be unit
// tested. Its lists come either bare or wrapped in an object.

const STREAM_ORIGIN = "https://stream.jw.org";

// The list in an answer: the answer itself, or the first of its `keys` that
// holds a list; [] when there is none
function listIn(data, ...keys) {
  if (Array.isArray(data)) return data;
  const key = keys.find((name) => Array.isArray(data?.[name]));
  return key ? data[key] : [];
}

// The category whose programs a share link opens; JW Stream's usual one when
// the answer doesn't say
function streamCategoryType(categories) {
  const category = listIn(categories, "items").find((c) => c?.categoryType);
  return category?.categoryType || "theocraticProgram";
}

// The keys of the specialties (program lists) in every sub-category
function streamSpecialtyKeys(subCategories) {
  return listIn(subCategories, "items").flatMap((sub) =>
    (sub?.specialties ?? []).map((specialty) => specialty?.key).filter(Boolean),
  );
}

// The programs in one specialty's answer
function streamPrograms(answer) {
  return listIn(answer, "items", "programs");
}

// The download to use: the first of `qualities` that exists, else the first
function preferredDownload(downloads, qualities = ["720", "540"]) {
  if (!Array.isArray(downloads) || downloads.length === 0) return null;
  for (const quality of qualities) {
    const download = downloads.find((d) => d?.quality === quality);
    if (download) return download;
  }
  return downloads[0];
}

// The address a program plays from, or null when it has none
function streamPlayUrl(program) {
  return (
    program?.playUrl?.url || preferredDownload(program?.downloadUrls)?.url || null
  );
}

// The program's picture, as a full address ("" for none)
function streamThumbnail(program) {
  const thumbnail = program?.thumbnail;
  if (typeof thumbnail !== "string" || thumbnail === "") return "";
  return thumbnail.startsWith("/") ? STREAM_ORIGIN + thumbnail : thumbnail;
}

// The translation key of a program's theme, from its additionalFields
function streamThemeKey(program) {
  try {
    return JSON.parse(program?.additionalFields)?.themeAndSession ?? null;
  } catch {
    return null;
  }
}

// What a program's tile keeps, to ask for its presigned address when clicked
function streamTileData(program, playUrl) {
  const play = program?.playUrl ?? {};
  return {
    url: playUrl,
    playurl: playUrl,
    guid: program?.key || program?.guid || play.guid || "",
    specialty: play.specialtyGuid || program?.specialtyGuid || "",
    audiourl: play.audioUrl || "",
    quality: play.quality || "undefined",
  };
}

// The address in a presignURL answer, or `fallback` when it has none
function presignedUrlOf(answer, fallback) {
  return answer?.presignedUrl || answer?.url || fallback;
}

// Loaded as a plain <script> in the renderer, and via require() in tests
if (typeof module === "object") {
  module.exports = {
    streamCategoryType,
    streamSpecialtyKeys,
    streamPrograms,
    preferredDownload,
    streamPlayUrl,
    streamThumbnail,
    streamThemeKey,
    streamTileData,
    presignedUrlOf,
  };
}
