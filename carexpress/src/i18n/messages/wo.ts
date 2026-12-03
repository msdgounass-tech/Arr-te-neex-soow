import type { PartialMessages } from "../index";

/**
 * Wolof — parcours publics essentiels (navigation, accueil, recherche, réservation, connexion).
 * À FAIRE RELIRE par un locuteur natif avant l'ouverture. Les clés absentes retombent sur le français,
 * ce qui est l'usage courant au Sénégal pour les termes techniques et administratifs.
 */
const wo: PartialMessages = {
  common: {
    save: "Denc", cancel: "Neenal", edit: "Soppi", delete: "Far", back: "Dellu", continue: "Wéy", confirm: "Dëggal",
    search: "Seet", seeAll: "Gis lépp", seeMore: "Gis yeneen", close: "Tëj", loading: "Mi ngi yeb…", yes: "Waaw", no: "Déedéet",
    perDay: "/ bés", from: "li dale", day: "bés", days: "bés", daysCount: "{n} bés", send: "Yónne", filters: "Tànneef",
    reset: "Dindi tànneef yi", retry: "Jéemaat", errorTitle: "Am na njuumte", or: "walla", and: "ak",
  },
  nav: {
    home: "Kër gi", cars: "Oto yi", howItWorks: "Naka lay doxe", becomeOwner: "Nekk partenaire", help: "Ndimbal",
    login: "Duggu", signup: "Sos sa compte", account: "Sama compte", ownerSpace: "Bérab boroom oto", logout: "Génn",
    messages: "Bataaxal yi", favorites: "Li ma bëgg", language: "Làkk", menu: "Menu", skip: "Dem ci li ci biir",
  },
  footer: {
    about: "CarExpress dafay boole ñiy luwe oto ak boroom oto yi ci Senegaal : nit ñi, ajaans yi ak këri liggéey yi.",
    cash: "Xaalis ci loxob boroom oto bi", rights: "© {year} CarExpress.",
  },
  home: {
    heroEyebrow: "Luwe oto ci Senegaal",
    heroTitle: "Oto bu baax, ci waxtu wu baax, fépp ci Senegaal.",
    heroSubtitle: "Ak chauffeur walla bu amul chauffeur. Boroom oto yu ñu wóorlu. Defal sa réservation ci ay simili te fey ak Wave, Orange Money walla kart.",
    trust1: "Boroom oto yu ñu wóorlu", trust2: "Njëg yu leer ci FCFA", trust3: "Sart yi ñu ngi feeñ balaa ngay fey",
    searchWhere: "Fan ?", searchWherePh: "Dëkk walla gox", aroundMe: "Ci sama wet", searchStart: "Dem", searchEnd: "Delsi",
    searchButton: "Seet", howTitle: "Naka lay doxe ?",
    how1Title: "Seet", how1Text: "Dëkk, bés, xeetu oto, ak walla bu amul chauffeur : méngaleel oto yi am.",
    how2Title: "Réserver", how2Text: "Tànnal nga koy jëli walla ñu indi la ko, jàng sart yi, te dëggal.",
    how3Title: "Fey ci kaarange", how3Text: "Ci internet ak Wave, Orange Money walla kart, walla xaalis ci loxob boroom oto bi.",
    how4Title: "Dem sa yoon", how4Text: "Jëlal oto bi walla ñu indi la ko ci sa kër. Toppal lépp ci sa compte.",
    ownerTitle: "Sa oto mën na la liggéeyal.", ownerCta: "Def sama oto ci CarExpress",
  },
  search: {
    title: "Oto yi am", results: "{n} oto", empty: "Amul oto bu dëppoo ak li ngay seet.",
    emptyHint: "Yokkal bés yi, sa xaalis walla gox bi.", city: "Dëkk", anyCity: "Senegaal gépp",
    modeSelf: "Bu amul chauffeur", modeDriver: "Ak chauffeur", modeAny: "Ak walla bu amul chauffeur",
    sortPriceAsc: "Njëg gu yomb ci kanam", showResults: "Wone li ñu gis",
  },
  vehicle: {
    contactOwner: "Bind boroom oto bi", noReviews: "Amagul benn xalaat ci oto bii.",
    perDayDriver: "ak chauffeur", perDaySelf: "bu amul chauffeur", backToResults: "Dellu ci li ñu gis",
  },
  booking: {
    widgetTitle: "Réserver", withDriver: "Ak chauffeur", selfDrive: "Bu amul chauffeur", start: "Dem", end: "Delsi",
    pickup: "Jëli ko", delivery: "Indi ko", selectDates: "Tànnal say bés ngir gis njëg gi.",
    unavailable: "Bés yooyu jotuñu.", book: "Réserver", loginToBook: "Duggal ngir réserver",
    planCash: "Xaalis ci loxob boroom oto bi", confirmCash: "Dëggal réservation bi", viewBooking: "Xool sama réservation",
  },
  auth: {
    loginTitle: "Duggu", loginSubtitle: "Dalal ak jàmm.", identifier: "E-mail walla telefon", password: "Mot de passe",
    forgot: "Fàtte nga sa mot de passe ?", noAccount: "Amoo compte ba leegi ?", haveAccount: "Am nga compte ba noppi ?",
    signupTitle: "Sos sa compte", fullName: "Sa tur ak sa sant", phone: "Telefon", submitSignup: "Sos sama compte",
    submitLogin: "Duggu", sendCode: "Jot ab code", verifyButton: "Dëggal", codeSent: "Code bi yónne nañu ko.",
    verified: "Dëggal nañu ko", backToLogin: "Dellu ci duggu",
  },
  errors: {
    INTERNAL: "Am na lu baaxul. Jéemaatal ci kanam.",
    UNAUTHENTICATED: "Duggal ngir wéy.",
    INVALID_CREDENTIALS: "Li nga bind baaxul.",
    VEHICLE_UNAVAILABLE: "Bés yooyu jotuñu ci oto bii.",
    RATE_LIMITED: "Jéem nga lu bari. Xaaral ay simili.",
  },
};

export default wo;
