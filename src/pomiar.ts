import { connect } from 'cloudflare:sockets'
import { CFG, zKomunikatu, type Env, type Stan, type Usluga, type Wiersz } from './typy'
import { powiadom, type Teraz } from './alarm'
import { meta, przygotujBaze, ustawMeta } from './baza'

/** cisza: serwer w ogóle nie odpowiedział. To słabszy dowód niż błąd zwrócony przez serwer. */
export type Wynik = [stan: Stan, ms: number, opis: string, cisza?: boolean]
const POL_H = 1800, KUBELKI = 48
const WAGA: Record<Stan, number> = { brak: 0, ok: 1, wolno: 2, przerwa: 3, awaria: 4 }
const Z_WAGI = [null, 'ok', 'wolno', 'przerwa', 'awaria']
const teraz = () => Math.floor(Date.now() / 1000)

async function pobierz(url: string, metoda: string | null = 'GET') {
	const r = await fetch(url, {
		method: metoda ?? 'GET', signal: AbortSignal.timeout(CFG.timeout_s * 1000),
		headers: { 'User-Agent': 'monitor-e-uslug/1.0', Accept: '*/*' }, cf: { cacheTtl: 0 },
	})
	return { kod: r.status, tresc: await r.text() }
}

/** Ostatnio widziane tytuły stron, do podejrzenia w meta 'tytuly'. */
const TYTULY: Record<string, string> = {}
/** Wartość spod ścieżki z kropkami, np. result.subject.statusCode. */
const pole = (j: any, sciezka: string) => sciezka.split('.').reduce((x, k) => x?.[k], j)
const gladko = (s: string) => s.replace(/\s+/g, ' ').toLowerCase()

export function ocenStrone(u: Usluga, kod: number, tresc: string): [Stan, string] {
	const bezKlucza = u.kody?.includes(kod)
	if (!bezKlucza && [401, 403, 429].includes(kod)) return ['brak', `Serwer odrzuca automatyczny pomiar, HTTP ${kod}`]
	if (!bezKlucza && kod >= 400) return ['awaria', `Strona zwraca błąd, HTTP ${kod}`]
	const tytul = /<title[^>]*>([^<]{1,200})/i.exec(tresc)?.[1].replace(/\s+/g, ' ').trim() ?? ''
	if (tytul) TYTULY[u.id] = tytul
	if (/przerwa|prace (serwisowe|techniczne|konserwac)|niedostępn|konserwacj|maintenance|unavailable/i.test(tytul)) return ['przerwa', `Strona pokazuje komunikat: ${tytul}`]
	if (!u.tekst) return ['ok', `Strona odpowiada, HTTP ${kod}. Treść nie jest sprawdzana.`]
	// Najpierw tani test: darmowy plan ma 10 ms procesora na całą rundę.
	return tresc.includes(u.tekst) || gladko(tresc).includes(gladko(u.tekst))
		? ['ok', bezKlucza ? 'API odpowiada prawidłowo i prosi o klucz' : 'Strona się otwiera i ma właściwą treść']
		: ['awaria', `Strona się otwiera, ale brakuje na niej tekstu: ${u.tekst}`]
}

/** P1 bez certyfikatu: każda odpowiedź serwera wystarczy. Zwraca drogę, którą się udało. */
async function dosiegnij(url: string): Promise<string | null> {
	try {
		const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(6000), cf: { cacheTtl: 0 } })
		await r.body?.cancel()
		// 521, 522, 523 i 530 wystawia Cloudflare, gdy nie dotarł do serwera. Inne kody (też 525) znaczą, że dotarł.
		if (![521, 522, 523, 530].includes(r.status)) return `HTTP ${r.status}`
	} catch {}
	for (let i = 0; i < 2; i++) try { await polacz(url); return 'TCP' } catch {}
	return null
}

async function polacz(url: string) {
	const a = new URL(url)
	const s = connect({ hostname: a.hostname, port: Number(a.port) || 443 })
	let zegar: ReturnType<typeof setTimeout> | undefined
	try {
		await Promise.race([s.opened, new Promise((_, nie) => { zegar = setTimeout(() => nie(new Error('przekroczony czas')), 4000) })])
	} finally {
		clearTimeout(zegar ?? null)
		s.closed.catch(() => {})
		s.close().catch(() => {})
	}
}

