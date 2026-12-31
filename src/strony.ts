import type { Env } from './typy'
import { meta, przygotujBaze } from './baza'

/** Podstrony "Czy działa …?". mn: nazwa w liczbie mnogiej. Porady prawne sprawdzone 31.12.2026. */
interface Strona { slug: string; nazwa: string; ids: string[]; mn?: boolean; czym: string; gdy: string[] }
const LOGOWANIE = 'Jeśli strona się otwiera, a zawodzi samo logowanie, sprawdź też login.gov.pl i Profil Zaufany.'
export const STRONY: Strona[] = [
	{ slug: 'ksef', nazwa: 'KSeF', ids: ['ksefapi', 'ksef', 'ksefap'], czym: 'Krajowy System e-Faktur przyjmuje faktury ustrukturyzowane. Osobno sprawdzamy API, z którego korzystają programy księgowe, Aplikację Podatnika i oficjalny komunikat Ministerstwa Finansów.', gdy: [
		'Sprawdź, czy ministerstwo ogłosiło awarię. Od tego zależy termin dosłania faktur.',
		'Bez ogłoszonej awarii działa tryb offline24: fakturę dosyłasz najpóźniej następnego dnia roboczego po wystawieniu (art. 106nda ustawy o VAT).',
		'Przy ogłoszonej niedostępności termin to następny dzień roboczy po jej zakończeniu (art. 106nh).',
		'Przy ogłoszonej awarii masz 7 dni roboczych od jej zakończenia (art. 106nf). Przy awarii całkowitej faktur się nie dosyła.',
		'Nie wysyłaj tej samej faktury w kółko. Zostaw ją w kolejce programu.'] },
	{ slug: 'e-recepta', nazwa: 'e-recepta', ids: ['p1rec', 'gabinet', 'ikp'], czym: 'E-recepty, e-skierowania i dokumentacja medyczna przechodzą przez system P1 Centrum e-Zdrowia. Sprawdzamy serwer P1, gabinet.gov.pl i Internetowe Konto Pacjenta. Bez certyfikatu placówki nie widzimy, czy pojedyncza recepta się zapisze.', gdy: [
		'Lekarz bez dostępu do systemu może wystawić receptę papierową (art. 95b Prawa farmaceutycznego).',
		'Pacjent może wykupić już wystawioną e-receptę. Potrzebuje informacji o recepcie z kodem i nazwą leku, dokumentu tożsamości i oświadczenia, że recepta nie była zrealizowana.',
		'Apteka uzupełnia dokument realizacji w ciągu 3 dni roboczych od usunięcia awarii.',
		'Lek potrzebny od razu? Zapytaj farmaceutę o procedurę na czas awarii P1 albo skontaktuj się z lekarzem.'] },
	{ slug: 'ewus', nazwa: 'eWUŚ', ids: ['ewus'], czym: 'eWUŚ potwierdza, czy pacjent ma prawo do świadczeń NFZ. Sprawdzamy usługę, z którą łączą się programy gabinetowe.', gdy: [
		'Poproś pacjenta o dokument potwierdzający ubezpieczenie.', 'Jeśli go nie ma, pacjent składa pisemne oświadczenie o prawie do świadczeń. Ustne nie wystarczy.', 'Brak odpowiedzi z eWUŚ nie jest powodem, żeby odmówić wizyty.'] },
	{ slug: 'mobywatel', nazwa: 'mObywatel', ids: ['mob', 'wk'], czym: 'Sprawdzamy, czy mObywatel wydaje świeży kod QR do logowania. Nie widzimy, czy dokumenty w telefonie się odświeżają.', gdy: ['Miej przy sobie dowód osobisty lub prawo jazdy.', 'Do e-usług zaloguj się Profilem Zaufanym, e-dowodem albo przez bank.', 'Sprawdź, czy aplikacja jest aktualna i czy telefon ma internet.'] },
	{ slug: 'profil-zaufany', nazwa: 'Profil Zaufany', ids: ['pz', 'wk'], czym: 'Profilem Zaufanym logujesz się do e-usług i podpisujesz pisma. Sprawdzamy całą drogę do formularza logowania.', gdy: ['Zaloguj się aplikacją mObywatel, e-dowodem albo przez bank.', 'Nie przychodzi SMS z kodem? To może być problem operatora, a nie Profilu Zaufanego.', 'Pilne pismo możesz podpisać podpisem kwalifikowanym albo złożyć w urzędzie.'] },
	{ slug: 'login-gov-pl', nazwa: 'login.gov.pl', ids: ['wk'], czym: 'Przez login.gov.pl logujesz się do większości e-usług: ZUS, ePUAP, e-Urzędu Skarbowego czy Internetowego Konta Pacjenta. Gdy pada, zwykle psuje się kilka usług naraz.', gdy: ['Użyj logowania, które omija login.gov.pl: loginu i hasła do eZUS albo certyfikatu w KSeF.', 'Nie zmieniaj hasła tylko dlatego, że logowanie nie działa. Najpierw sprawdź stan na tej stronie.'] },
	{ slug: 'e-urzad-skarbowy', nazwa: 'e-Urząd Skarbowy', ids: ['podatki', 'wk'], czym: 'W e-Urzędzie Skarbowym rozliczysz PIT, zapłacisz podatek i odbierzesz pisma ze skarbówki. Sprawdzamy, czy serwis się otwiera.', gdy: [LOGOWANIE, 'Goni Cię termin? Zapisz godzinę i zrób zrzut ekranu z błędem.', 'Deklarację możesz też wysłać z programu księgowego.'] },
	{ slug: 'zus', nazwa: 'eZUS (dawniej PUE ZUS)', ids: ['zus', 'wk'], czym: 'W eZUS wystawisz i sprawdzisz zwolnienia, złożysz wnioski i zobaczysz składki. Sprawdzamy ekran logowania.', gdy: ['Zaloguj się loginem i hasłem do eZUS zamiast przez login.gov.pl albo odwrotnie.', 'Dokumenty rozliczeniowe wyślesz też z programu Płatnik.', 'W pilnej sprawie zadzwoń do ZUS albo idź do placówki.'] },
	{ slug: 'epuap', nazwa: 'ePUAP', ids: ['epuap', 'wk'], czym: 'Przez ePUAP wysyłasz pisma do urzędów i odbierasz odpowiedzi. Sprawdzamy drogę aż do logowania.', gdy: [LOGOWANIE, 'Sprawdź, czy pismo możesz wysłać przez e-Doręczenia.', 'Pilne pismo nadaj na poczcie albo złóż w urzędzie i zachowaj potwierdzenie.'] },
	{ slug: 'e-doreczenia', nazwa: 'e-Doręczenia', ids: ['edor', 'wk'], mn: true, czym: 'e-Doręczenia to elektroniczny odpowiednik listu poleconego za potwierdzeniem odbioru. Sprawdzamy drogę aż do logowania.', gdy: [LOGOWANIE, 'Pilne pismo wyślij listem poleconym i zachowaj potwierdzenie.'] },
	{ slug: 'ikp', nazwa: 'Internetowe Konto Pacjenta', ids: ['ikp', 'wk'], czym: 'Na Internetowym Koncie Pacjenta znajdziesz recepty, skierowania i historię leczenia. Sprawdzamy drogę aż do logowania.', gdy: ['Kod recepty możesz mieć w SMS-ie albo mailu, jeśli takie powiadomienia są włączone.', 'O kod recepty zapytaj w przychodni, która ją wystawiła.', LOGOWANIE] },
	{ slug: 'gabinet-gov-pl', nazwa: 'gabinet.gov.pl', ids: ['gabinet', 'p1rec', 'wk'], czym: 'gabinet.gov.pl to rządowa aplikacja, w której lekarze wystawiają e-recepty i e-skierowania. Sprawdzamy stronę startową i przejście do logowania.', gdy: ['Pracuj w programie gabinetowym, jeśli P1 odpowiada.', 'Bez dostępu do systemu możesz wystawić receptę papierową (art. 95b Prawa farmaceutycznego).'] },
	{ slug: 'krs', nazwa: 'KRS', ids: ['krs'], czym: 'Krajowy Rejestr Sądowy zawiera dane spółek, fundacji i stowarzyszeń. Co minutę pobieramy z niego prawdziwy odpis.', gdy: ['Podstawowe dane spółki sprawdzisz tymczasowo w REGON albo na białej liście VAT.', 'Do ważnej umowy poczekaj na aktualny odpis z KRS.'] },
	{ slug: 'cepik', nazwa: 'CEPiK', ids: ['cepik'], czym: 'Z Centralnej Ewidencji Pojazdów i Kierowców korzysta usługa Historia Pojazdu. Sprawdzamy, czy pojawia się jej formularz. Systemów stacji kontroli i wydziałów komunikacji nie widzimy.', gdy: ['Kupujesz auto? Poproś o dowód rejestracyjny, a historię sprawdź przed podpisaniem umowy.', 'Przed badaniem technicznym zadzwoń do stacji i zapytaj, czy system u nich działa.'] },
	{ slug: 'ceidg', nazwa: 'CEIDG', ids: ['ceidg'], czym: 'CEIDG to rejestr jednoosobowych działalności gospodarczych. Sprawdzamy, czy otwiera się wyszukiwarka wpisów.', gdy: ['Dane przedsiębiorcy sprawdzisz tymczasowo w REGON.', 'Wniosek złożysz też w dowolnym urzędzie gminy.'] },
	{ slug: 'regon', nazwa: 'REGON', ids: ['regon'], czym: 'Baza REGON prowadzona przez GUS zawiera dane wszystkich firm. Sprawdzamy, czy otwiera się wyszukiwarka.', gdy: ['Dane firmy sprawdzisz tymczasowo w CEIDG albo KRS.', 'Program do faktur nie pobiera danych po NIP? Wpisz je ręcznie.'] },
	{ slug: 'biala-lista-vat', nazwa: 'biała lista VAT', ids: ['bialalista'], czym: 'Na białej liście sprawdzisz, czy kontrahent jest czynnym podatnikiem VAT i czy podał właściwy rachunek. Co minutę pytamy jej API o prawdziwą firmę.', gdy: ['Przed większym przelewem poczekaj, aż sprawdzisz rachunek.', 'Zapisz godzinę nieudanej próby.', 'Program nagle przestał sprawdzać rachunki? API ma dzienne limity, a w grudniu 2026 r. zmieniło adres. Poproś dostawcę o aktualizację.'] },
	{ slug: 'vies', nazwa: 'VIES', ids: ['vies'], czym: 'W unijnym systemie VIES sprawdzisz numer VAT UE kontrahenta. Czytamy stan, który podaje Komisja Europejska. Nawet gdy VIES działa, rejestr jednego kraju może być niedostępny.', gdy: ['Ponów próbę później i zachowaj dowód, że numer był sprawdzany.', 'Sprawdź, czy kłopot dotyczy jednego kraju, czy całego systemu.'] },
	{ slug: 'nbp', nazwa: 'API kursów NBP', ids: ['nbp'], czym: 'Z API NBP programy księgowe pobierają kursy walut. Co minutę pytamy je o kurs euro.', gdy: ['Kurs średni sprawdzisz w tabeli A na stronie nbp.pl i wpiszesz ręcznie.', 'W weekendy i święta NBP nie publikuje nowych tabel. To nie awaria.'] },
	{ slug: 'puesc', nazwa: 'PUESC', ids: ['puesc'], czym: 'Przez PUESC firmy wysyłają zgłoszenia celne, akcyzowe i SENT. Sprawdzamy, czy portal się otwiera.', gdy: ['Sprawdź na stronach KAS komunikat o procedurze awaryjnej.', 'Zapisz godzinę i treść błędu.'] },
	{ slug: 'bdo', nazwa: 'BDO', ids: ['bdo', 'wk'], czym: 'W BDO firmy prowadzą ewidencję odpadów i wystawiają karty przekazania. Sprawdzamy, czy otwiera się strona logowania.', gdy: ['Podczas awarii BDO kartę przekazania odpadów możesz sporządzić na papierze lub elektronicznie poza systemem.', 'Dane wpisz do BDO niezwłocznie po awarii, najpóźniej w ciągu 30 dni (art. 69 ustawy o odpadach).', 'Dotyczy to awarii BDO, a nie Twojego internetu.'] },
	{ slug: 'ksiegi-wieczyste', nazwa: 'księgi wieczyste', ids: ['ekw'], mn: true, czym: 'W elektronicznych księgach wieczystych sprawdzisz właściciela i obciążenia nieruchomości. Widzimy tylko, czy serwer odpowiada.', gdy: ['Odpis dostaniesz też w sądzie, w wydziale ksiąg wieczystych.', 'Przed podpisaniem umowy poczekaj na aktualny stan księgi.'] },
]

