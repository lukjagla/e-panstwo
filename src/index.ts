import { CFG, type Env } from './typy'
import { meta, przygotujBaze, ustawMeta } from './baza'
import { ADRES_POMIARU, laczeDziala, runda, seria } from './pomiar'
import { przejdzWszystkie } from './robot'
import { zapisy } from './zapisy'

const json = (tresc: string, status = 200, cache = 'no-store') =>
	new Response(tresc, { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' } })

async function robot(env: Env) {
	await przygotujBaze(env)
	// Zwykle co ROBOT_CO_MIN minut. Gdy utknie, co 5 minut: potwierdza awarię, a potem szybko zauważa naprawę.
	const o = await env.DB.prepare("SELECT max(r_t) t, max(r_stan IN ('awaria','wolno')) zle FROM stan").first<{ t: number | null; zle: number | null }>()
	const co = o?.zle ? Math.min(5, Number(env.ROBOT_CO_MIN)) : Number(env.ROBOT_CO_MIN)
	if (o?.t && Date.now() / 1000 - o.t < co * 60 - 90) return
	if (!(await laczeDziala())) return
	const { launch } = await import('@cloudflare/playwright')	// dopiero tu, żeby nie obciążać pomiarów
	const b = await launch(env.PRZEGLADARKA as any)
	let w
	try { w = await przejdzWszystkie(b, CFG.sciezki) } finally { await b.close() }
	if (!(await laczeDziala())) return
	const t = Math.floor(Date.now() / 1000)
	// Pierwsze utknięcie to 'wolno', dopiero drugie z rzędu to 'awaria'.
	await env.DB.batch(Object.entries(w).map(([id, [s, opis]]) =>
		env.DB.prepare(`INSERT INTO stan(id,r_stan,r_opis,r_t) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET r_stan=CASE WHEN excluded.r_stan='wolno' AND r_stan IN ('wolno','awaria') THEN 'awaria' ELSE excluded.r_stan END, r_opis=excluded.r_opis, r_t=excluded.r_t`).bind(id, s === 'awaria' ? 'wolno' : s, opis, t)))
	console.log('Robot', JSON.stringify(w))
}

async function zglos(req: Request, env: Env) {
	const adres = req.headers.get('CF-Connecting-IP') ?? '?'
	if (!(await env.LIMIT_ZGLOSZEN.limit({ key: adres })).success) return json('{"blad":"Za dużo zgłoszeń"}', 429)
	const tresc = await req.text()
	let id: unknown
	try { id = tresc.length < 500 ? JSON.parse(tresc)?.id : null } catch {}
	if (!CFG.uslugi.some((u) => u.id === id)) return json('{"blad":"Nieznana usługa"}', 400)
	await przygotujBaze(env)
	// Adresu nie zapisujemy: tylko skrót z losową solą, kasowany po godzinie.
	await env.DB.prepare('INSERT OR IGNORE INTO meta VALUES(?,?)').bind('sol', crypto.randomUUID()).run()
	const skrot = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${await meta(env, 'sol')}|${adres}`))
	const kto = [...new Uint8Array(skrot)].map((b) => b.toString(16).padStart(2, '0')).join(''), t = Math.floor(Date.now() / 1000)
	const r = await env.DB.prepare('INSERT INTO zglosil VALUES(?,?,?) ON CONFLICT(kto,id) DO UPDATE SET t=excluded.t WHERE t<excluded.t-3600').bind(kto, id, t).run()
	if (r.meta.changes) await env.DB.prepare('INSERT INTO zgloszenia VALUES(?,?,1) ON CONFLICT(id,kw) DO UPDATE SET n=n+1').bind(id, Math.floor(t / 900)).run()
	return json(JSON.stringify({ przyjete: !!r.meta.changes }))
}

export default {
	async fetch(req, env) {
		// Ten adres nie istnieje w internecie, więc trafi tu tylko wywołanie przez SELF.
		if (req.url === ADRES_POMIARU) return json(JSON.stringify(await seria()))
		const { pathname } = new URL(req.url)
		if (pathname === '/api/stan' && req.method === 'GET') {
			await przygotujBaze(env)
			const m = await meta(env, 'migawka')
			const start = { tytul: CFG.tytul, demo: false, t: 0, lacze: true, interwal_s: CFG.interwal_s, komunikaty: null, zdarzenia: [], uslugi: CFG.uslugi.map((u) => ({ ...u, laczy: u.laczy ?? [], stan: 'brak', ms: null, opis: 'Jeszcze nie sprawdzono', historia: Array(48).fill(null), czasy: Array(48).fill(null), glebokosc: 'serwer', zgloszenia: 0, duzo_zgloszen: false, dostepnosc: null })) }
			return json(`{"teraz":${Math.floor(Date.now() / 1000)},"zapisy":${env.ZAPISY === 'otwarte'},${(m ?? JSON.stringify(start)).slice(1)}`, 200, 'public, max-age=15')
		}
		if (pathname === '/api/wypisz' || pathname === '/api/zapis' || pathname.startsWith('/api/zapis/')) return zapisy(req, env, pathname)
		if (pathname === '/api/zglos' && req.method === 'POST') return zglos(req, env)
		return json('{"blad":"Nie ma takiego adresu"}', 404)
	},
	async scheduled(ev, env) {
		// Jeden harmonogram, bo darmowe konto ma ich tylko 5. Robot idzie po zapisaniu pomiarów,
		// więc jego błąd albo limit procesora ich nie psuje.
		await runda(env)
		if (new Date(ev.scheduledTime).getUTCMinutes() % 5 === 3) await robot(env)
	},
} satisfies ExportedHandler<Env>