type Skladnik = { name: string; status: string }
const pamiec = new Map<string, { t: number; dane: Promise<Skladnik[] | null> }>()
/** Składniki ze strony stanu operatora. Dwie usługi z tej samej strony pobierają ją raz. */
function skladniki(url: string) {
	const m = pamiec.get(url)
	if (m && Date.now() - m.t < 30000) return m.dane
	const dane = pobierz(url).then(({ kod, tresc }) => (kod === 200 ? (JSON.parse(tresc).components as Skladnik[]) ?? null : null)).catch(() => null)
	pamiec.set(url, { t: Date.now(), dane })
	return dane
}

/** Awaria dopiero, gdy każdy operator zgłasza ją dla każdego składnika. Kłopot u jednego to jeszcze nie awaria usługi. */
export function ocenOperatorow(dane: { nazwa: string; ile: number; lista: Skladnik[] | null }[]): [Stan, string] {
	const wszystkie = dane.flatMap((d) => (d.lista ?? []).map((s) => ({ ...s, kto: d.nazwa })))
	if (!wszystkie.length) return ['brak', 'Nie udało się odczytać strony stanu operatora']
	const komplet = dane.every((d) => d.lista?.length === d.ile)
	const zle = wszystkie.filter((s) => s.status !== 'operational'), pada = zle.filter((s) => /outage/.test(s.status))
	const czytali = [...new Set(wszystkie.map((s) => s.kto))].join(' i ')
	if (!zle.length) return ['ok', `Bez zgłoszonych awarii: ${czytali}`]
	const opis = `Kłopot zgłasza ${[...new Set(zle.map((s) => `${s.kto} (${s.name})`))].join(', ')}`
	if (komplet && pada.length === wszystkie.length && pada.some((s) => s.status === 'major_outage')) return ['awaria', opis]
	if (zle.length === wszystkie.length && zle.every((s) => s.status === 'under_maintenance')) return ['przerwa', `Prace techniczne: ${czytali}`]
	return ['wolno', opis]
}

/** Odpowiada aplikacja albo jej serwer. Kody 502-504 i 52x znaczą, że za bramą nikogo nie ma. 526 to tylko nieznany certyfikat. */
async function zyje(url: string) {
	for (let i = 0; i < 2; i++) try {
		const t0 = Date.now()
		const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(4000), headers: { 'User-Agent': 'monitor-e-uslug/1.0' }, cf: { cacheTtl: 0 } })
		await r.body?.cancel()
		if (![502, 503, 504, 520, 521, 522, 523, 524, 530].includes(r.status)) return Date.now() - t0
	} catch {}
	return null
}

/** Po ciszy próbuje jeszcze raz, bo z sieci Cloudflare pojedyncze połączenia bywają gubione. */
export async function zmierz(u: Usluga): Promise<Wynik> {
	const w = await zmierzRaz(u)
	return w[3] && u.typ !== 'tls' && u.typ !== 'wiele' ? zmierzRaz(u) : w
}

