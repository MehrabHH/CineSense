import { TmdbError } from "./errors";
import type {
  CreditPerson,
  MediaType,
  SearchResultPage,
  TitleDetail,
  TitleSummary,
} from "@/lib/types/domain";

/**
 * Development fixtures, used only when `USE_TMDB_FIXTURES="true"`.
 *
 * They exist so the app — including the taste profile and recommendation engine — can be built
 * and exercised before a TMDB token is available. The ids are real TMDB ids so that flipping the
 * flag off lines up with live data, but `posterPath` is intentionally null: fabricated image
 * paths would 404, and a null poster exercises the placeholder rendering path instead.
 *
 * This is the only hardcoded title data in the app. Nothing outside the tmdb module imports it.
 */

function person(id: number, name: string, role: string | null = null): CreditPerson {
  return { id, name, role, profilePath: null };
}

interface FixtureInput {
  tmdbId: number;
  mediaType: MediaType;
  name: string;
  year: number;
  overview: string;
  genres: string[];
  keywords: string[];
  directors: CreditPerson[];
  cast: CreditPerson[];
  runtime: number;
  voteAverage: number;
  voteCount: number;
  popularity: number;
  language?: string;
  seasonCount?: number;
  episodeCount?: number;
}

function build(input: FixtureInput): TitleDetail {
  return {
    tmdbId: input.tmdbId,
    mediaType: input.mediaType,
    name: input.name,
    year: input.year,
    overview: input.overview,
    posterPath: null,
    backdropPath: null,
    voteAverage: input.voteAverage,
    voteCount: input.voteCount,
    popularity: input.popularity,
    genres: input.genres,
    originalName: input.name,
    tagline: null,
    releaseDate: `${input.year}-01-01`,
    runtime: input.runtime,
    language: input.language ?? "en",
    keywords: input.keywords,
    credits: {
      cast: input.cast,
      directors: input.directors,
      writers: [],
    },
    seasonCount: input.seasonCount ?? null,
    episodeCount: input.episodeCount ?? null,
  };
}

const NOLAN = person(525, "Christopher Nolan", "Director");
const VILLENEUVE = person(137427, "Denis Villeneuve", "Director");
const FINCHER = person(7467, "David Fincher", "Director");