const e = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const godz = (t: number) => new Date(t * 1000).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
/** Nazwy własne pisane małą literą zostają: ePUAP, e-recepta, mObywatel, login.gov.pl. */
const duza = (s: string) => (/^(e[A-Z-]|mOb|login|gabinet)/.test(s) ? s : s[0].toUpperCase() + s.slice(1))
const OPIS: Record<string, string> = { ok: 'działa', wolno: 'reaguje z trudem', awaria: 'nie działa', przerwa: 'ma przerwę techniczną', brak: 'brak danych' }

/** Odpowiedź na pytanie z tytułu. Bez świeżych danych nie mówimy ani tak, ani nie. */
export function odpowiedz(s: Strona, u: Record<string, any>, swieze: boolean) {
	const g = u[s.ids[0]], dz = s.mn ? 'działają' : 'działa', N = duza(s.nazwa)
	const moje = s.ids.filter((id) => id !== 'wk' || s.slug === 'login-gov-pl').map((id) => u[id]).filter(Boolean)
	const zle = moje.filter((x) => x.stan === 'awaria')
	if (!swieze || !g || g.stan === 'brak') return { k: 'brak', t: 'Nie mamy teraz pewnych danych', o: 'Nasz monitor nie ma świeżego pomiaru. Spróbuj za kilka minut.' }
	if (g.stan === 'awaria') return { k: 'awaria', t: `Nie, ${s.nazwa} nie ${dz}`, o: 'To problem po stronie usługi, a nie Twojego komputera.' }
	if (g.stan === 'przerwa') return { k: 'wolno', t: `${N}: trwa przerwa techniczna`, o: g.opis }
	if (zle.length) return { k: 'wolno', t: `${N} ${dz} tylko częściowo`, o: `Nie działa: ${zle.map((x) => x.nazwa).join(', ')}.` }
	if (s.ids.includes('wk') && u.wk?.stan === 'awaria') return { k: 'wolno', t: `${N} ${s.mn ? 'odpowiadają' : 'odpowiada'}, ale logowanie może zawodzić`, o: 'Nie działa login.gov.pl, przez który logujesz się do tej usługi.' }
	if (g.duzo_zgloszen) return { k: 'wolno', t: `${N}: ludzie zgłaszają problemy`, o: 'Nasze pomiary przechodzą, ale przybywa zgłoszeń.' }
	if (g.stan === 'wolno') return { k: 'wolno', t: `${N} ${s.mn ? 'reagują' : 'reaguje'} z trudem`, o: 'Usługa odpowiada wolno albo pojedyncza próba się nie udała. Sprawdzamy dalej.' }
	return g.glebokosc === 'serwer' || g.glebokosc === 'tresc'
		? { k: 'ok', t: `Tak, ${s.nazwa} ${s.mn ? 'odpowiadają' : 'odpowiada'}`, o: 'Serwer odpowiada prawidłowo. Nie widzimy błędów, które pojawiają się dopiero w środku usługi.' }
		: { k: 'ok', t: `Tak, ${s.nazwa} ${dz}`, o: 'Jeśli u Ciebie jest inaczej, problem jest pewnie po Twojej stronie albo dopiero po zalogowaniu.' }
}