async function zmierzRaz(u: Usluga): Promise<Wynik> {
	const t0 = Date.now()
	let stan: Stan, opis: string, cisza = false, czas: number | null = null
	try {
		if (u.typ === 'tls') {
			const droga = await dosiegnij(u.url)
			cisza = !droga
			;[stan, opis] = droga
				? ['ok', `Serwer przyjmuje połączenia (${droga}). Bez certyfikatu nie widać, czy operacje przechodzą.`]
				: ['awaria', 'Serwer nie przyjmuje połączeń']
		} else if (u.typ === 'operator') {
			const dane = await Promise.all(u.zrodla!.map(async (z) => ({ nazwa: z.nazwa, ile: z.skladniki.length, lista: (await skladniki(z.url))?.filter((s) => z.skladniki.includes(s.name)) ?? null })))
			;[stan, opis] = ocenOperatorow(dane)
		} else if (u.typ === 'wiele') {
			const czasy = await grupami(u.adresy!, 2, ([, url]) => zyje(url))
			const nie = u.adresy!.filter((_, i) => czasy[i] === null).map(([n]) => n), dobre = czasy.filter((x) => x !== null).sort((a, b) => a - b)
			czas = dobre[dobre.length >> 1] ?? null
			cisza = !dobre.length
			;[stan, opis] = cisza ? ['awaria', 'Nie odpowiada żaden serwer'] : nie.length ? ['wolno', `Nie odpowiada: ${nie.join(', ')}`] : ['ok', `Odpowiadają wszystkie sprawdzane serwery (${u.adresy!.length})`]
		} else {
			const { kod, tresc } = await pobierz(u.url, u.metoda)
			if (u.typ === 'latarnia') {
				const s = kod === 200 ? JSON.parse(tresc)?.status : null
				const mapa: Record<string, [Stan, string]> = {
					AVAILABLE: ['ok', 'MF: system dostępny'], MAINTENANCE: ['przerwa', 'MF: przerwa serwisowa'],
					FAILURE: ['awaria', 'MF: awaria'], TOTAL_FAILURE: ['awaria', 'MF: awaria całkowita'],
				}
				;[stan, opis] = mapa[s] ?? ['brak', `Latarnia nie podała stanu, HTTP ${kod}`]
			} else if (u.typ === 'api' && kod === 200) {
				;[stan, opis] = pole(JSON.parse(tresc), u.pole!) ? ['ok', 'API wydaje świeże dane'] : ['awaria', `API odpowiada, ale bez pola ${u.pole}`]
			} else [stan, opis] = ocenStrone(u, kod, tresc)
		}
	} catch (e) {
		cisza = !zKomunikatu(u) && !(e instanceof SyntaxError)
		;[stan, opis] = [zKomunikatu(u) ? 'brak' : 'awaria', `Brak odpowiedzi: ${(e as Error).message}`.slice(0, 200)]
	}
	const ms = czas ?? Date.now() - t0
	return [stan === 'ok' && ms > (u.wolno_ms ?? CFG.wolno_ms) ? 'wolno' : stan, ms, opis, cisza]
}

const robotSwiezy = (w: Wiersz | undefined, t: number) => !!w?.r_stan && w.r_stan !== 'brak' && t - w.r_t! <= (w.r_stan !== 'ok' ? CFG.robot_awaria_wazna_s : CFG.robot_wazny_s)

/** Łączy pomiar z robotem i poprzednim stanem. Awaria wymaga kilku prób z rzędu. */
export function ustal(u: Usluga, [stan, ms, opis, cisza]: Wynik, w: Wiersz | undefined, t: number, zPolski = true) {
	// bylo_ok to dwa bity: 1 – udał się kiedyś zwykły pomiar, 2 – udał się kiedyś robot.
	const byloOk = (w?.bylo_ok ?? 0) | (stan === 'ok' || stan === 'wolno' ? 1 : 0) | (w?.r_stan === 'ok' ? 2 : 0)
	if (stan === 'awaria' && !zKomunikatu(u) && (!(byloOk & 1) || (cisza && !zPolski))) {
		// Bez Warszawy mierzymy z drugiego końca świata, skąd połączenia giną. Cisza niczego wtedy nie dowodzi.
		// Zostaje robot, jeśli jego usługa wpuszcza.
		if (robotSwiezy(w, t) && byloOk & 2 && !(cisza && !zPolski && w!.r_stan !== 'ok')) return { stan: w!.r_stan!, ms: null, opis: `${w!.r_opis}. Sprawdzamy to rzadziej niż co minutę.`, porazki: 0, byloOk }
		return { stan: 'brak' as Stan, ms: null, opis: `Monitor nie może się połączyć ze swojej sieci. To nie dowodzi awarii. ${opis}`, porazki: 0, byloOk }
	}
	// Wynik robota "działa" nie zasłania świeższej awarii ze zwykłego pomiaru, bo robot chodzi rzadko.
	if (robotSwiezy(w, t)) {
		if (w!.r_stan === 'awaria') [stan, opis] = ['awaria', w!.r_opis!]
		else if (w!.r_stan === 'wolno') [stan, opis] = [stan === 'ok' ? 'wolno' : stan, `Kłopot na drodze logowania, sprawdzamy ponownie. ${w!.r_opis}`]
		else if (stan === 'ok') opis = w!.r_opis!
	}
	let porazki = 0
	if (stan === 'awaria' && !zKomunikatu(u)) {
		porazki = (w?.porazki ?? 0) + 1
		const ile = cisza ? CFG.proby_bez_odpowiedzi : CFG.proby_do_awarii
		if (porazki < ile && w?.stan !== 'awaria') [stan, opis] = ['wolno', `Nieudana próba ${porazki} z ${ile}, sprawdzam dalej. ${opis}`]
	}
	// Jeden oddział z wielu potrafi zgubić pojedynczy pomiar, więc żółty dopiero po trzech z rzędu.
	if (u.typ === 'wiele' && stan === 'wolno') {
		porazki = (w?.porazki ?? 0) + 1
		if (porazki < CFG.proby_bez_odpowiedzi && w?.stan !== 'wolno') [stan, opis] = ['ok', `${opis}. To próba ${porazki} z ${CFG.proby_bez_odpowiedzi}, sprawdzam dalej`]
	}
	// Czas strony stanu operatora nic nie mówi o szybkości samej usługi.
	return { stan, ms: u.typ === 'operator' ? null : ms, opis, porazki, byloOk }
}