export const FIXTURE_TITLES: TitleDetail[] = [
  build({
    tmdbId: 157336,
    mediaType: "MOVIE",
    name: "Interstellar",
    year: 2014,
    overview:
      "A team of explorers travel through a wormhole in space in an attempt to ensure the survival of humanity.",
    genres: ["Adventure", "Drama", "Science Fiction"],
    keywords: ["space", "time travel", "wormhole", "father daughter relationship", "survival"],
    directors: [NOLAN],
    cast: [
      person(10297, "Matthew McConaughey"),
      person(1813, "Anne Hathaway"),
      person(1038, "Jessica Chastain"),
    ],
    runtime: 169,
    voteAverage: 8.4,
    voteCount: 34000,
    popularity: 180,
  }),
  build({
    tmdbId: 155,
    mediaType: "MOVIE",
    name: "The Dark Knight",
    year: 2008,
    overview:
      "Batman raises the stakes in his war on crime as a criminal mastermind known as the Joker plunges Gotham into anarchy.",
    genres: ["Drama", "Action", "Crime", "Thriller"],
    keywords: ["superhero", "vigilante", "moral dilemma", "chaos", "organized crime"],
    directors: [NOLAN],
    cast: [
      person(3894, "Christian Bale"),
      person(1810, "Heath Ledger"),
      person(880, "Aaron Eckhart"),
    ],
    runtime: 152,
    voteAverage: 8.5,
    voteCount: 32000,
    popularity: 165,
  }),
  build({
    tmdbId: 27205,
    mediaType: "MOVIE",
    name: "Inception",
    year: 2010,
    overview:
      "A thief who steals corporate secrets through dream-sharing technology is given the inverse task of planting an idea.",
    genres: ["Action", "Science Fiction", "Adventure"],
    keywords: ["dream", "subconscious", "heist", "mind bending", "nonlinear narrative"],
    directors: [NOLAN],
    cast: [
      person(6193, "Leonardo DiCaprio"),
      person(24045, "Joseph Gordon-Levitt"),
      person(27578, "Elliot Page"),
    ],
    runtime: 148,
    voteAverage: 8.4,
    voteCount: 36000,
    popularity: 175,
  }),
  build({
    tmdbId: 146233,
    mediaType: "MOVIE",
    name: "Prisoners",
    year: 2013,
    overview:
      "A desperate father takes the law into his own hands after the police fail to find his abducted daughter.",
    genres: ["Drama", "Thriller", "Crime"],
    keywords: ["kidnapping", "missing child", "vigilante", "morally ambiguous", "investigation"],
    directors: [VILLENEUVE],
    cast: [person(6968, "Hugh Jackman"), person(131, "Jake Gyllenhaal"), person(74423, "Paul Dano")],
    runtime: 153,
    voteAverage: 8.0,
    voteCount: 12000,
    popularity: 95,
  }),
  build({
    tmdbId: 210577,
    mediaType: "MOVIE",
    name: "Gone Girl",
    year: 2014,
    overview:
      "A man becomes the prime suspect in the disappearance of his wife as the media circus around him intensifies.",
    genres: ["Mystery", "Thriller", "Drama"],
    keywords: ["missing person", "unreliable narrator", "marriage", "media", "psychological"],
    directors: [FINCHER],
    cast: [person(880, "Ben Affleck"), person(1283, "Rosamund Pike"), person(60073, "Carrie Coon")],
    runtime: 149,
    voteAverage: 7.9,
    voteCount: 17000,
    popularity: 110,
  }),
  build({
    tmdbId: 329865,
    mediaType: "MOVIE",
    name: "Arrival",
    year: 2016,
    overview:
      "A linguist is recruited to communicate with extraterrestrial visitors and discovers that language reshapes how she experiences time.",
    genres: ["Drama", "Science Fiction", "Mystery"],
    keywords: ["alien", "linguistics", "first contact", "nonlinear narrative", "grief"],
    directors: [VILLENEUVE],
    cast: [person(9273, "Amy Adams"), person(17604, "Jeremy Renner"), person(1892, "Forest Whitaker")],
    runtime: 116,
    voteAverage: 7.6,
    voteCount: 19000,
    popularity: 105,
  }),
  build({
    tmdbId: 807,
    mediaType: "MOVIE",
    name: "Se7en",
    year: 1995,
    overview:
      "Two detectives hunt a serial killer who uses the seven deadly sins as a blueprint for his murders.",
    genres: ["Crime", "Mystery", "Thriller"],
    keywords: ["serial killer", "detective", "dark", "investigation", "bleak"],
    directors: [FINCHER],
    cast: [person(287, "Brad Pitt"), person(192, "Morgan Freeman"), person(1461, "Gwyneth Paltrow")],
    runtime: 127,
    voteAverage: 8.4,
    voteCount: 20000,
    popularity: 100,
  }),
  build({
    tmdbId: 1949,
    mediaType: "MOVIE",
    name: "Zodiac",
    year: 2007,
    overview:
      "A cartoonist becomes obsessed with identifying the Zodiac killer as the investigation consumes a decade of his life.",
    genres: ["Crime", "Drama", "Mystery", "Thriller"],
    keywords: [
      "serial killer",
      "journalist",
      "obsession",
      "investigation",
      "based on a true story",
    ],
    directors: [FINCHER],
    cast: [
      person(131, "Jake Gyllenhaal"),
      person(3223, "Robert Downey Jr."),
      person(103, "Mark Ruffalo"),
    ],
    runtime: 157,
    voteAverage: 7.5,
    voteCount: 7000,
    popularity: 70,
  }),
  build({
    tmdbId: 335984,
    mediaType: "MOVIE",
    name: "Blade Runner 2049",
    year: 2017,
    overview:
      "A young blade runner uncovers a secret capable of tipping what remains of society into chaos.",
    genres: ["Science Fiction", "Drama", "Mystery"],
    keywords: ["replicant", "dystopia", "identity", "neo noir", "memory"],
    directors: [VILLENEUVE],
    cast: [person(30614, "Ryan Gosling"), person(3, "Harrison Ford"), person(1223786, "Ana de Armas")],
    runtime: 164,
    voteAverage: 7.6,
    voteCount: 13000,
    popularity: 115,
  }),
  build({
    tmdbId: 11324,
    mediaType: "MOVIE",
    name: "Shutter Island",
    year: 2010,
    overview:
      "A US marshal investigating a disappearance at a remote psychiatric hospital begins to doubt his own mind.",
    genres: ["Drama", "Thriller", "Mystery"],
    keywords: ["psychiatric hospital", "twist ending", "psychological", "delusion", "island"],
    directors: [person(1032, "Martin Scorsese", "Director")],
    cast: [
      person(6193, "Leonardo DiCaprio"),
      person(103, "Mark Ruffalo"),
      person(3963, "Ben Kingsley"),
    ],
    runtime: 138,
    voteAverage: 8.2,
    voteCount: 22000,
    popularity: 130,
  }),
  build({
    tmdbId: 242582,
    mediaType: "MOVIE",
    name: "Nightcrawler",
    year: 2014,
    overview:
      "A driven young man muscles into the world of freelance crime journalism, blurring every ethical line.",
    genres: ["Crime", "Drama", "Thriller"],
    keywords: ["journalism", "sociopath", "los angeles", "morally ambiguous", "ambition"],
    directors: [person(56477, "Dan Gilroy", "Director")],
    cast: [person(131, "Jake Gyllenhaal"), person(6944, "Rene Russo"), person(56472, "Riz Ahmed")],
    runtime: 118,
    voteAverage: 7.8,
    voteCount: 11000,
    popularity: 85,
  }),
  build({
    tmdbId: 77,
    mediaType: "MOVIE",
    name: "Memento",
    year: 2000,
    overview:
      "A man with no short-term memory pieces together the hunt for his wife's killer using notes and tattoos.",
    genres: ["Mystery", "Thriller"],
    keywords: ["amnesia", "nonlinear narrative", "revenge", "unreliable narrator", "mind bending"],
    directors: [NOLAN],
    cast: [
      person(934, "Guy Pearce"),
      person(1979, "Carrie-Anne Moss"),
      person(1037, "Joe Pantoliano"),
    ],
    runtime: 113,
    voteAverage: 8.2,
    voteCount: 14000,
    popularity: 90,
  }),
  build({
    tmdbId: 496243,
    mediaType: "MOVIE",
    name: "Parasite",
    year: 2019,
    overview:
      "A poor family schemes its way into the household of a wealthy one, with consequences nobody can contain.",
    genres: ["Comedy", "Thriller", "Drama"],
    keywords: ["class differences", "social satire", "dark", "deception", "korea"],
    directors: [person(21684, "Bong Joon-ho", "Director")],
    cast: [
      person(20738, "Song Kang-ho"),
      person(1310090, "Choi Woo-shik"),
      person(1291761, "Park So-dam"),
    ],
    runtime: 133,
    voteAverage: 8.5,
    voteCount: 18000,
    popularity: 140,
    language: "ko",
  }),
  build({
    tmdbId: 273481,
    mediaType: "MOVIE",
    name: "Sicario",
    year: 2015,
    overview:
      "An idealistic FBI agent is enlisted into a shadowy government task force operating along the US-Mexico border.",
    genres: ["Action", "Crime", "Drama", "Thriller"],
    keywords: ["cartel", "border", "moral ambiguity", "cia", "bleak"],
    directors: [VILLENEUVE],
    cast: [person(5081, "Emily Blunt"), person(10959, "Josh Brolin"), person(12640, "Benicio del Toro")],
    runtime: 121,
    voteAverage: 7.4,
    voteCount: 9000,
    popularity: 80,
  }),
  build({
    tmdbId: 1396,
    mediaType: "TV",
    name: "Breaking Bad",
    year: 2008,
    overview:
      "A high school chemistry teacher diagnosed with cancer turns to manufacturing methamphetamine to secure the future of his family.",
    genres: ["Drama", "Crime"],
    keywords: ["drug trade", "antihero", "moral decline", "new mexico", "transformation"],
    directors: [person(66633, "Vince Gilligan", "Creator")],
    cast: [
      person(17419, "Bryan Cranston"),
      person(84497, "Aaron Paul"),
      person(134531, "Anna Gunn"),
    ],
    runtime: 47,
    voteAverage: 8.9,
    voteCount: 13000,
    popularity: 320,
    seasonCount: 5,
    episodeCount: 62,
  }),
  build({
    tmdbId: 46648,
    mediaType: "TV",
    name: "True Detective",
    year: 2014,
    overview:
      "An anthology crime drama following detectives whose investigations expose as much about themselves as about their cases.",
    genres: ["Drama", "Crime", "Mystery"],
    keywords: ["detective", "philosophical", "occult", "louisiana", "nonlinear narrative"],
    directors: [person(1223202, "Nic Pizzolatto", "Creator")],
    cast: [
      person(10297, "Matthew McConaughey"),
      person(3636, "Woody Harrelson"),
      person(18324, "Colin Farrell"),
    ],
    runtime: 55,
    voteAverage: 8.3,
    voteCount: 4000,
    popularity: 190,
    seasonCount: 4,
    episodeCount: 30,
  }),
  build({
    tmdbId: 67744,
    mediaType: "TV",
    name: "Mindhunter",
    year: 2017,
    overview:
      "Two FBI agents interview imprisoned serial killers in the late 1970s to build the science of criminal profiling.",
    genres: ["Drama", "Crime"],
    keywords: ["fbi", "serial killer", "profiling", "psychological", "1970s"],
    directors: [person(1116883, "Joe Penhall", "Creator")],
    cast: [
      person(212167, "Jonathan Groff"),
      person(58225, "Holt McCallany"),
      person(1397772, "Anna Torv"),
    ],
    runtime: 50,
    voteAverage: 8.1,
    voteCount: 3000,
    popularity: 150,
    seasonCount: 2,
    episodeCount: 19,
  }),
  build({
    tmdbId: 87108,
    mediaType: "TV",
    name: "Chernobyl",
    year: 2019,
    overview:
      "The story of the 1986 nuclear disaster and the people who sacrificed everything to contain it.",
    genres: ["Drama", "History"],
    keywords: ["nuclear disaster", "soviet union", "based on a true story", "bureaucracy", "bleak"],
    directors: [person(1223890, "Craig Mazin", "Creator")],
    cast: [person(4390, "Jared Harris"), person(9560, "Emily Watson"), person(20904, "Stellan Skarsgard")],
    runtime: 62,
    voteAverage: 8.7,
    voteCount: 5000,
    popularity: 175,
    seasonCount: 1,
    episodeCount: 5,
  }),
  build({
    tmdbId: 60622,
    mediaType: "TV",
    name: "Fargo",
    year: 2014,
    overview:
      "An anthology of Midwestern crime stories where ordinary decisions spiral into extraordinary violence.",
    genres: ["Drama", "Crime"],
    keywords: ["anthology", "dark comedy", "midwest", "crime", "morally ambiguous"],
    directors: [person(1223891, "Noah Hawley", "Creator")],
    cast: [
      person(11288, "Billy Bob Thornton"),
      person(10980, "Martin Freeman"),
      person(58019, "Allison Tolman"),
    ],
    runtime: 53,
    voteAverage: 8.3,
    voteCount: 2500,
    popularity: 145,
    seasonCount: 5,
    episodeCount: 51,
  }),
  build({
    tmdbId: 70523,
    mediaType: "TV",
    name: "Dark",
    year: 2017,
    overview:
      "Four families in a German town unravel a time-travel conspiracy after a child disappears.",
    genres: ["Drama", "Mystery", "Science Fiction"],
    keywords: ["time travel", "small town", "nonlinear narrative", "missing child", "mind bending"],
    directors: [person(1223892, "Baran bo Odar", "Creator")],
    cast: [
      person(1907224, "Louis Hofmann"),
      person(1276324, "Lisa Vicari"),
      person(1324578, "Maja Schoene"),
    ],
    runtime: 56,
    voteAverage: 8.4,
    voteCount: 3500,
    popularity: 160,
    seasonCount: 3,
    episodeCount: 26,
    language: "de",
  }),
];