const CSS = `@font-face{font-family:Geist;src:url(/fonts/geist-latin-ext-wght-normal.woff2) format("woff2");font-weight:100 900;font-display:swap;unicode-range:U+0100-02AF,U+1E00-1EFF}
@font-face{font-family:Geist;src:url(/fonts/geist-latin-wght-normal.woff2) format("woff2");font-weight:100 900;font-display:swap;unicode-range:U+0-FF,U+131,U+152-153,U+2000-206F,U+20AC,U+2212}
*{box-sizing:border-box}body{margin:0;background:#08111f;color:#e8eff9;font:17px/1.6 Geist,"Segoe UI",system-ui,sans-serif}main{max-width:760px;margin:0 auto;padding:22px 18px 60px}a{color:#8fd9ff}:focus-visible{outline:2px solid #fff;outline-offset:2px}
.nav{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:34px}.nav a:first-child{color:#e8eff9;font-weight:650;text-decoration:none;font-size:18px}.cta{background:#2fd6b5;color:#04231d;font-weight:600;text-decoration:none;border-radius:8px;padding:8px 15px;white-space:nowrap}
h1{font-size:22px;font-weight:500;color:#9db0cb;margin:0 0 6px}.odp{font-size:clamp(32px,7vw,50px);line-height:1.08;letter-spacing:-.025em;font-weight:600;margin:0 0 14px;text-wrap:balance}.ok{--k:#2fd6b5}.wolno,.przerwa{--k:#f7b731}.awaria{--k:#ff5a67}.brak{--k:#8496b1}.odp{color:var(--k)}
h2{font-size:21px;letter-spacing:-.01em;margin:42px 0 12px}p{margin:0 0 12px}.szare{color:#9db0cb;font-size:15px}ul{margin:0;padding-left:20px}li{margin-bottom:9px}
.cz{list-style:none;padding:0}.cz li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 14px;border-top:1px solid #1e2f49;padding:14px 0;margin:0}.cz span{color:var(--k)}.h{grid-column:1/-1;display:flex;gap:2px;height:16px;align-items:center;margin-top:6px}.h i{flex:1;height:3px;border-radius:2px;background:#22344f}.h i[class]{height:100%;background:var(--k)}
button{font:inherit;color:inherit;cursor:pointer;background:#1c3253;border:1px solid #41608f;border-radius:8px;padding:8px 15px}button:hover{background:#264270}button:disabled{opacity:.65;cursor:default}
.inne{display:flex;flex-wrap:wrap;gap:6px 18px;padding:0;list-style:none}.inne li{margin:0}`