async function grupami<T, R>(lista: T[], ile: number, f: (x: T) => Promise<R>) {
	const wynik: R[] = new Array(lista.length)
	let i = 0
	await Promise.all(Array.from({ length: ile }, async () => {
		while (i < lista.length) { const j = i++; wynik[j] = await f(lista[j]) }
	}))
	return wynik
}

/** Zwraca kod węzła Cloudflare, z którego wychodzi pomiar (np. WAW), albo null bez łącza. */
export async function wezel(): Promise<string | null> {
	for (const url of CFG.kontrola_lacza) try {
		const { kod, tresc } = await pobierz(url)
		if (kod < 500) return /^colo=(\w+)/m.exec(tresc)?.[1] ?? '?'
	} catch {}
	return null
}
export const laczeDziala = async () => (await wezel()) !== null

export interface Seria { wezel: string | null; wyniki: Wynik[]; tytuly?: Record<string, string> }
export const ADRES_POMIARU = 'https://pomiar.wewnetrzny/api/_pomiar'

/** Pełna seria pomiarów z miejsca, w którym działa ten kod. */
export async function seria(): Promise<Seria> {
	const w = await wezel()
	const wyniki = w ? await grupami(CFG.uslugi, 5, zmierz) : []
	return { wezel: w, wyniki, tytuly: TYTULY }
}

/** Mierzy Warszawa. Czego nie dosięgnie, sprawdza jeszcze węzeł harmonogramu. Wystarczy, że uda się jednemu. */
async function zDwochMiejsc(env: Env) {
	const [polska, tu] = await Promise.all([
		env.SELF.fetch(ADRES_POMIARU).then((r) => (r.ok ? r.json<Seria>() : null)).catch((e) => (console.error('Punkt w Polsce', (e as Error).message), null)),
		wezel(),
	])
	if (!polska?.wezel) return tu ? { zPolski: false, wezly: [tu], wyniki: await grupami(CFG.uslugi, 5, zmierz), proby: [], tytuly: TYTULY } : null
	const wyniki = [...polska.wyniki], proby = wyniki.map((w, i) => [polska.wezel!, CFG.uslugi[i].id, !!w[3]] as const)
	const zle = wyniki.flatMap((w, i) => (w[0] === 'awaria' || w[3] ? [i] : []))
	if (tu) {
		const drugie = await grupami(zle, 5, (i) => zmierz(CFG.uslugi[i]))
		zle.forEach((i, j) => {
			const d = drugie[j]
			proby.push([tu, CFG.uslugi[i].id, !!d[3]])
			// Błąd zwrócony przez serwer mówi więcej niż cisza.
			if (d[0] === 'ok' || d[0] === 'wolno' || (wyniki[i][3] && !d[3])) wyniki[i] = d
		})
	}
	return { zPolski: true, wezly: tu ? [polska.wezel, tu] : [polska.wezel], wyniki, proby, tytuly: polska.tytuly ?? {} }
}

export const ADRES_PROBY = 'https://pomiar.wewnetrzny/api/_proba'

