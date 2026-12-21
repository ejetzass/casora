// Flight texts in the dashboard translations (casora-i18n.js, built from translations/dashboard/phrases): every text the
// flights module shows is run through casoraTr in all nine translated languages, and the words are pinned. Synthetic only.
//   node dev/unit/flights_i18n.mjs
// @deckt: custom_components/casora/scripts/casora-i18n.js#tr
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const LANGS = ['en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'nb', 'sk'];
// The runtime fetches a language's table on first use; here all tables are put in place up front, as the files hold them.
const tableOf = (l) => JSON.stringify(read('custom_components/casora/scripts/i18n/' + l + '.json'));
const I18N_SRC = read('custom_components/casora/scripts/casora-i18n.js');
const I18N = I18N_SRC.replace('var PHRASES = {', 'var PHRASES = {' + LANGS.map((l) => '"' + l + '": ' + tableOf(l)).join(', ') + ', ');
assert.ok(I18N !== I18N_SRC, 'the phrase tables are put in place');

// The German text the module shows, in the order of EXPECT's rows.
const TEXTS = [
  'Abflug', 'Ankunft', '2 in der Luft', 'Flüge', 'Kein Flug in der Luft',
  '5 Min. später', '6 Min. früher', 'abgeflogen 09:12', 'gelandet 14:02',
  'landet in 1 Std. 20 Min.', 'landet in 2 Std.', 'landet in 20 Min.', '1:40 von 3:35',
  'Morgen', 'Gestern', 'Lisbon LIS · Morgen', 'Amsterdam AMS · Gestern', 'So 11.10.', 'Lisbon LIS · So 11.10.',
];
// What each language shows, in the same order (the day words and the weekday-date come from the existing phrases).
const EXPECT = {
  en: ['Departure', 'Arrival', '2 in the air', 'Flights', 'No flight in the air',
    '5 min late', '6 min early', 'departed 09:12', 'landed 14:02',
    'lands in 1 h 20 min', 'lands in 2 h', 'lands in 20 min', '1:40 of 3:35',
    'Tomorrow', 'Yesterday', 'Lisbon LIS · Tomorrow', 'Amsterdam AMS · Yesterday', 'Sun 11.10.', 'Lisbon LIS · Sun 11.10.'],
  es: ['Salida', 'Llegada', '2 en el aire', 'Vuelos', 'Ningún vuelo en el aire',
    '5 min de retraso', '6 min antes', 'salió 09:12', 'aterrizó 14:02',
    'aterriza en 1 h 20 min', 'aterriza en 2 h', 'aterriza en 20 min', '1:40 de 3:35',
    'Mañana', 'Ayer', 'Lisbon LIS · Mañana', 'Amsterdam AMS · Ayer', 'Dom 11.10.', 'Lisbon LIS · Dom 11.10.'],
  fr: ['Départ', 'Arrivée', '2 en l\'air', 'Vols', 'Aucun vol en l\'air',
    '5 min de retard', '6 min en avance', 'parti 09:12', 'atterri 14:02',
    'atterrit dans 1 h 20 min', 'atterrit dans 2 h', 'atterrit dans 20 min', '1:40 sur 3:35',
    'Demain', 'Hier', 'Lisbon LIS · Demain', 'Amsterdam AMS · Hier', 'Dim 11.10.', 'Lisbon LIS · Dim 11.10.'],
  it: ['Partenza', 'Arrivo', '2 in aria', 'Voli', 'Nessun volo in aria',
    '5 min di ritardo', '6 min in anticipo', 'partito 09:12', 'atterrato 14:02',
    'atterra tra 1 h 20 min', 'atterra tra 2 h', 'atterra tra 20 min', '1:40 di 3:35',
    'Domani', 'Ieri', 'Lisbon LIS · Domani', 'Amsterdam AMS · Ieri', 'Dom 11.10.', 'Lisbon LIS · Dom 11.10.'],
  nl: ['Vertrek', 'Aankomst', '2 onderweg', 'Vluchten', 'Geen vlucht onderweg',
    '5 min later', '6 min eerder', 'vertrokken 09:12', 'geland 14:02',
    'landt over 1 u 20 min', 'landt over 2 u', 'landt over 20 min', '1:40 van 3:35',
    'Morgen', 'Gisteren', 'Lisbon LIS · Morgen', 'Amsterdam AMS · Gisteren', 'zo 11.10.', 'Lisbon LIS · zo 11.10.'],
  pl: ['Wylot', 'Przylot', '2 w powietrzu', 'Loty', 'Brak lotu w powietrzu',
    '5 min opóźnienia', '6 min wcześniej', 'odleciał 09:12', 'wylądował 14:02',
    'ląduje za 1 godz. 20 min', 'ląduje za 2 godz.', 'ląduje za 20 min', '1:40 z 3:35',
    'Jutro', 'Wczoraj', 'Lisbon LIS · Jutro', 'Amsterdam AMS · Wczoraj', 'Nd 11.10.', 'Lisbon LIS · Nd 11.10.'],
  pt: ['Partida', 'Chegada', '2 no ar', 'Voos', 'Nenhum voo no ar',
    '5 min de atraso', '6 min antes', 'partiu 09:12', 'aterrissou 14:02',
    'aterra em 1 h 20 min', 'aterra em 2 h', 'aterra em 20 min', '1:40 de 3:35',
    'Amanhã', 'Ontem', 'Lisbon LIS · Amanhã', 'Amsterdam AMS · Ontem', 'Dom 11.10.', 'Lisbon LIS · Dom 11.10.'],
  nb: ['Avgang', 'Ankomst', '2 i luften', 'Fly', 'Ingen fly i luften',
    '5 min forsinket', '6 min tidlig', 'avgått 09:12', 'landet 14:02',
    'lander om 1 h 20 min', 'lander om 2 h', 'lander om 20 min', '1:40 av 3:35',
    'I morgen', 'I går', 'Lisbon LIS · I morgen', 'Amsterdam AMS · I går', 'Søn 11.10.', 'Lisbon LIS · Søn 11.10.'],
  sk: ['Odlet', 'Prílet', '2 vo vzduchu', 'Lety', 'Žiadny let vo vzduchu',
    '5 min neskôr', '6 min skôr', 'odletel 09:12', 'pristál 14:02',
    'pristane za 1 h 20 min', 'pristane za 2 hod.', 'pristane za 20 min', '1:40 z 3:35',
    'Zajtra', 'Včera', 'Lisbon LIS · Zajtra', 'Amsterdam AMS · Včera', 'Ne 11.10.', 'Lisbon LIS · Ne 11.10.'],
};

// ── Manage flights (#685): the tile count, the popup's field, list and feedback texts ──
const MANAGE_TEXTS = [
  'Flüge verwalten',
  '1 verfolgter Flug',
  'Keine verfolgten Flüge',
  'Flugnummer, Rufzeichen oder Registrierung',
  'Wird hinzugefügt …',
  'Flug wird verfolgt',
  'Flug wird bereits verfolgt',
  'Bitte eine Flugkennung eingeben.',
  'Hinzufügen nicht bestätigt. Prüfe die Verfolgung, bevor du es erneut versuchst.',
  'Hinzufügen fehlgeschlagen. Prüfe die Flugkennung und die Verbindung zu FlightRadar24, dann versuche es erneut.',
  'Keine Berechtigung, den Flug hinzuzufügen. Bitte einen Administrator, dir die Berechtigung zu geben.',
  'Verfolgung beenden',
  'Verfolgung wird beendet …',
  'Verfolgung beendet',
  'Beenden nicht bestätigt. Prüfe die Verfolgung, bevor du es erneut versuchst.',
  'Beenden fehlgeschlagen. Prüfe die Verbindung zu FlightRadar24, dann versuche es erneut.',
  'Keine Berechtigung, die Verfolgung zu beenden. Bitte einen Administrator, dir die Berechtigung zu geben.',
];
const MANAGE_PLURAL = {
  en: '3 tracked flights',
  es: '3 vuelos seguidos',
  fr: '3 vols suivis',
  it: '3 voli seguiti',
  nl: '3 gevolgde vluchten',
  pl: '3 śledzone loty',
  pt: '3 voos acompanhados',
  nb: '3 fly som følges',
  sk: '3 sledované lety',
};
const MANAGE_EXPECT = {
  en: [
    'Manage flights',
    '1 tracked flight',
    'No tracked flights',
    'Flight number, callsign, or registration',
    'Adding…',
    'Flight is tracked',
    'Flight is already tracked',
    'Enter a flight identifier.',
    'Addition not confirmed. Check tracking before retrying.',
    'Adding failed. Check the flight identifier and the FlightRadar24 connection, then try again.',
    'No permission to add the flight. Ask an administrator to give you access.',
    'Stop tracking',
    'Stopping tracking…',
    'Tracking stopped',
    'Stopping not confirmed. Check tracking before retrying.',
    'Stopping failed. Check the FlightRadar24 connection, then try again.',
    'No permission to stop tracking. Ask an administrator to give you access.',
  ],
  es: [
    'Gestionar vuelos',
    '1 vuelo seguido',
    'Ningún vuelo seguido',
    'Número de vuelo, indicativo o matrícula',
    'Añadiendo…',
    'El vuelo se sigue',
    'El vuelo ya se sigue',
    'Introduce un identificador de vuelo.',
    'Añadido no confirmado. Comprueba el seguimiento antes de volver a intentarlo.',
    'Error al añadir. Comprueba el identificador del vuelo y la conexión con FlightRadar24, y vuelve a intentarlo.',
    'Sin permiso para añadir el vuelo. Pide a un administrador que te dé acceso.',
    'Dejar de seguir',
    'Dejando de seguir…',
    'Seguimiento detenido',
    'Parada no confirmada. Comprueba el seguimiento antes de volver a intentarlo.',
    'Error al dejar de seguir. Comprueba la conexión con FlightRadar24 y vuelve a intentarlo.',
    'Sin permiso para dejar de seguir. Pide a un administrador que te dé acceso.',
  ],
  fr: [
    'Gérer les vols',
    '1 vol suivi',
    'Aucun vol suivi',
    'Numéro de vol, indicatif ou immatriculation',
    'Ajout en cours…',
    'Le vol est suivi',
    'Le vol est déjà suivi',
    'Saisis un identifiant de vol.',
    'Ajout non confirmé. Vérifie le suivi avant de réessayer.',
    'Échec de l\'ajout. Vérifie l\'identifiant du vol et la connexion à FlightRadar24, puis réessaie.',
    'Pas d\'autorisation pour ajouter le vol. Demande à un administrateur de te donner accès.',
    'Arrêter le suivi',
    'Arrêt du suivi…',
    'Suivi arrêté',
    'Arrêt non confirmé. Vérifie le suivi avant de réessayer.',
    'Échec de l\'arrêt du suivi. Vérifie la connexion à FlightRadar24, puis réessaie.',
    'Pas d\'autorisation pour arrêter le suivi. Demande à un administrateur de te donner accès.',
  ],
  it: [
    'Gestisci voli',
    '1 volo seguito',
    'Nessun volo seguito',
    'Numero di volo, call sign o immatricolazione',
    'Aggiunta in corso…',
    'Il volo è seguito',
    'Il volo è già seguito',
    'Inserisci un identificativo di volo.',
    'Aggiunta non confermata. Controlla il tracciamento prima di riprovare.',
    'Aggiunta non riuscita. Controlla l\'identificativo del volo e la connessione a FlightRadar24, poi riprova.',
    'Nessuna autorizzazione ad aggiungere il volo. Chiedi a un amministratore di darti l\'accesso.',
    'Interrompi il tracciamento',
    'Interruzione del tracciamento…',
    'Tracciamento interrotto',
    'Interruzione non confermata. Controlla il tracciamento prima di riprovare.',
    'Interruzione non riuscita. Controlla la connessione a FlightRadar24, poi riprova.',
    'Nessuna autorizzazione a interrompere il tracciamento. Chiedi a un amministratore di darti l\'accesso.',
  ],
  nl: [
    'Vluchten beheren',
    '1 gevolgde vlucht',
    'Geen gevolgde vluchten',
    'Vluchtnummer, roepnaam of registratie',
    'Wordt toegevoegd…',
    'Vlucht wordt gevolgd',
    'Vlucht wordt al gevolgd',
    'Vul een vluchtidentificatie in.',
    'Toevoegen niet bevestigd. Controleer het volgen voordat je het opnieuw probeert.',
    'Toevoegen mislukt. Controleer de vluchtidentificatie en de verbinding met FlightRadar24, probeer het daarna opnieuw.',
    'Geen toestemming om de vlucht toe te voegen. Vraag een beheerder om je toegang te geven.',
    'Volgen stoppen',
    'Volgen wordt gestopt…',
    'Volgen gestopt',
    'Stoppen niet bevestigd. Controleer het volgen voordat je het opnieuw probeert.',
    'Stoppen mislukt. Controleer de verbinding met FlightRadar24 en probeer het daarna opnieuw.',
    'Geen toestemming om het volgen te stoppen. Vraag een beheerder om je toegang te geven.',
  ],
  pl: [
    'Zarządzaj lotami',
    '1 śledzony lot',
    'Brak śledzonych lotów',
    'Numer lotu, znak wywoławczy lub rejestracja',
    'Dodawanie…',
    'Lot jest śledzony',
    'Lot jest już śledzony',
    'Wpisz identyfikator lotu.',
    'Dodanie nie zostało potwierdzone. Sprawdź śledzenie, zanim spróbujesz ponownie.',
    'Dodawanie nie powiodło się. Sprawdź identyfikator lotu i połączenie z FlightRadar24, a potem spróbuj ponownie.',
    'Brak uprawnień do dodania lotu. Poproś administratora o dostęp.',
    'Zakończ śledzenie',
    'Kończenie śledzenia…',
    'Śledzenie zakończone',
    'Zakończenie nie zostało potwierdzone. Sprawdź śledzenie, zanim spróbujesz ponownie.',
    'Zakończenie śledzenia nie powiodło się. Sprawdź połączenie z FlightRadar24 i spróbuj ponownie.',
    'Brak uprawnień do zakończenia śledzenia. Poproś administratora o dostęp.',
  ],
  pt: [
    'Gerenciar voos',
    '1 voo acompanhado',
    'Nenhum voo acompanhado',
    'Número do voo, indicativo ou matrícula',
    'Adicionando…',
    'O voo está sendo acompanhado',
    'O voo já está sendo acompanhado',
    'Digite um identificador de voo.',
    'Inclusão não confirmada. Verifique o acompanhamento antes de tentar novamente.',
    'Falha ao adicionar. Verifique o identificador do voo e a conexão com o FlightRadar24 e tente novamente.',
    'Sem permissão para adicionar o voo. Peça a um administrador que lhe dê acesso.',
    'Parar de acompanhar',
    'Parando de acompanhar…',
    'Acompanhamento interrompido',
    'Parada não confirmada. Verifique o acompanhamento antes de tentar novamente.',
    'Falha ao parar. Verifique a conexão com o FlightRadar24 e tente novamente.',
    'Sem permissão para parar de acompanhar. Peça a um administrador que lhe dê acesso.',
  ],
  nb: [
    'Administrer fly',
    '1 fly som følges',
    'Ingen fly som følges',
    'Flynummer, kallesignal eller registrering',
    'Legges til …',
    'Flyet følges',
    'Flyet følges allerede',
    'Skriv inn en flyidentifikator.',
    'Tillegging ikke bekreftet. Sjekk sporingen før du prøver igjen.',
    'Tillegging mislyktes. Sjekk flyidentifikatoren og tilkoblingen til FlightRadar24, og prøv igjen.',
    'Ingen tilgang til å legge til flyet. Be en administrator om å gi deg tilgang.',
    'Avslutt sporing',
    'Avslutter sporing …',
    'Sporing avsluttet',
    'Avslutning ikke bekreftet. Sjekk sporingen før du prøver igjen.',
    'Avslutning mislyktes. Sjekk tilkoblingen til FlightRadar24 og prøv igjen.',
    'Ingen tilgang til å avslutte sporingen. Be en administrator om å gi deg tilgang.',
  ],  sk: [
    'Spravovať lety',
    '1 sledovaný let',
    'Žiadne sledované lety',
    'Číslo letu, volací znak alebo registrácia',
    'Pridáva sa…',
    'Let sa sleduje',
    'Let sa už sleduje',
    'Zadaj identifikátor letu.',
    'Pridanie nebolo potvrdené. Skontroluj sledovanie a až potom to skús znova.',
    'Pridanie zlyhalo. Skontroluj identifikátor letu a spojenie s FlightRadar24 a skús to znova.',
    'Nemáš oprávnenie pridať let. Požiadaj správcu, aby ti ho udelil.',
    'Ukončiť sledovanie',
    'Sledovanie sa ukončuje…',
    'Sledovanie ukončené',
    'Ukončenie nebolo potvrdené. Skontroluj sledovanie a až potom to skús znova.',
    'Ukončenie zlyhalo. Skontroluj spojenie s FlightRadar24 a skús to znova.',
    'Nemáš oprávnenie ukončiť sledovanie. Požiadaj správcu, aby ti ho udelil.',
  ],
};

// The runtime reads the language from the HA frontend's hass; each language gets its own context.
const load = (lang) => {
  const hass = { locale: { language: lang } };
  const el = { hass, addEventListener() {}, shadowRoot: null, querySelectorAll: () => [], querySelector: () => null };
  const ctx = {
    console,
    document: { querySelector: (s) => (s === 'home-assistant' ? el : null), querySelectorAll: () => [],
      documentElement: { lang }, body: null, addEventListener() {}, createElement: () => ({ setAttribute() {}, style: {} }),
      getElementsByTagName: () => [], readyState: 'complete', head: { appendChild() {} } },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    setTimeout: () => ({}), clearTimeout: () => {}, MutationObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 0,
  };
  ctx.window = ctx;
  ctx.navigator = { language: lang };
  vm.createContext(ctx);
  vm.runInContext(I18N, ctx);
  return ctx.casoraTr;
};

let pins = 0;
for (const lang of LANGS) {
  const tr = load(lang);
  TEXTS.forEach((de, i) => {
    assert.equal(tr(de), EXPECT[lang][i], `${lang}: ${de}`);
    pins++;
  });
}
assert.equal(pins, LANGS.length * TEXTS.length);

// The manage texts, in each language: every German text is pinned, the tile's exact one-flight entry and the plural pattern.
let manage = 0;
for (const lang of LANGS) {
  const tr = load(lang);
  MANAGE_TEXTS.forEach((de, i) => {
    assert.equal(tr(de), MANAGE_EXPECT[lang][i], `${lang}: ${de}`);
    manage++;
  });
  assert.equal(tr('1 verfolgter Flug'), MANAGE_EXPECT[lang][MANAGE_TEXTS.indexOf('1 verfolgter Flug')], `${lang}: the exact one-flight entry`);
  assert.equal(tr('3 verfolgte Flüge'), MANAGE_PLURAL[lang], `${lang}: the plural pattern`);
  manage += 2;
}

// The stop question (confirmed text, word for word) and the Polish count: 2-4 (but not 12-14) take "śledzone loty".
const CONFIRM_DE = 'Beendet die Verfolgung in FlightRadar24 und kann zugehörige Benachrichtigungen stoppen. Automationen können den Flug erneut hinzufügen.';
const CONFIRM = {
  en: 'Stops tracking in FlightRadar24 and may stop associated notifications. Automations can add the flight again.',
  es: 'Deja de seguir el vuelo en FlightRadar24 y puede detener las notificaciones asociadas. Las automatizaciones pueden volver a añadir el vuelo.',
  fr: 'Arrête le suivi dans FlightRadar24 et peut arrêter les notifications associées. Les automatisations peuvent ajouter à nouveau le vol.',
  it: 'Interrompe il tracciamento in FlightRadar24 e può interrompere le notifiche associate. Le automazioni possono aggiungere di nuovo il volo.',
  nl: 'Stopt het volgen in FlightRadar24 en kan bijbehorende meldingen stoppen. Automatiseringen kunnen de vlucht opnieuw toevoegen.',
  pl: 'Kończy śledzenie w FlightRadar24 i może zatrzymać powiązane powiadomienia. Automatyzacje mogą ponownie dodać lot.',
  pt: 'Interrompe o acompanhamento no FlightRadar24 e pode parar as notificações associadas. As automações podem adicionar o voo novamente.',
  nb: 'Avslutter sporingen i FlightRadar24 og kan stoppe tilknyttede varsler. Automasjoner kan legge til flyet igjen.',
  sk: 'Ukončí sledovanie vo FlightRadar24 a môže zastaviť súvisiace upozornenia. Automatizácie môžu let pridať znova.',
};
for (const lang of LANGS) assert.equal(load(lang)(CONFIRM_DE), CONFIRM[lang], `${lang}: the stop question`);
{
  const tr = load('pl');
  const PL = { 2: '2 śledzone loty', 3: '3 śledzone loty', 4: '4 śledzone loty', 5: '5 śledzonych lotów', 12: '12 śledzonych lotów',
    22: '22 śledzone loty', 25: '25 śledzonych lotów', 14: '14 śledzonych lotów', 32: '32 śledzone loty' };
  for (const n of Object.keys(PL)) assert.equal(tr(n + ' verfolgte Flüge'), PL[n], `pl: ${n} tracked flights`);
  assert.equal(tr('1 verfolgter Flug'), '1 śledzony lot', 'pl: 1');
}

// The map's label for screen readers (confirmed text), with the departure and arrival city in it.
const MAP_LABEL = {
  en: 'Map of the route from Amsterdam to Lisbon', es: 'Mapa de la ruta de Amsterdam a Lisbon', fr: 'Carte de l\'itinéraire de Amsterdam à Lisbon',
  it: 'Mappa del percorso da Amsterdam a Lisbon', nl: 'Kaart met de route van Amsterdam naar Lisbon', pl: 'Mapa trasy z Amsterdam do Lisbon',
  pt: 'Mapa da rota de Amsterdam para Lisbon', nb: 'Kart over ruten fra Amsterdam til Lisbon', sk: 'Mapa trasy z Amsterdam do Lisbon',
};
for (const lang of LANGS) assert.equal(load(lang)('Karte mit der Route von Amsterdam nach Lisbon'), MAP_LABEL[lang], `${lang}: the map label`);

// The photo label for screen readers (confirmed text: de, en, nl; the other six follow the German).
const PHOTO_LABEL = { en: 'Photo of the aircraft', es: 'Foto de la aeronave', fr: 'Photo de l\'avion', it: 'Foto dell\'aereo', nl: 'Foto van het vliegtuig',
  pl: 'Zdjęcie samolotu', pt: 'Foto da aeronave', nb: 'Bilde av flyet', sk: 'Fotka lietadla' };
for (const lang of LANGS) assert.equal(load(lang)('Foto des Flugzeugs'), PHOTO_LABEL[lang], `${lang}: the photo label`);

console.log(`flights_i18n: ok (${TEXTS.length} texts in ${LANGS.length} languages)`);