const uklad = (env: Env, url: string, tytul: string, opis: string, tresc: string) => `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(tytul)}</title><meta name="description" content="${e(opis)}"><link rel="canonical" href="${env.APP_URL}${url}"><meta property="og:title" content="${e(tytul)}"><meta property="og:description" content="${e(opis)}"><meta property="og:type" content="website"><meta property="og:locale" content="pl_PL"><meta name="theme-color" content="#08111f"><style>${CSS}</style></head><body><main><nav class="nav"><a href="/">e-Państwo na żywo</a><a class="cta" href="/powiadomienia">Powiadom mnie</a></nav>${tresc}<p class="szare" style="margin-top:44px">Niezależny monitoring prowadzi <a href="https://setluk.pl/">SETLUK</a>. To nie jest strona rządowa.</p></main></body></html>`

function podstrona(env: Env, s: Strona, d: any, swieze: boolean) {
	const u = Object.fromEntries((d.uslugi ?? []).map((x: any) => [x.id, x])), o = odpowiedz(s, u, swieze), dz = s.mn ? 'działają' : 'działa'
	const czesci = s.ids.map((id) => u[id]).filter(Boolean)
	const zm = (d.zdarzenia ?? []).filter((z: any) => s.ids.includes(z.id) && (z.na === 'awaria' || z.z === 'awaria')).slice(0, 6)
	const tytul = o.k === 'awaria' ? `${duza(s.nazwa)} nie ${dz}? Awaria i co zrobić` : `Czy ${dz} ${s.nazwa}? Stan na żywo`
	return uklad(env, `/czy-dziala/${s.slug}`, tytul, `${o.t}. Sprawdzamy co minutę. Zobacz, co zrobić, gdy ${s.nazwa} nie ${dz}.`, `
<h1>Czy ${dz} ${e(s.nazwa)}?</h1><p class="odp ${o.k}">${e(o.t)}</p><p>${e(o.o)}</p>
<p class="szare">${d.t ? `Ostatni pomiar: ${godz(d.t)}, z Warszawy.` : ''} <a href="">Odśwież</a></p>
<p><button id="z" type="button">U mnie nie działa</button></p>
<h2>Stan z ostatnich 24 godzin</h2><ul class="cz">${czesci.map((x) => `<li class="${e(x.stan)}"><b>${e(x.nazwa)}</b><span>${x.stan === 'ok' && (x.glebokosc === 'serwer' || x.glebokosc === 'tresc') ? 'serwer odpowiada' : OPIS[x.stan] ?? ''}${x.ms != null && x.stan !== 'awaria' ? `, ${x.ms} ms` : ''}</span><div class="h" role="img" aria-label="Dostępność ${x.dostepnosc ?? 'nieznana'}%">${x.historia.map((h: string | null) => (h && h !== 'brak' ? `<i class="${e(h)}"></i>` : '<i></i>')).join('')}</div></li>`).join('')}</ul>
${zm.length ? `<h2>Ostatnie awarie</h2><ul>${zm.map((z: any) => `<li>${godz(z.t)}: ${e(u[z.id]?.nazwa)} ${z.na === 'awaria' ? 'przestaje działać' : 'wraca po awarii'}</li>`).join('')}</ul>` : ''}
<h2>Co zrobić, gdy ${e(s.nazwa)} nie ${dz}</h2><ul>${s.gdy.map((x) => `<li>${e(x)}</li>`).join('')}</ul>
<h2>Awaria czy problem u Ciebie?</h2><p>Otwórz stronę w innej przeglądarce albo przez internet w telefonie. Jeśli tam działa, wyczyść dane strony w swojej przeglądarce i sprawdź sieć firmową. Jeśli nie działa nigdzie, a my pokazujemy, że wszystko jest w porządku, kliknij „U mnie nie działa”.</p>
<h2>Co sprawdzamy</h2><p>${e(s.czym)}</p><p>Chcesz wiedzieć o awarii od razu? <a href="/powiadomienia">Włącz powiadomienia mailowe</a>, są bezpłatne.</p>
<h2>Inne usługi</h2><ul class="inne">${STRONY.filter((x) => x !== s).map((x) => `<li><a href="/czy-dziala/${x.slug}">${e(duza(x.nazwa))}</a></li>`).join('')}</ul>
<script>const b=document.getElementById('z');b.onclick=async()=>{b.disabled=true;try{const r=await fetch('/api/zglos',{method:'POST',body:'{"id":"${s.ids[0]}"}'});if(!r.ok)throw 0;b.textContent='Dziękujemy, zapisane'}catch{b.disabled=false;b.textContent='Nie wysłano. Spróbuj ponownie'}}</script>`)
}