/** Jednorazowe sprawdzenie kandydatów na nowe usługi. Listę wpisuje się ręcznie do meta 'proba'. */
export async function sprawdzKandydatow(lista: { id: string; url: string; metoda?: string }[]) {
	const w = await wezel()
	const wyniki = await grupami(lista.slice(0, 40), 4, async ({ id, url, metoda }) => {
		const t0 = Date.now()
		try {
			const r = await fetch(url, { method: metoda ?? 'GET', redirect: 'follow', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'monitor-e-uslug/1.0', Accept: '*/*' }, cf: { cacheTtl: 0 } })
			const tresc = await r.text(), ms = Date.now() - t0
			let skrot = tresc.replace(/\s+/g, ' ').slice(0, 260)
			try { const j = JSON.parse(tresc); if (j?.components) skrot = `${j.status?.indicator}: ${j.components.map((c: any) => `${c.name}=${c.status}`).join('; ')}`.slice(0, 1800) } catch {}
			return [id, r.status, ms, r.url === url ? '' : r.url.slice(0, 160), /<title[^>]*>([^<]{1,120})/i.exec(tresc)?.[1].trim() ?? '', skrot]
		} catch (e) {
			let tcp = 'TCP nie'
			try { await polacz(url); tcp = 'TCP tak' } catch {}
			return [id, 0, Date.now() - t0, '', tcp, (e as Error).message]
		}
	})
	return { wezel: w, wyniki }
}

async function proba(env: Env) {
	const lista = await meta(env, 'proba')
	if (!lista) return
	await env.DB.prepare("DELETE FROM meta WHERE k='proba'").run()
	const r = await env.SELF.fetch(ADRES_PROBY, { method: 'POST', body: lista })
	await ustawMeta(env, 'proba_wynik', await r.text()).run()
}

export async function runda(env: Env) {
	await przygotujBaze(env)
	const t = teraz()
	const pomiar = await zDwochMiejsc(env)
	if (!pomiar) {
		await zapiszMigawke(env, t, false, [])
		return
	}
	const { wyniki, wezly, proby, zPolski, tytuly } = pomiar
	const [stare, licznik, komunikaty] = await Promise.all([
		env.DB.prepare('SELECT * FROM stan').all<Wiersz>(),
		meta(env, 'proby'),
		pobierz(`${CFG.latarnia}/messages`).then((r) => (r.kod === 200 ? ((JSON.parse(r.tresc) ?? []) as unknown[]).slice(-10) : null)).catch(() => null),
	])
	const wg = new Map(stare.results.map((w) => [w.id, w]))
	const zapisy: D1PreparedStatement[] = [], stany: Record<string, Teraz> = {}
	CFG.uslugi.forEach((u, i) => {
		const w = wg.get(u.id), n = ustal(u, wyniki[i], w, t, zPolski)
		stany[u.id] = { stan: n.stan, opis: n.opis }
		const dobry = n.stan === 'ok' || n.stan === 'wolno'
		zapisy.push(
			env.DB.prepare(`INSERT INTO stan(id,stan,ms,opis,t,porazki,bylo_ok) VALUES(?,?,?,?,?,?,?)
				ON CONFLICT(id) DO UPDATE SET stan=excluded.stan, ms=excluded.ms, opis=excluded.opis, t=excluded.t, porazki=excluded.porazki, bylo_ok=excluded.bylo_ok`)
				.bind(u.id, n.stan, n.ms, n.opis, t, n.porazki, n.byloOk),
			env.DB.prepare(`INSERT INTO kubelek VALUES(?,?,?,?,?,?,?) ON CONFLICT(id,k) DO UPDATE SET n=n+excluded.n, dobre=dobre+excluded.dobre,
				ms_suma=ms_suma+excluded.ms_suma, ms_n=ms_n+excluded.ms_n, waga=max(waga,excluded.waga)`)
				.bind(u.id, Math.floor(t / POL_H), n.stan === 'brak' ? 0 : 1, dobry ? 1 : 0, dobry ? n.ms ?? 0 : 0, dobry && n.ms !== null ? 1 : 0, WAGA[n.stan]),
		)
		if (w && w.t && w.stan !== n.stan) {
			zapisy.push(env.DB.prepare('INSERT OR REPLACE INTO zdarzenie VALUES(?,?,?,?,?)').bind(t, u.id, w.stan, n.stan, n.opis))
		}
	})
	if (t % 86400 < 60) for (const [tab, kol, prog] of [['kubelek', 'k', Math.floor(t / POL_H) - 90 * KUBELKI], ['zdarzenie', 't', t - 90 * 86400], ['zgloszenia', 'kw', Math.floor(t / 900) - 700]] as const)
		zapisy.push(env.DB.prepare(`DELETE FROM ${tab} WHERE ${kol}<?`).bind(prog))
	// Ile razy który węzeł nie dostał odpowiedzi: {"WAW":{"epuap":[próby, cisze]}}
	const ile: Record<string, Record<string, [number, number]>> = JSON.parse(licznik ?? '{}')
	for (const [w, id, cisza] of proby) { const x = ((ile[w] ??= {})[id] ??= [0, 0]); x[0]++; if (cisza) x[1]++ }
	zapisy.push(ustawMeta(env, 'proby', JSON.stringify(ile)), ustawMeta(env, 'wezly', wezly.join(' ')), ustawMeta(env, 'tytuly', JSON.stringify(tytuly)))
	zapisy.push(env.DB.prepare('DELETE FROM subskrypcja WHERE potwierdzono IS NULL AND utworzono<?').bind(t - 48 * 3600))
	zapisy.push(env.DB.prepare('DELETE FROM zglosil WHERE t<?').bind(t - 3600))
	await env.DB.batch(zapisy)
	await zapiszMigawke(env, t, true, komunikaty)
	await powiadom(env, stany, t)
	await proba(env)
}