function toSummary(detail: TitleDetail): TitleSummary {
  return {
    tmdbId: detail.tmdbId,
    mediaType: detail.mediaType,
    name: detail.name,
    year: detail.year,
    overview: detail.overview,
    posterPath: detail.posterPath,
    backdropPath: detail.backdropPath,
    voteAverage: detail.voteAverage,
    voteCount: detail.voteCount,
    popularity: detail.popularity,
    genres: detail.genres,
  };
}

const FIXTURE_PAGE_SIZE = 20;

export function fixtureSearch(query: string, page = 1): SearchResultPage {
  const needle = query.toLowerCase();

  const matches = FIXTURE_TITLES.filter(
    (title) =>
      title.name.toLowerCase().includes(needle) ||
      title.genres.some((genre) => genre.toLowerCase().includes(needle)) ||
      title.keywords.some((keyword) => keyword.includes(needle)),
  ).sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));

  const start = (page - 1) * FIXTURE_PAGE_SIZE;

  return {
    results: matches.slice(start, start + FIXTURE_PAGE_SIZE).map(toSummary),
    page,
    totalPages: Math.max(1, Math.ceil(matches.length / FIXTURE_PAGE_SIZE)),
    totalResults: matches.length,
  };
}

export function fixtureDetail(tmdbId: number, mediaType: MediaType): TitleDetail {
  const match = FIXTURE_TITLES.find(
    (title) => title.tmdbId === tmdbId && title.mediaType === mediaType,
  );

  if (!match) {
    // Mirror TMDB's own 404 so callers treat a missing fixture as "no such title" rather than as
    // an unexpected failure, and the page renders its not-found state instead of an error page.
    throw new TmdbError(
      `No fixture for ${mediaType} ${tmdbId}. Set TMDB_ACCESS_TOKEN and USE_TMDB_FIXTURES="false" for live data.`,
      { status: 404, path: `/fixtures/${mediaType}/${tmdbId}` },
    );
  }

  return match;
}

export function fixtureTrending(): TitleSummary[] {
  return FIXTURE_TITLES.slice()
    .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))
    .map(toSummary);
}