export async function strony(req: Request, env: Env, sciezka: string) {
	const naglowki = (typ: string) => ({ 'Content-Type': `${typ}; charset=utf-8`, 'Cache-Control': 'public, max-age=30', 'X-Content-Type-Options': 'nosniff', ...(new URL(req.url).origin === env.APP_URL ? {} : { 'X-Robots-Tag': 'noindex' }) })
	if (sciezka === '/sitemap.xml') return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/powiadomienia', '/czy-dziala', ...STRONY.map((s) => `/czy-dziala/${s.slug}`)].map((p) => `<url><loc>${env.APP_URL}${p}</loc></url>`).join('')}</urlset>`, { headers: naglowki('application/xml') })
	if (sciezka.length > 1 && sciezka.endsWith('/')) return Response.redirect(`${env.APP_URL}${sciezka.slice(0, -1)}`, 301)
	await przygotujBaze(env)
	const d = JSON.parse((await meta(env, 'migawka')) ?? '{}'), swieze = !!d.lacze && Date.now() / 1000 - d.t < 300
	if (sciezka === '/czy-dziala') {
		const u = Object.fromEntries((d.uslugi ?? []).map((x: any) => [x.id, x]))
		return new Response(uklad(env, sciezka, 'Czy działa? Stan e-usług na żywo', 'Sprawdź, czy działa KSeF, e-recepta, ePUAP, ZUS, KRS i inne e-usługi. Pomiar co minutę.', `<h1>Stan e-usług</h1><p class="odp">Co nie działa?</p><ul class="cz">${STRONY.map((s) => { const o = odpowiedz(s, u, swieze); return `<li class="${o.k}"><a href="/czy-dziala/${s.slug}">${e(duza(s.nazwa))}</a><span>${{ ok: 'działa', wolno: 'wymaga uwagi', awaria: 'nie działa', brak: 'brak danych' }[o.k]}</span></li>` }).join('')}</ul>`), { headers: naglowki('text/html') })
	}
	const s = STRONY.find((x) => `/czy-dziala/${x.slug}` === sciezka)
	if (!s) return new Response(uklad(env, '/czy-dziala', 'Nie ma takiej strony', '', '<h1>Nie ma takiej strony</h1><p><a href="/czy-dziala">Zobacz wszystkie usługi</a></p>'), { status: 404, headers: { ...naglowki('text/html'), 'X-Robots-Tag': 'noindex' } })
	return new Response(podstrona(env, s, d, swieze), { headers: naglowki('text/html') })
}