/** Gotowy JSON dla strony: raz na minutę, żeby wejście na stronę czytało jeden wiersz bazy. */
async function zapiszMigawke(env: Env, t: number, lacze: boolean, komunikaty: unknown[] | null) {
	const od = Math.floor(t / POL_H) - KUBELKI + 1, kw = Math.floor(t / 900)
	const [stany, kub, zdarz, zgl] = (await env.DB.batch([
		env.DB.prepare('SELECT * FROM stan'),
		env.DB.prepare(`SELECT * FROM kubelek WHERE id IN (${CFG.uslugi.map(() => '?').join()}) AND k>=?`).bind(...CFG.uslugi.map((u) => u.id), od),
		env.DB.prepare('SELECT * FROM zdarzenie ORDER BY t DESC LIMIT 30'),
		env.DB.prepare('SELECT id, SUM(CASE WHEN kw>=? THEN n ELSE 0 END) swieze, SUM(CASE WHEN kw<? THEN n ELSE 0 END) dawne FROM zgloszenia WHERE kw>=? GROUP BY id').bind(kw - 1, kw - 1, kw - 673),
	])).map((r) => r.results as any[])
	const wg = new Map<string, Wiersz>(stany.map((w) => [w.id, w]))
	if (!lacze) {	// zostaje ostatni znany pomiar, ale strona wie, że to nasze łącze
		const stara = await meta(env, 'migawka')
		if (stara) await ustawMeta(env, 'migawka', JSON.stringify({ ...JSON.parse(stara), lacze: false })).run()
		return
	}
	const uslugi = CFG.uslugi.map((u) => {
		const w = wg.get(u.id), moje = kub.filter((k) => k.id === u.id), z = zgl.find((x) => x.id === u.id)
		const historia = new Array(KUBELKI).fill(null), czasy = new Array(KUBELKI).fill(null)
		let n = 0, dobre = 0
		for (const k of moje) {
			historia[k.k - od] = Z_WAGI[k.waga]
			if (k.ms_n) czasy[k.k - od] = Math.round(k.ms_suma / k.ms_n)
			n += k.n; dobre += k.dobre
		}
		const swieze = z?.swieze ?? 0
		return {
			id: u.id, nazwa: u.nazwa, grupa: u.grupa, typ: u.typ, url: u.strona ?? u.url, zalezy_od: u.zalezy_od, rada: u.rada, x: u.x, y: u.y, laczy: u.laczy ?? [],
			stan: w?.stan ?? 'brak', ms: w?.ms ?? null, opis: w?.opis ?? 'Jeszcze nie sprawdzono', historia, czasy,
			glebokosc: zKomunikatu(u) ? 'komunikat' : u.typ === 'api' || robotSwiezy(w, t) ? 'funkcja' : u.tekst ? 'tresc' : 'serwer',
			zgloszenia: swieze, duzo_zgloszen: swieze >= Math.max(CFG.prog_zgloszen, (6 * (z?.dawne ?? 0)) / 672),
			dostepnosc: n ? Math.round((10000 * dobre) / n) / 100 : null,
		}
	})
	await ustawMeta(env, 'migawka', JSON.stringify({ tytul: CFG.tytul, demo: false, t, lacze, interwal_s: CFG.interwal_s, komunikaty, uslugi, zdarzenia: zdarz })).run()
}
